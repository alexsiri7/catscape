#!/usr/bin/env python3
"""unsafe-change: denylist check for PRs built from screened public submissions.

The factory (interstellarai.net ops/cron) screens issues that public
channels file (site suggestions, Sentry events, ...) and labels the ones it
lets an agent work `archon:auto-approved`. A PR that closes such an issue
(without `archon:approved` added by one of the policy's `approvers`) fails this check only if it does
something on the denylist in .github/unsafe-change.yml:

  1. touches CI/deploy/infra/agent-instruction paths (deny_paths + extra_deny_paths);
  2. touches a path naming secrets/credential/auth handling (sensitive_path_words,
     except sensitive_path_exempt: fixtures, snapshots, docs);
  3. adds a NEW dependency (name or git/path/URL source) to a manifest, or
     edits package.json "scripts" / Cargo.toml [patch]/[replace]/build;
  4. adds lines that run processes, read environment variables or open raw
     sockets (code_patterns, per file extension);
  5. adds migration SQL beyond ordinary changes in the app's own schema
     (migrations.deny_sql, schema-qualified names outside app_schemas).

Everything else passes. The factory's pr-maintenance does not merge such a
PR unless this check is green; on failure the owner reviews it.

Runs as `pull_request_target`, so this file and the policy come from the
base branch: a PR cannot weaken the check that judges it. It never checks
out or runs PR code; it reads the PR's file list, patches and manifest
contents from the API as data.

PRs that close no screened-only issue pass at once ("not applicable"), unless
the PR is itself factory output (screened_branches / screened_authors)
without an approver's approved_label, in which case it is still judged.

Usage (CI): GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo PR_NUMBER=n \
            HEAD_SHA=... BASE_SHA=... check.py
Dry run:    check.py --dry-run [--policy FILE] PR... (uses `gh auth token`,
            treats every PR as screened; prints the verdict per PR)
Stale:      GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo check.py --stale
            (prints run ids of passing unsafe-change runs that now fail)
"""

from __future__ import annotations

import base64
import fnmatch
import json
import os
import re
import subprocess
import sys
import tomllib
import urllib.error
import urllib.parse
import urllib.request

import yaml

HERE = os.path.dirname(os.path.abspath(__file__))
POLICY_PATH = os.path.join(HERE, "..", "unsafe-change.yml")

CLOSING_RE = re.compile(r"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)\b", re.I)

MANIFESTS = ("Cargo.toml", "package.json", "pyproject.toml", "go.mod", "pubspec.yaml")
REQUIREMENTS_RE = re.compile(r"requirements[^/]*\.txt$")
# GitHub's "Compare two commits" returns at most 300 changed files, unpaginated.
COMPARE_FILE_CAP = 300


def load_policy(path: str = POLICY_PATH) -> dict:
    with open(path) as fh:
        return yaml.safe_load(fh)


# ── paths ────────────────────────────────────────────────────────────────────


def glob_match(path: str, glob: str) -> bool:
    """fnmatch (`*` crosses `/`); a glob without `/` also matches the basename."""
    if fnmatch.fnmatchcase(path, glob):
        return True
    return "/" not in glob and fnmatch.fnmatchcase(path.rsplit("/", 1)[-1], glob)


def _patch_added(patch: str | None) -> list[str]:
    # The compare API patch has no ---/+++ header, so every "+" line is an added line.
    return [l[1:] for l in (patch or "").splitlines() if l.startswith("+")]


# ── dependencies ─────────────────────────────────────────────────────────────


def is_manifest(path: str) -> bool:
    base = path.rsplit("/", 1)[-1]
    return base in MANIFESTS or bool(REQUIREMENTS_RE.fullmatch(base))


def _src(spec) -> str:
    """'' for a registry dependency, else a description of its git/path/URL source."""
    if isinstance(spec, dict):
        for k in ("git", "path", "url", "registry", "registry-index", "hosted", "sdk"):
            if k in spec:
                v = spec[k]
                return "%s=%s" % (k, json.dumps(v, sort_keys=True) if isinstance(v, dict) else v)
        return ""
    if isinstance(spec, str) and re.match(r"(git\+|git:|github:|gitlab:|bitbucket:|https?:|file:|link:|workspace:|npm:|[\w.-]+/[\w.-]+(#|$))", spec.strip()):
        return spec.strip()
    return ""


def _cargo(text: str) -> tuple[set[tuple[str, str]], dict]:
    doc = tomllib.loads(text)
    deps: set[tuple[str, str]] = set()
    def table(t):
        for key, spec in (t or {}).items():
            name = spec.get("package", key) if isinstance(spec, dict) else key
            deps.add((name, _src(spec)))
    tables = [doc, doc.get("workspace", {})] + list(doc.get("target", {}).values())
    for t in tables:
        for k in ("dependencies", "dev-dependencies", "build-dependencies"):
            table(t.get(k))
    special = {k: doc.get(k) for k in ("patch", "replace")}
    special["package.build"] = doc.get("package", {}).get("build")
    special["package.links"] = doc.get("package", {}).get("links")
    return deps, special


def _npm(text: str) -> tuple[set[tuple[str, str]], dict]:
    doc = json.loads(text)
    deps = set()
    for k in ("dependencies", "devDependencies", "peerDependencies", "optionalDependencies"):
        for name, spec in (doc.get(k) or {}).items():
            deps.add((name, _src(spec)))
    for name in doc.get("bundleDependencies") or doc.get("bundledDependencies") or []:
        deps.add((name, ""))
    return deps, {k: doc.get(k) for k in ("scripts", "overrides", "resolutions", "pnpm", "workspaces")}


_PEP508 = re.compile(r"\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*(\[[^\]]*\])?\s*(.*)")


def _pep508(req: str) -> tuple[str, str]:
    m = _PEP508.match(req)
    if not m:
        return (req.strip(), "unparsed")
    rest = m.group(3)
    src = rest.split("@", 1)[1].split(";")[0].strip() if rest.lstrip().startswith("@") else ""
    return (re.sub(r"[-_.]+", "-", m.group(1)).lower(), src)


def _requirements(text: str) -> tuple[set[tuple[str, str]], dict]:
    deps, special = set(), []
    for raw in text.splitlines():
        line = raw.split(" #", 1)[0].strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("-") or "://" in line or line.startswith((".", "/")):
            special.append(line)  # options (-r, -e, --index-url, ...) and direct URLs/paths
            continue
        deps.add(_pep508(line))
    return deps, {"options and direct URLs": sorted(special)}


def _pyproject(text: str) -> tuple[set[tuple[str, str]], dict]:
    doc = tomllib.loads(text)
    deps = set()
    proj = doc.get("project", {})
    reqs = list(proj.get("dependencies", []))
    for group in proj.get("optional-dependencies", {}).values():
        reqs += group
    for group in doc.get("dependency-groups", {}).values():
        reqs += [r for r in group if isinstance(r, str)]
    reqs += doc.get("build-system", {}).get("requires", [])
    deps |= {_pep508(r) for r in reqs}
    poetry = doc.get("tool", {}).get("poetry", {})
    tables = [poetry.get("dependencies"), poetry.get("dev-dependencies")]
    tables += [g.get("dependencies") for g in poetry.get("group", {}).values()]
    for t in tables:
        for name, spec in (t or {}).items():
            deps.add((re.sub(r"[-_.]+", "-", name).lower(), _src(spec)))
    tool = doc.get("tool", {})
    special = {"uv.sources": tool.get("uv", {}).get("sources"), "uv.index": tool.get("uv", {}).get("index"),
               "poetry.source": poetry.get("source"), "build-backend": doc.get("build-system", {}).get("build-backend")}
    return deps, special


def _gomod(text: str) -> tuple[set[tuple[str, str]], dict]:
    deps, special, block = set(), [], None
    for raw in text.splitlines():
        line = raw.split("//", 1)[0].strip()
        if not line:
            continue
        if block:
            if line == ")":
                block = None
                continue
            words = line.split()
        else:
            m = re.match(r"(require|replace|exclude|retract|module|go|toolchain|godebug|tool)\b\s*(.*)", line)
            if not m:
                continue
            if m.group(2) == "(":
                block = m.group(1)
                continue
            block_kw, words = m.group(1), m.group(2).split()
            if block_kw == "require" and words:
                deps.add((words[0], ""))
            elif block_kw in ("replace", "tool"):
                special.append(block_kw + " " + " ".join(words))
            continue
        if block == "require" and words:
            deps.add((words[0], ""))
        elif block in ("replace", "tool"):
            special.append(block + " " + " ".join(words))
    return deps, {"replace/tool": sorted(special)}


def _pubspec(text: str) -> tuple[set[tuple[str, str]], dict]:
    doc = yaml.safe_load(text) or {}
    deps = set()
    for k in ("dependencies", "dev_dependencies"):
        for name, spec in (doc.get(k) or {}).items():
            deps.add((name, _src(spec)))
    return deps, {"dependency_overrides": doc.get("dependency_overrides")}


def parse_manifest(path: str, text: str) -> tuple[set[tuple[str, str]], dict]:
    base = path.rsplit("/", 1)[-1]
    parser = {"Cargo.toml": _cargo, "package.json": _npm, "pyproject.toml": _pyproject,
              "go.mod": _gomod, "pubspec.yaml": _pubspec}.get(base, _requirements)
    return parser(text)


def dependency_problems(path: str, base_text: str | None, head_text: str | None) -> list[str]:
    """New dependency names or sources, and changed build hooks (special keys)."""
    empty = "{}" if path.endswith("package.json") else ""
    try:
        before = parse_manifest(path, empty if base_text is None else base_text)
        after = parse_manifest(path, empty if head_text is None else head_text)
    except Exception as e:  # noqa: BLE001 — anything unparsable fails closed
        return ["%s: could not parse the manifest (%s)" % (path, type(e).__name__)]
    problems = []
    old_names = {n for n, _ in before[0]}
    new = sorted(after[0] - before[0])
    new_names = sorted({n for n, _ in new if n not in old_names})
    new_sources = ["%s (%s)" % (n, s) for n, s in new if s and n in old_names]
    if new_names:
        problems.append("%s: adds new dependencies: %s" % (path, ", ".join(new_names)))
    if new_sources:
        problems.append("%s: points dependencies at a new source: %s" % (path, ", ".join(new_sources)))
    changed = sorted(k for k, v in after[1].items() if v not in (None, [], {}, "") and v != before[1].get(k))
    if changed:
        problems.append("%s: changes %s" % (path, ", ".join(changed)))
    return problems


# ── SQL ──────────────────────────────────────────────────────────────────────


_SQL_COMMENT_OR_LITERAL = re.compile(r"--[^\n]*|'(?:[^']|'')*'")


def _sql_code(text: str) -> str:
    """SQL with -- comments removed and '...' literals replaced by ''.

    One left-to-right pass, so a quote inside a comment, or -- inside a
    literal, cannot hide the code that follows it.
    """
    return _SQL_COMMENT_OR_LITERAL.sub(lambda m: "" if m.group(0).startswith("--") else "''", text)


_QUALIFIED = re.compile(
    r"\b(FROM|JOIN|INTO|UPDATE|TABLE|REFERENCES|ON)\s+(?:ONLY\s+)?(?:IF\s+(?:NOT\s+)?EXISTS\s+)?"
    r"\"?([A-Za-z_][A-Za-z0-9_]*)\"?\s*\.\s*\"?[A-Za-z_]", re.I)


def sql_problems(path: str, added: list[str], mig: dict) -> list[str]:
    code = _sql_code("\n".join(added))
    problems = []
    for pat in mig.get("deny_sql", []):
        m = re.search(pat, code, re.I)
        if m:
            problems.append("%s: migration does more than app-schema changes (%s)" % (path, m.group(0).strip()))
    app = {s.lower() for s in mig.get("app_schemas", [])}
    foreign = {s.lower() for s in mig.get("foreign_schemas", [])}
    bad = set()
    for kw, schema in _QUALIFIED.findall(code):
        s = schema.lower()
        if s in foreign or (kw.upper() != "ON" and app and s not in app):
            bad.add(s)
    if bad:
        problems.append("%s: migration touches schema(s) outside %s: %s" % (
            path, "/".join(sorted(app)) or "the app's", ", ".join(sorted(bad))))
    return problems


# ── evaluation (pure apart from `fetch`; unit-tested) ────────────────────────


def _check_deny_path(path: str, paths: list[str], deny: list[str]) -> list[str]:
    hit = next((g for p in paths for g in deny if glob_match(p, g)), None)
    if hit:
        return ["%s: CI/deploy/infra path (%s)" % (path, hit)]
    return []


def _check_sensitive_word(path: str, paths: list[str], words: list[str], exempt: list[str]) -> list[str]:
    word = next((w for p in paths if not any(glob_match(p, g) for g in exempt)
                 for w in words if w in p.lower()), None)
    if word:
        return ["%s: secrets/auth-handling path (%r)" % (path, word)]
    return []


def _check_manifest(path: str, status: str, previous_filename: str | None, get) -> list[str]:
    try:
        base_path = previous_filename or path
        base_text = (get(base_path, "base") if status != "added" and is_manifest(base_path) else None)
        head_text = get(path, "head") if status != "removed" else None
    except Exception as e:  # noqa: BLE001 — anything unreadable fails closed
        return ["%s: could not read the manifest (%s)" % (path, e)]
    return dependency_problems(path, base_text, head_text)


def _check_code_patterns(path: str, pats: list[str], added: list[str]) -> list[str]:
    for pat in pats:
        line = next((l for l in added if re.search(pat, l)), None)
        if line is not None:
            return ["%s: adds process/env/socket code (%s): %.80s" % (path, pat, line.strip())]
    return []


def _check_migration(path: str, added: list[str], mig: dict) -> list[str]:
    return sql_problems(path, added, mig)


def evaluate(files: list[dict], policy: dict, fetch=None) -> list[str]:
    """Problems with the PR's files (empty = pass).

    Each file: {filename, status, patch?, previous_filename?} as the GitHub
    compare API returns them. fetch(path, "base"|"head") returns the
    file's text at that side of the PR, or None if it does not exist there;
    it is called for dependency manifests, and for files a pattern must scan
    whose patch the API left out. It may raise: that fails closed.
    """
    problems: list[str] = []
    deny = list(policy.get("deny_paths", [])) + list(policy.get("extra_deny_paths") or [])
    words = [w.lower() for w in policy.get("sensitive_path_words", [])]
    exempt = policy.get("sensitive_path_exempt") or []
    code_patterns = policy.get("code_patterns", {})
    mig = policy.get("migrations", {})

    def get(path, side):
        if fetch is None:
            raise RuntimeError("no fetcher")
        return fetch(path, side)

    for f in files:
        path, status = f["filename"], f["status"]
        paths = [path] + ([f["previous_filename"]] if f.get("previous_filename") else [])

        deny_problems = _check_deny_path(path, paths, deny)
        if deny_problems:
            problems += deny_problems
            continue

        word_problems = _check_sensitive_word(path, paths, words, exempt)
        if word_problems:
            problems += word_problems
            continue

        if any(is_manifest(p) for p in paths):
            problems += _check_manifest(path, status, f.get("previous_filename"), get)
            continue

        if status == "removed":
            continue
        ext = path.rsplit(".", 1)[-1].lower() if "." in path.rsplit("/", 1)[-1] else ""
        pats = code_patterns.get(ext) or []
        is_mig = any(glob_match(path, g) for g in mig.get("paths", []))
        if not pats and not is_mig:
            continue
        prev = f.get("previous_filename")
        prev_ext = prev.rsplit(".", 1)[-1].lower() if prev and "." in prev.rsplit("/", 1)[-1] else ""
        prev_scanned = bool(code_patterns.get(prev_ext)) or any(glob_match(prev, g) for g in mig.get("paths", [])) if prev else True
        if f.get("patch") is not None and prev_scanned:
            added = _patch_added(f["patch"])
        elif status == "renamed" and not f.get("changes") and prev_scanned:
            added = []  # a pure rename between scanned names adds no lines
        else:
            try:
                text = get(path, "head")
            except Exception as e:  # noqa: BLE001
                problems.append("%s: no diff and could not read the file (%s)" % (path, e))
                continue
            added = (text or "").splitlines()
        problems += _check_code_patterns(path, pats, added)
        if is_mig:
            problems += _check_migration(path, added, mig)
    return problems


def approved_by(events: list[dict], label: str, approvers: list[str]) -> bool:
    """Whether `label` is on, put there last by one of `approvers`.

    events: the issue events API list, oldest first.
    """
    allowed = {a.lower() for a in approvers}
    last = None
    for e in events:
        if (e.get("label") or {}).get("name") != label:
            continue
        if e.get("event") == "labeled":
            last = ((e.get("actor") or {}).get("login") or "").lower()
        elif e.get("event") == "unlabeled":
            last = None
    return last in allowed


def screened(issues: list[dict], policy: dict) -> list[int]:
    """Issues only automated screening vetted (no approval by an approver)."""
    screened_label = policy.get("screened_label", "archon:auto-approved")
    return [i["number"] for i in issues
            if screened_label in i["labels"] and not i.get("approved", False)]


def applies(pull: dict, nums: list[int], policy: dict, pr_approved: bool = False) -> bool:
    """Whether the denylist judges this PR: it closes a screened-only issue,
    or it is factory output (screened_branches / screened_authors) that no
    approver approved (pr_approved)."""
    if nums:
        return True
    if pr_approved:
        return False
    ref = (pull.get("head") or {}).get("ref") or ""
    author = (pull.get("user") or {}).get("login") or ""
    return (any(glob_match(ref, g) for g in policy.get("screened_branches") or [])
            or author in (policy.get("screened_authors") or []))


# ── GitHub I/O ───────────────────────────────────────────────────────────────


class GitHub:
    def __init__(self, repo: str, token: str):
        self.repo, self.token = repo, token
        self.base = "https://api.github.com/repos/%s" % repo

    def api(self, url: str, data: bytes | None = None, raw: bool = False):
        req = urllib.request.Request(url if url.startswith("https:") else self.base + url, data=data, headers={
            "Authorization": "Bearer " + self.token,
            "Accept": "application/vnd.github.raw" if raw else "application/vnd.github+json",
            "User-Agent": "unsafe-change-check",
        })
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.read().decode() if raw else json.load(r)

    def content(self, path: str, ref: str) -> str | None:
        try:
            return self.api("/contents/%s?ref=%s" % (urllib.parse.quote(path), ref), raw=True)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            raise

    def compare(self, base: str, head: str) -> tuple[str, list[dict]]:
        """(merge-base sha, changed files) of base...head. No paging parameters:
        the files list is not paginated and holds at most COMPARE_FILE_CAP files."""
        c = self.api("/compare/%s...%s" % (base, head))
        return c["merge_base_commit"]["sha"], c["files"]

    def approved(self, n: int, labels: list[str], policy: dict) -> bool:
        """Whether an approver put approved_label on issue or PR n."""
        label = policy.get("approved_label", "archon:approved")
        if label not in labels:
            return False
        events, page = [], 1
        while True:
            batch = self.api("/issues/%d/events?per_page=100&page=%d" % (n, page))
            events += batch
            if len(batch) < 100:
                return approved_by(events, label, policy.get("approvers") or [])
            page += 1

    def closing_issues(self, pr: int, body: str, policy: dict) -> list[dict]:
        owner, name = self.repo.split("/", 1)
        q = {"query": "query($o:String!,$n:String!,$p:Int!){repository(owner:$o,name:$n){pullRequest(number:$p)"
                      "{closingIssuesReferences(first:20){nodes{number repository{nameWithOwner}}}}}}",
             "variables": {"o": owner, "n": name, "p": pr}}
        gql = self.api("https://api.github.com/graphql", json.dumps(q).encode())
        nodes = gql["data"]["repository"]["pullRequest"]["closingIssuesReferences"]["nodes"]
        numbers = {n["number"] for n in nodes if n["repository"]["nameWithOwner"].lower() == self.repo.lower()}
        numbers |= {int(m) for m in CLOSING_RE.findall(body or "")}
        out = []
        for n in sorted(numbers):
            labels = [l["name"] for l in self.api("/issues/%d" % n).get("labels", [])]
            out.append({"number": n, "labels": labels, "approved": self.approved(n, labels, policy)})
        return out

def check_pr(gh: GitHub, pr: int, policy: dict, force: bool = False,
             head_sha: str | None = None, base_sha: str | None = None) -> tuple[int, list[str], str]:
    """(exit code, problems, summary line)."""
    pull = gh.api("/pulls/%d" % pr)
    nums = screened(gh.closing_issues(pr, pull.get("body") or "", policy), policy)
    pr_labels = [l["name"] for l in pull.get("labels") or []]
    if not force and not applies(pull, nums, policy, gh.approved(pr, pr_labels, policy)):
        return 0, [], ("unsafe-change: not applicable (the PR closes no issue that only "
                       "automated screening vetted and is not factory output)")
    # The file list, its patches and the contents all come from fixed commits
    # (the event's, in CI), so a push during the run cannot mix two states.
    head = head_sha or pull["head"]["sha"]
    merge_base, files = gh.compare(base_sha or pull["base"]["sha"], head)
    shas = {"base": merge_base, "head": head}
    problems = []
    if len(files) >= COMPARE_FILE_CAP:
        problems.append("the comparison lists %d files, the most the API returns; "
                        "too many to check at one SHA" % len(files))
    problems += evaluate(files, policy, lambda path, side: gh.content(path, shas[side]))
    closes = ", ".join("#%d" % n for n in nums) or ("(none; forced)" if force else "(none; factory branch/author)")
    if problems:
        return 1, problems, "unsafe-change: FAILED (closes %s):" % closes
    return 0, [], "unsafe-change: ok — %d file(s), nothing on the denylist (closes %s)" % (len(files), closes)


def dry_run(gh: GitHub, prs: list[str], policy: dict) -> None:
    held = 0
    for n in prs:
        try:
            code, problems, _ = check_pr(gh, int(n), policy, force=True)
        except Exception as e:  # one unreadable PR still leaves a verdict for the rest
            code, problems = 1, ["could not be checked: %s: %s" % (type(e).__name__, e)]
        held += code
        print("#%s %s" % (n, "HOLD" if code else "pass"))
        for p in problems:
            print("    - " + p)
    print("%d of %d would be held" % (held, len(prs)))


WORKFLOW_RUNS = "/actions/workflows/unsafe-change.yml/runs?per_page=100&head_sha=%s"
_RUN_TITLE_RE = re.compile(r"unsafe-change #(\d+)")


def _run_for_pr(run: dict, pull: dict) -> bool:
    """Whether `run` judged `pull` (stamped run-name first, else API PR/head fields)."""
    m = _RUN_TITLE_RE.fullmatch(run.get("display_title") or "")
    if m:
        return int(m.group(1)) == pull["number"]
    # Pre-merge runs lack the run-name stamp: fall back to pull_requests, or head branch+repo for forks.
    prs = run.get("pull_requests") or []
    if prs:
        return any(p.get("number") == pull["number"] for p in prs)
    head = pull.get("head") or {}
    run_repo = (run.get("head_repository") or {}).get("full_name")
    pull_repo = (head.get("repo") or {}).get("full_name")
    return bool(run.get("head_branch") and run.get("head_branch") == head.get("ref")
                and run_repo and run_repo == pull_repo)


def stale_passes(gh: GitHub, policy: dict) -> list[int]:
    """Ids of the newest unsafe-change runs that passed on an open PR which would fail now.

    The verdict depends on labels and issue links, and changing those on an
    issue starts no run on the PR.
    """
    stale, page = [], 1
    while True:
        pulls = gh.api("/pulls?state=open&per_page=100&page=%d" % page)
        for pull in pulls:
            runs = [r for r in gh.api(WORKFLOW_RUNS % pull["head"]["sha"])["workflow_runs"]
                    if _run_for_pr(r, pull)]
            newest = max(runs, key=lambda r: r["run_started_at"], default=None)
            if not newest or newest["conclusion"] != "success":
                continue
            try:
                code = check_pr(gh, pull["number"], policy)[0]
            except Exception as e:  # noqa: BLE001 — a pass that cannot be confirmed is re-run
                print("#%d could not be checked: %s" % (pull["number"], type(e).__name__), file=sys.stderr)
                code = 1
            if code:
                stale.append(newest["id"])
        if len(pulls) < 100:
            return stale
        page += 1


def main(argv: list[str]) -> int:
    if argv[:1] == ["--dry-run"]:
        args = argv[1:]
        policy_path = POLICY_PATH
        if args[:1] == ["--policy"]:
            policy_path, args = args[1], args[2:]
        policy = load_policy(policy_path)
        token = subprocess.run(["gh", "auth", "token"], capture_output=True, text=True, check=True).stdout.strip()
        repo = os.environ.get("GITHUB_REPOSITORY") or subprocess.run(
            ["gh", "repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"],
            capture_output=True, text=True, check=True).stdout.strip()
        dry_run(GitHub(repo, token), args, policy)
        return 0
    gh = GitHub(os.environ["GITHUB_REPOSITORY"], os.environ["GITHUB_TOKEN"])
    if argv[:1] == ["--stale"]:
        for run_id in stale_passes(gh, load_policy()):
            print(run_id)
        return 0
    code, problems, summary = check_pr(gh, int(os.environ["PR_NUMBER"]), load_policy(),
                                     head_sha=os.environ["HEAD_SHA"], base_sha=os.environ["BASE_SHA"])
    print(summary)
    for p in problems:
        print("  - " + p)
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
