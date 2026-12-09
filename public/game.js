(() => {
const cvs = document.getElementById('game');
const dctx = cvs.getContext('2d');
const W = 320, H = 192, T = 16;
// the world is drawn at 320x192 into an off-screen canvas, then scaled up;
// text and Lyra's thoughts are drawn afterwards at full screen resolution
const lo = document.createElement('canvas'); lo.width = W; lo.height = H;
const ctx = lo.getContext('2d');
ctx.imageSmoothingEnabled = false;
let S = 2;
const textQ = [];
const GRAV = 0.25, JUMPV = -3.35, RUN = 1.4, MAXF = 5;

/* ---------- House ----------
 Each room is one screen (20x12 tiles). Rooms sit on a grid (gx, gy):
 walking off the left/right edge goes to the neighbouring room.
 Digits are doorways: the two doors with the same digit are linked (JUMP while standing in one).
 #  wall   B bed  S sofa  C bookcase/cabinet  L dresser  F fridge  U counter  H stool
 =  shelf   t table (both: jump up through, DOWN to drop)
 P start  o box  v vase  r roomba  f fish  n catnip  M feeding robot  w bedroom window
 x plate→red gate X   y plate→blue gate Y   k light switch→yellow gate K   W study window
 A bath rim  ~ bath water  * cactus  e sparking cable  h hob  g desk fan  Z thermostat  R radiator  m hooman
*/
const ROOMS = {
  bathroom: { name:"Bathroom", gx:0, gy:0,
    pal:{ bg:'#20343a', stripe:'#263d44', base:'#6f8088', hi:'#a3b4bc', hi2:'#8898a0', lo:'#4a5860' },
    map:[
      "####################",
      "#..................#",
      "#..................#",
      "#..................#",
      "#..................#",
      "#..................#",
      "#..................#",
      "#..................#",
      "#..v...f...o.......#",
      "#..LLA...ALLL.......",
      "#yyLLA~~~ALLL...f...",
      "####################" ] },
  bedroom: { name:"Bedroom", gx:1, gy:0,
    pal:{ bg:'#2d2244', stripe:'#33284e', base:'#6b4a3a', hi:'#94705a', hi2:'#7d5846', lo:'#48301f' },
    map:[
      "####################",
      "#..................#",
      "#..................#",
      "#..................#",
      "#..................#",
      "#..................#",
      "#............f.....#",
      "#.....w......CC....#",
      "#............CC....#",
      "....P.f....LLCC.....",
      "...BBBBB...LLCC.....",
      "####################" ] },
  landing: { name:"Landing", gx:2, gy:0,
    pal:{ bg:'#23283a', stripe:'#292f44', base:'#5b4a44', hi:'#86716a', hi2:'#6d5a53', lo:'#3b302b' },
    map:[
      "####################",
      "#.................##",
      "#.................##",
      "#.................##",
      "#.................##",
      "#.................##",
      "#..f..............##",
      "#..LL.............##",
      "#..LL.............##",
      "..................K.",
      ".....H...1........K.",
      "####################" ] },
  study: { name:"Study", gx:3, gy:0,
    pal:{ bg:'#1e2a2c', stripe:'#243234', base:'#4a3426', hi:'#76553f', hi2:'#5c4230', lo:'#2e2018' },
    map:[
      "####################",
      "#..................#",
      "#..................#",
      "#..................#",
      "#..................#",
      "#....f.............#",
      "#....CC............#",
      "#....CC.........W..#",
      "#....CC........#####",
      "..R..CC..m.....#####",
      ".....CC.SSSS...#####",
      "####################" ] },
  kitchen: { name:"Kitchen", gx:1, gy:1,
    pal:{ bg:'#1f3029', stripe:'#253a31', base:'#8a7a62', hi:'#bfae8e', hi2:'#a08f74', lo:'#5e5241' },
    map:[
      "####################",
      "#...#..............#",
      "#...#..............#",
      "#...#..............#",
      "#...#..............#",
      "#...#..............#",
      "#...#.........f....#",
      "#...#........===...#",
      "#...X.......v.h....#",
      "#...X.......UUUU....",
      "#.n.X.MxxxxxUUUUH...",
      "####################" ] },
  hall: { name:"Hall", gx:2, gy:1,
    pal:{ bg:'#1d2838', stripe:'#233044', base:'#58606f', hi:'#8a93a4', hi2:'#6c7483', lo:'#3a404c' },
    map:[
      "####################",
      "#..................#",
      "#..................#",
      "#..................#",
      "#..................#",
      "#..............f...#",
      "#.............===..#",
      "#.........1........#",
      "#........###.......#",
      ".........####.......",
      "....o....#####..f...",
      "####################" ] },
  living: { name:"Living Room", gx:3, gy:1,
    pal:{ bg:'#35202e', stripe:'#3e2536', base:'#5e3f2e', hi:'#8c6247', hi2:'#72503b', lo:'#3d281d' },
    map:[
      "####################",
      "#..................#",
      "#..................#",
      "#..................#",
      "#..................#",
      "#...................",
      "#................fk.",
      "#................LL#",
      "#........f.......LL#",
      "..........tt.....LL#",
      ".....LLL...r.SSSSLL#",
      "####################" ] },
  office: { name:"Office", gx:4, gy:1,
    pal:{ bg:'#252a30', stripe:'#2b3138', base:'#5a5048', hi:'#857a70', hi2:'#6c625a', lo:'#3a332e' },
    map:[
      "####################",
      "#..#...............#",
      "#..#...............#",
      "#..#............Z..#",
      "#..#.............CC#",
      "...Y.............CC#",
      "...Y.............CC#",
      "####...........LLCC#",
      "####.......f.g.LLCC#",
      "####......tttt.LLCC#",
      "####H.*.H..ee.fLLCC#",
      "####################" ] },
};
const ROOM_IDS = Object.keys(ROOMS);
const roomAt = (gx, gy) => ROOM_IDS.find(id => ROOMS[id].gx === gx && ROOMS[id].gy === gy);

// The escape, step by step. A step is `ready` once it can be reached and `done`
// once it is solved; plates only count when something heavy (not Lyra) holds them.
// `where` is Lyra's thought pointing at the step's room from anywhere else.
const STEPS = [
  { key:'Y', room:'bathroom', ready: () => true, done: () => heldOpen('Y'),
    where: "Dat blue plate in da bathroom, left of mah bedroom. Sumthin heavy has to sit on it." },
  { key:'X', room:'kitchen', ready: () => true, done: () => story.hasZoomies || heldOpen('X'),
    where: "Sumthin smells AMAZING in da kitchen, downstairs on da left. Behind a red gate." },
  { key:'catnip', room:'kitchen', ready: () => story.gateOpen.X, done: () => story.hasZoomies,
    where: "Da red gate in da kitchen iz open. Da amazing smell iz in dere!" },
  { key:'K', room:'living', ready: () => story.hasZoomies, done: () => story.gateOpen.K,
    where: "Dat light switch in da living room, downstairs on da right. Zoomies: ready." },
  { key:'heat', room:'office', ready: () => story.hasZoomies && heldOpen('Y'), done: () => story.heatingOn || story.windowOpen,
    where: "Hooman's office iz through da gap, top right of da living room. Da THERMOSTAT iz in dere." },
  { key:'valve', room:'study', ready: () => story.gateOpen.K, done: () => story.valveOpen || story.windowOpen,
    where: "Da study iz past da landing gate. Dat radiator by da door haz a valve..." },
  { key:'window', room:'study', ready: () => story.valveOpen && story.heatingOn, done: () => story.windowOpen,
    where: "Radiator iz toasty. Now wait in da study for hooman to get sweaty..." },
  { key:'net', room:'study', ready: () => story.windowOpen, done: () => story.netDown,
    where: "Hooman opened da study window! Bap da mosquito net until it falls!" },
  { key:'out', room:'study', ready: () => story.netDown, done: () => false,
    where: "Da net iz down. Up on da study window seat and OUT! (Zoomies help.)" },
];
function heldOpen(g){ return story.gateOpen[g] && ROOM_IDS.some(id => world[id].plates.some(pl => pl.g === g && pl.held)); }
function nextStep(){ return STEPS.find(s => !s.done() && s.ready()) || STEPS[STEPS.length - 1]; }

// Lyra's next-step thought for the room she is in, and the room it points to
// (the top-bar map pulses that room). Rooms with their own unsolved puzzle point
// at themselves; the rest point at the next step of the escape.
function hintFor(id){
  const s = nextStep(), go = { text: s.where, room: s.room };
  const here = text => ({ text, room: id });
  switch (id) {
    case 'bathroom':
      if (heldOpen('Y')) return go;
      return here("Da bath iz full of WATER. *shudder* Dat blue plate over dere... and dat laundry basket could be a stepping stone.");
    case 'bedroom':
      if (story.birdState === 'perched') return here("BIRB. Dere iz a birb. (Move left or right to go.)");
      return go;
    case 'landing':
    case 'hall':
      return go;
    case 'kitchen':
      if (story.hasZoomies) return go;
      if (story.gateOpen.X) return here("Gate iz open. Da amazing smell iz in dere.");
      if (seen.has('plateX')) return here("Gate opens when sumthin heavy sits on da red plates. What iz heavy... and knockable... (Careful: dat hob gets HOT.)");
      return here("Sumthin smells AMAZING behind dat red gate. Dem red plates look sus. (Careful: dat hob gets HOT.)");
    case 'living':
      if (!story.hasZoomies) return { text: "Dat switch iz waaay too high. I need da zoomies. Sumthin in da kitchen smells... zoomy. And I am NOT touching da Roomba.", room: 'kitchen' };
      if (story.gateOpen.K) return go;
      return here("From da end of da sofa: jump, den JUMP again in da air to grab da tall cabinet. Den bap da switch. Avoid da Roomba.");
    case 'office':
      if (!story.gateOpen.Y) return { text: "A blue gate. Blue like... dat plate in da bathroom, next to mah bedroom.", room: 'bathroom' };
      if (story.heatingOn) return go;
      return here("Da THERMOSTAT iz on da wall, up top. Climb da cabinet and bookcase. Watch da wires and da cactus. Da fan can be bapped off.");
    case 'study':
      if (story.netDown) return here("Da net iz down. Up on da window seat and OUT! (Zoomies help.)");
      if (story.windowOpen) return here("Hooman opened da window! But dere's a mosquito net. Bap it until it falls!");
      if (story.valveOpen && story.heatingOn) return here("Radiator iz toasty. Now wait for hooman to get sweaty...");
      if (story.valveOpen) return { text: "Valve iz open but da radiator iz cold. Da heating iz off. Hooman keeps da thermostat in da office.", room: 'office' };
      return here("Hooman opens da window when it gets hot in here. Dat radiator by da door haz a valve...");
  }
  return { text: '', room: id };
}

/* ---------- World ---------- */
const GATES = {
  X: { col:'#ff6b6b', plate:{ player:"Da gate opened when I stood here! ...and it closes when I get off. Needs sumthin heavy to sit on it.",
                              heavy:"Heavy fings on plates keep da gates open. I iz genius." } },
  Y: { col:'#6bd0ff', plate:{ player:"A blue plate. Sumthin clunked... but it'll unclunk when I step off. Needs sumthin heavy.",
                              heavy:"Clunk! Heavy fing on da blue plate. Dat blue gate in hooman's office must be open now." } },
  K: { col:'#ffd35a' },
};
const perGate = v => { const o = {}; for (const g in GATES) o[g] = v; return o; };

let state = 'title', world, cur, grid, player, objs, roombas, fishes, plates, levers, feeders, kibbles, fans;
let story = newStory(), anim = newAnim();
let fishTotal = 0, fishGot = 0, deaths = 0;
let frame = 0, cardT = 0, deadT = 0, exitT = 0, winT = 0, fadeT = 0;
let thoughts = [], seen = new Set();
let deathMsg = '', winCatY = 118;
let hintMask = '', hintPending = null, idleT = 0, idleSeen = new Set(), lastAutoF = -1e9, lastAutoText = '', autoCount = {};
let particles = [];

fishTotal = ROOM_IDS.reduce((n, id) => n + ROOMS[id].map.join('').split('f').length - 1, 0);

// The escape rules: everything gameplay and hints decide on. Presentation lives in anim.
function newStory(){
  return { gateOpen:perGate(false), leverOn:false, hasZoomies:false,
           heatingOn:false, valveOpen:false, heat:0, windowOpen:false, netHits:0, netDown:false,
           birdState:'perched', birdT:0 };
}
function newAnim(){
  return { gates:perGate(0), win:0, netFall:0, netShake:0 };
}

function newPlayer(){
  return { x:0, y:0, w:12, h:10, vx:0, vy:0, facing:1, ground:true, state:'normal',
           coyote:0, jumpBuf:0, grabCD:0, pawT:0, dropT:0, ct:0, meowT:0, pushing:false, dbl:false,
           cx0:0, cy0:0, cx1:0, cy1:0 };
}

function parseRoom(id){
  const def = ROOMS[id];
  const r = { id, def, grid:[], objs:[], roombas:[], fishes:[], plates:[], levers:[], doors:[], items:[], feeders:[], kibbles:[], fans:[], human:null, visited:false, start:null, entry:null };
  def.map.forEach((row, ty) => {
    r.grid[ty] = [];
    [...row].forEach((c, tx) => {
      let t = c;
      if (c === 'P') { r.start = { x:tx*T+2, y:ty*T+6 }; t = '.'; }
      else if (c === 'o') { r.objs.push({ type:'box', x:tx*T+1, y:ty*T+2, w:14, h:14, vx:0, vy:0, ground:true }); t = '.'; }
      else if (c === 'v') { r.objs.push({ type:'vase', x:tx*T+4, y:ty*T+5, w:8, h:11, vx:0, vy:0, ground:true }); t = '.'; }
      else if (c === 'r') { r.roombas.push({ x:tx*T, y:ty*T+9, w:16, h:7, vx:-0.6 }); t = '.'; }
      else if (c === 'f') { r.fishes.push({ x:tx*T+3, y:ty*T+6, w:10, h:5, got:false }); t = '.'; }
      else if (c === 'n') { r.items.push({ kind:'catnip', x:tx*T+5, y:ty*T+9, w:6, h:7, got:false }); t = '.'; }
      else if (c === 'x' || c === 'y') r.plates.push({ tx, ty, g:c.toUpperCase(), down:false });
      else if (c === 'k') r.levers.push({ tx, ty });
      else if (c >= '1' && c <= '9') r.doors.push({ tx, ty, d:c });
      else if (c === 'M') r.feeders.push({ tx, ty, hits:0, shake:0, cool:0 });
      else if (c === 'g') r.fans.push({ tx, ty, on:true, dir:-1 });
      else if (c === 'm') { r.human = { sx:tx*T + 8, x:tx*T + 8, tx:14*T + 4, state:'sit', t:0 }; t = '.'; }
      r.grid[ty][tx] = t;
    });
  });
  return r;
}

function bindRoom(){
  grid = cur.grid; objs = cur.objs; roombas = cur.roombas; fishes = cur.fishes;
  plates = cur.plates; levers = cur.levers; feeders = cur.feeders; kibbles = cur.kibbles; fans = cur.fans;
}

function enterRoom(id, px, py, facing){
  cur = world[id]; bindRoom();
  const p = player;
  p.x = px; p.y = py; p.facing = facing; p.state = 'normal'; p.vy = Math.min(p.vy, 0);
  p.jumpBuf = 0; p.dbl = false; p.grabCD = 0;
  cur.entry = { x:px, y:py, facing };
  particles = []; fadeT = 16;
  updatePlates(true);
  for (const g in anim.gates) anim.gates[g] = story.gateOpen[g] ? 1 : 0;
  const first = !cur.visited; cur.visited = true;
  roomThought(id, first);
  if (first && hintFor(id).room === id) hintPending = 'entry';
}

function resetRoom(){
  const fresh = parseRoom(cur.id);
  cur.objs = fresh.objs; cur.roombas = fresh.roombas;
  bindRoom();
  respawnAtEntry();
  updatePlates(true);
}

function respawnAtEntry(){
  const e = cur.entry;
  Object.assign(player, { x:e.x, y:e.y, facing:e.facing, vx:0, vy:0, state:'normal', dbl:false });
}

function newGame(){
  world = {};
  for (const id of ROOM_IDS) world[id] = parseRoom(id);
  story = newStory(); anim = newAnim();
  fishGot = 0; deaths = 0; thoughts = []; seen = new Set();
  player = newPlayer();
  const s = world.bedroom.start;
  state = 'play';
  enterRoom('bedroom', s.x, s.y, 1);
  resetHints();
  fadeT = 30;
  think("BIRB. Dere iz a birb. I must haz dat birb.", 260);
  think("(Move left or right to go get it.)", 400);
}

/* ---------- Lyra's thoughts ---------- */
function think(txt, dur){
  if (thoughts.some(t => t.text === txt)) return;
  thoughts.push({ text:txt, t:0, dur: dur || Math.max(200, txt.length * 4.5) });
  if (thoughts.length > 3) thoughts.splice(1, 1);
}
function thinkOnce(key, txt, dur){ if (seen.has(key)) return; seen.add(key); think(txt, dur); }
function thinkNow(txt, dur){ thoughts = []; think(txt, dur); }
function showHint(){ if (state === 'play' || state === 'dead') { thinkNow(hintFor(cur.id).text); idleT = 0; } }

// Automatic next-step hints: when a step is solved, on first entry to a room with
// something to do, and after IDLE_T frames without progress (once per step).
// They queue behind whatever Lyra is thinking, never pause, and are rate-limited.
const IDLE_T = 60 * 60, AUTO_GAP = 10 * 60;
const stepMask = () => STEPS.map(s => s.done() ? 1 : 0).join('');
function resetHints(){
  hintMask = stepMask(); hintPending = null; idleT = 0; idleSeen = new Set();
  lastAutoF = -1e9; lastAutoText = ''; autoCount = { solved:0, entry:0, idle:0 };
}
function autoHint(reason){
  const h = hintFor(cur.id);
  if (!h.text || thoughts.some(t => t.text === h.text)) return;
  if (reason !== 'idle' && h.text === lastAutoText) return;
  if (reason === 'entry' && frame - lastAutoF < AUTO_GAP) return;
  think(h.text); lastAutoF = frame; lastAutoText = h.text; autoCount[reason]++;
}
function updateHints(){
  const mask = stepMask();
  if (mask !== hintMask) {
    if ([...mask].some((c, i) => c === '1' && hintMask[i] === '0')) hintPending = 'solved';
    hintMask = mask; idleT = 0;
  }
  if (++idleT >= IDLE_T && !idleSeen.has(mask)) { idleSeen.add(mask); hintPending = 'idle'; }
  // wait for room in the queue so the hint never pushes out what Lyra just thought
  if (hintPending && thoughts.length < 3) { autoHint(hintPending); hintPending = null; }
}
function roomThought(id, first){
  if (id === 'landing') {
    if (story.gateOpen.K) thinkOnce('landingOpen', "Da gate iz open! Study iz RIGHT DERE.");
    else if (first) think("Da landing. Study iz past dat baby gate... which iz closed. HOOMANS.");
  } else if (id === 'hall' && first) think("Downstairs. Kitchen dat way, living room dis way.");
  else if (id === 'kitchen') {
    if (first) think("Sniff sniff. Da kitchen. Mah favourite room.");
  } else if (id === 'living') {
    if (story.hasZoomies) thinkOnce('livingZ', "Now, wif dese zoomies... dat switch iz MINE.");
    else if (first) think("Da Roomba. Mah ancient nemesis. And a light switch, waaay up high.");
  } else if (id === 'study' && first) think("Hooman iz on da couch. Da big window iz closed. Hmm. How do I make hooman open it...");
  else if (id === 'bathroom' && first) think("Da bathroom. Everyfing smells like soap. Ew.");
  else if (id === 'office') {
    if (!story.gateOpen.Y) thinkOnce('officeGate', "Hooman's office! ...behind a blue gate. Blue like dat plate in da bathroom.");
    else thinkOnce('officeIn', "Hooman's office. Wires, a cactus, a fan... and da THERMOSTAT, up on da wall.");
  }
}

/* ---------- Sprites ---------- */
const CAT_PAL = { o:'#f0a040', d:'#b8661e', w:'#fff1dc', k:'#20121e', p:'#ff8fa3' };
const CAT_TOP = [
  "...........o..o.",
  "...........oooo.",
  "d..........okok.",
  "d..........oopo.",
  ".d..dodododoooo.",
  "..dooooooooooow.",
  "..ooooooooooww..",
];
const CAT = {
  idle: CAT_TOP.concat(["..oo.o.....oo.o.", "..ww.w.....ww.w."]),
  run1: CAT_TOP.concat(["...oo......o.oo.", "...ww.....w..ww."]),
  run2: CAT_TOP.concat(["..o...o...o...o.", ".w.....w.w.....w"]),
  jump: CAT_TOP.concat([".o..........o...", "w............w.."]),
};
const FISH = ["..bbbb...b", ".bbbbbb.bb", "bkbbbbbbb.", ".bbbbbb.bb", "..bbbb...b"];
const FISH_PAL = { b:'#8fd3ff', k:'#102030' };
const VASE = [
  "..g..g..", ".g.gg.g.", "..gggg..", "..bbbb..", "...bb...", "..bbbb..",
  ".bbhbbb.", ".bhbbbb.", ".bbbbbb.", "..bbbb..", "..bbbb.." ];
const VASE_PAL = { g:'#5cc46a', b:'#4f7fd6', h:'#a9c6ff' };

function drawSprite(spr, pal, x, y, flip=false, s=1, override) {
  const w = spr[0].length;
  for (let r = 0; r < spr.length; r++) {
    const row = spr[r];
    for (let c = 0; c < w; c++) {
      let ch = row[flip ? w-1-c : c];
      if (ch === '.') continue;
      if (override && override[ch]) ch = override[ch];
      ctx.fillStyle = pal[ch] || ch;
      ctx.fillRect(Math.round(x) + c*s, Math.round(y) + r*s, s, s);
    }
  }
}

/* ---------- Audio ---------- */
let AC = null, muted = false;
function audioInit(){
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch(e){} }
  if (AC && AC.state === 'suspended') AC.resume();
}
function tone(f1, f2, dur, type='square', vol=0.05, delay=0){
  if (!AC || muted) return;
  const t = AC.currentTime + delay;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f1, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(AC.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function meow(){
  if (!AC || muted) return;
  const t = AC.currentTime;
  const o = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
  o.type = 'sawtooth';
  const base = 480 + Math.random()*120;
  o.frequency.setValueAtTime(base, t);
  o.frequency.linearRampToValueAtTime(base*1.6, t+0.12);
  o.frequency.linearRampToValueAtTime(base*0.9, t+0.45);
  f.type = 'bandpass'; f.Q.value = 3;
  f.frequency.setValueAtTime(900, t);
  f.frequency.linearRampToValueAtTime(1900, t+0.15);
  f.frequency.linearRampToValueAtTime(700, t+0.45);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.14, t+0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t+0.5);
  o.connect(f).connect(g).connect(AC.destination);
  o.start(t); o.stop(t+0.55);
}
const SFX = {
  jump:  () => tone(260, 520, .12, 'square', .035),
  grab:  () => tone(180, 240, .06, 'triangle', .07),
  climb: () => tone(200, 420, .18, 'triangle', .05),
  swipe: () => tone(700, 300, .05, 'triangle', .03),
  knock: () => tone(900, 300, .08, 'square', .04),
  clink: () => { tone(1400,1200,.1,'triangle',.06); tone(1900,1700,.12,'triangle',.04,.04); },
  fish:  () => { tone(660,660,.07,'square',.035); tone(990,990,.1,'square',.035,.07); },
  gate:  () => tone(120, 220, .2, 'triangle', .09),
  click: () => tone(1200, 800, .03, 'square', .05),
  plate: () => tone(300, 240, .05, 'square', .04),
  die:   () => tone(500, 70, .6, 'sawtooth', .06),
  door:  () => [523,659,784].forEach((f,i)=>tone(f,f,.12,'square',.04,i*.09)),
  chirp: () => { tone(2600,3400,.06,'sine',.04); tone(2900,3600,.06,'sine',.035,.09); },
  chatter: () => { for (let i = 0; i < 4; i++) tone(900,700,.04,'square',.025,i*.07); },
  flap:  () => { for (let i = 0; i < 5; i++) tone(200,120,.05,'triangle',.05,i*.06); },
  thunk: () => tone(140, 90, .1, 'square', .07),
  error: () => { tone(220,220,.08,'square',.04); tone(160,160,.12,'square',.04,.09); },
  dispense: () => { [880,1100,1320].forEach((f,i)=>tone(f,f,.07,'square',.035,i*.07)); for (let i = 0; i < 6; i++) tone(2000,1500,.03,'triangle',.03,.25+i*.04); },
  crunch: () => tone(500, 200, .06, 'square', .04),
  tink:  () => { tone(3000,2800,.05,'triangle',.04); tone(3400,3200,.05,'triangle',.03,.06); },
  splash: () => { for (let i = 0; i < 8; i++) tone(300 + Math.random()*900, 100, .12, 'triangle', .04, i*.03); },
  sigh:  () => tone(300, 180, .5, 'sine', .04),
  djump: () => tone(420, 900, .14, 'triangle', .05),
  win:   () => [523,659,784,1047,784,1047].forEach((f,i)=>tone(f,f,.16,'square',.05,i*.13)),
};

/* ---------- Input ---------- */
const held = { left:0, right:0, down:0, jump:0, paw:0, restart:0 };
const pressed = new Set();
function press(k){ if (!held[k]) pressed.add(k); held[k] = 1; audioInit(); }
function release(k){ held[k] = 0; }
const KEYMAP = {
  ArrowLeft:'left', a:'left', A:'left', ArrowRight:'right', d:'right', D:'right',
  ArrowDown:'down', s:'down', S:'down', ArrowUp:'jump', w:'jump', W:'jump', ' ':'jump', z:'jump', Z:'jump',
  x:'paw', X:'paw', j:'paw', J:'paw', r:'restart', R:'restart'
};
addEventListener('keydown', e => {
  if (e.key === 'm' || e.key === 'M') { toggleMute(); return; }
  if (e.key === 'h' || e.key === 'H') { showHint(); return; }
  const k = KEYMAP[e.key];
  if (!k) return;
  e.preventDefault();
  if (!e.repeat) press(k); else held[k] = 1;
});
addEventListener('keyup', e => { const k = KEYMAP[e.key]; if (k) release(k); });
addEventListener('blur', () => { for (const k in held) held[k] = 0; });

document.querySelectorAll('#pad button').forEach(b => {
  const k = b.dataset.k;
  const on = e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch(_){} press(k); b.classList.add('on'); };
  const off = () => { release(k); b.classList.remove('on'); };
  b.addEventListener('pointerdown', on);
  b.addEventListener('pointerup', off);
  b.addEventListener('pointercancel', off);
  b.addEventListener('lostpointercapture', off);
  b.addEventListener('contextmenu', e => e.preventDefault());
});
cvs.addEventListener('pointerdown', () => { audioInit(); if (state !== 'play') pressed.add('jump'); });
document.getElementById('btnHint').addEventListener('click', e => { e.currentTarget.blur(); showHint(); });
document.getElementById('btnRestart').addEventListener('click', e => { e.currentTarget.blur(); pressed.add('restart'); });
const muteBtn = document.getElementById('btnMute');
function toggleMute(){ muted = !muted; muteBtn.textContent = muted ? 'Sound off' : 'Sound on'; }
muteBtn.addEventListener('click', e => { audioInit(); toggleMute(); e.currentTarget.blur(); });

/* ---------- Collision helpers ---------- */
const isGate = c => GATES.hasOwnProperty(c);
const SOLID = new Set(['#','B','S','C','L','F','U','H','A']);
const isPlat = c => c === '=' || c === 't';
function tile(tx, ty){
  if (ty < 0 || ty >= grid.length) return '#';
  if (tx < 0) return grid[ty][0] === '.' ? '.' : '#';
  if (tx >= grid[0].length) return grid[ty][grid[0].length-1] === '.' ? '.' : '#';
  return grid[ty][tx];
}
function solidAt(tx, ty){
  const c = tile(tx, ty);
  return SOLID.has(c) || (isGate(c) && !story.gateOpen[c]);
}
function hitSolid(x, y, w, h){
  for (let ty = Math.floor(y/T); ty <= Math.floor((y+h-0.001)/T); ty++)
    for (let tx = Math.floor(x/T); tx <= Math.floor((x+w-0.001)/T); tx++)
      if (solidAt(tx, ty)) return true;
  return false;
}
// every [tx, ty] in the room whose tile is one of chars, row by row
function tilesOf(chars){
  const out = [];
  for (let ty = 0; ty < grid.length; ty++)
    for (let tx = 0; tx < grid[0].length; tx++)
      if (chars.includes(grid[ty][tx])) out.push([tx, ty]);
  return out;
}
function rectOv(x, y, w, h, o){ return x < o.x + o.w && x + w > o.x && y < o.y + o.h && y + h > o.y; }
function shelfLand(x, w, oldFeet, newFeet){
  const ty = Math.floor(newFeet / T), top = ty * T;
  if (oldFeet <= top + 0.001 && newFeet > top) {
    for (let tx = Math.floor(x/T); tx <= Math.floor((x+w-0.001)/T); tx++)
      if (isPlat(tile(tx, ty))) return top;
  }
  return null;
}
function onShelf(e){
  const feet = e.y + e.h, ty = Math.round(feet / T);
  if (Math.abs(feet - ty*T) > 0.01) return false;
  for (let tx = Math.floor(e.x/T); tx <= Math.floor((e.x+e.w-0.001)/T); tx++)
    if (isPlat(tile(tx, ty))) return true;
  return false;
}
function boxUnder(e){
  return objs.some(o => o.type === 'box' && o !== e && Math.abs(e.y + e.h - o.y) < 0.6 && e.x < o.x + o.w && e.x + e.w > o.x);
}
function grounded(e){
  if (hitSolid(e.x, e.y + 0.5, e.w, e.h)) return true;
  if (onShelf(e) && !(e === player && player.dropT > 0)) return true;
  if (e === player) return boxUnder(e);
  return false;
}

function moveBodyY(e, dy, opts = {}){
  const s = Math.sign(dy); let rem = Math.abs(dy);
  while (rem > 0) {
    const st = Math.min(1, rem) * s, ny = e.y + st;
    if (hitSolid(e.x, ny, e.w, e.h)) {
      if (s > 0) { e.y = Math.floor((ny + e.h) / T) * T - e.h; e.ground = true; }
      else e.y = (Math.floor(ny / T) + 1) * T;
      e.vy = 0; return;
    }
    if (s > 0 && !opts.drop) {
      const sy = shelfLand(e.x, e.w, e.y + e.h, ny + e.h);
      if (sy !== null) { e.y = sy - e.h; e.vy = 0; e.ground = true; return; }
    }
    if (opts.boxes) {
      for (const o of objs) {
        if (o.type === 'box' && rectOv(e.x, ny, e.w, e.h, o)) {
          if (s > 0) { e.y = o.y - e.h; e.ground = true; } else e.y = o.y + o.h;
          e.vy = 0; return;
        }
      }
    }
    e.y = ny; rem -= Math.abs(st);
  }
}

function movePlayerX(dx){
  const p = player, s = Math.sign(dx); let rem = Math.abs(dx);
  p.pushing = false;
  while (rem > 0) {
    const st = Math.min(1, rem) * s, nx = p.x + st;
    if (hitSolid(nx, p.y, p.w, p.h)) {
      p.x = s > 0 ? Math.floor((nx + p.w) / T) * T - p.w : (Math.floor(nx / T) + 1) * T;
      p.vx = 0; break;
    }
    const b = objs.find(o => o.type === 'box' && rectOv(nx, p.y, p.w, p.h, o));
    if (b) {
      const canPush = p.ground && b.ground && !hitSolid(b.x + st, b.y, b.w, b.h)
        && !roombas.some(r => rectOv(b.x + st, b.y, b.w, b.h, r));
      if (canPush) { b.x += st; p.pushing = true; b.pushDir = s; b.pushT = 4; }
      else { p.x = s > 0 ? b.x - p.w : b.x + b.w; p.vx = 0; break; }
    }
    p.x = nx; rem -= Math.abs(st);
  }
}

function moveObjX(o, dx){
  const s = Math.sign(dx); let rem = Math.abs(dx);
  while (rem > 0) {
    const st = Math.min(1, rem) * s, nx = o.x + st;
    if (hitSolid(nx, o.y, o.w, o.h)) { o.vx *= -0.3; return; }
    o.x = nx; rem -= Math.abs(st);
  }
}

/* ---------- Particles ---------- */
function puff(x, y, n, col, spread = 1){
  for (let i = 0; i < n; i++)
    particles.push({ x, y, vx:(Math.random()-.5)*2*spread, vy:-Math.random()*1.5*spread, life:20+Math.random()*20, col });
}

/* ---------- Game logic ---------- */
function tryGrab(){
  const p = player, f = p.facing;
  if (!hitSolid(p.x + f, p.y, p.w, p.h)) return;
  const tx = Math.floor((f > 0 ? p.x + p.w + 0.5 : p.x - 0.5) / T);
  const rows = new Set([Math.floor((p.y - 6) / T), Math.floor((p.y + 7) / T)]);
  for (const ty of rows) {
    const ly = ty * T;
    // bookcases are cat ladders: every shelf is something to hang on
    const shelf = tile(tx, ty) === 'C' && tile(tx, ty - 1) === 'C';
    if (!shelf && (!solidAt(tx, ty) || solidAt(tx, ty - 1))) continue;
    if (p.y < ly - 6 || p.y > ly + 7) continue;
    if (hitSolid(p.x, ly - 3, p.w, p.h)) continue;
    if (!shelf) {
      const cx = f > 0 ? tx*T + 1 : tx*T + T - p.w - 1, cy = ly - p.h;
      if (hitSolid(cx, cy, p.w, p.h)) continue;
      p.cx1 = cx; p.cy1 = cy;
    }
    p.state = 'hang'; p.mid = shelf; p.htx = tx; p.hly = ly;
    p.y = ly - 3; p.vx = p.vy = 0; p.dbl = false;
    if (shelf) thinkOnce('cling', "Bookcases iz basically cat ladders. (Keep pressing JUMP to climb.)", 220);
    SFX.grab(); return;
  }
}

function pawRect(){
  const p = player;
  return p.facing > 0 ? { x:p.x + p.w - 4, y:p.y - 4, w:12, h:p.h + 6 } : { x:p.x - 8, y:p.y - 4, w:12, h:p.h + 6 };
}

const FEEDER_HITS = 3, FEEDER_COOLDOWN = 60 * 10, NET_HITS = 5;

function swatVase(o){
  o.vx = player.facing * 2.6; o.vy = -1.3; o.ground = false;
  SFX.knock();
  thinkOnce('vase', "Oopsie. Not sorry.", 150);
}
function swatLever(lv){
  story.leverOn = !story.leverOn; SFX.click();
  puff(lv.tx*T+8, lv.ty*T+6, 5, '#ffd35a', .6);
  thinkNow(story.leverOn ? "Click! Sumthin went clunk upstairs. Da yellow gate on da landing?" : "Click. Sumthin clunked upstairs again.");
}
function swatFeeder(fd){
  fd.shake = 12;
  if (fd.cool > 0) { SFX.error(); thinkOnce('feederEmpty', "It iz sulking. Maybe later.", 150); return; }
  fd.hits++; SFX.thunk();
  if (fd.hits >= FEEDER_HITS) {
    fd.hits = 0; fd.cool = FEEDER_COOLDOWN; SFX.dispense();
    for (let i = 0; i < 3; i++)
      kibbles.push({ x:fd.tx*T + 7, y:fd.ty*T + 8, w:3, h:3, vx:0.4 + Math.random() * 1.8, vy:-2 - Math.random() * 1.5, ground:false });
    thinkNow("KIBBLE! Every piece iz worth a life. Dat iz science.");
  } else if (fd.hits === 1) thinkOnce('feederHit', "It rattled. Keep bapping.", 150);
}
function swatThermostat([tx, ty]){
  story.heatingOn = !story.heatingOn; SFX.click();
  puff(tx*T+8, ty*T+8, 6, '#ffb040', .6);
  thinkNow(story.heatingOn ? "Heating: ON. Hooman hates it when I do dat. Heh." : "Heating: off again. Hmm, maybe not.");
}
function swatValve(){
  story.valveOpen = !story.valveOpen; SFX.click();
  if (!story.valveOpen) thinkNow("Valve closed. Radiator going cold.");
  else if (story.heatingOn) thinkNow("Tssssss. Da radiator iz heating up. Hooman iz gonna get TOASTY.");
  else thinkNow("Valve iz open... but da radiator iz still cold. Da heating must be off. Hooman keeps da thermostat in da office.");
}
function swatFan(fan){
  fan.on = !fan.on; SFX.click();
  if (!fan.on) thinkOnce('fanOff', "Bap. Fan iz off. Who's blowing who away now?", 180);
}
function swatWindow(){
  if (!story.windowOpen) { SFX.tink(); thinkOnce('glass', "Glass. Can't bap through glass. Hooman has to open it.", 200); return; }
  if (story.netDown) return;
  story.netHits++; anim.netShake = 12; SFX.thunk();
  if (story.netHits >= NET_HITS) { story.netDown = true; anim.netFall = 1; SFX.dispense(); thinkNow("DA NET IZ DOWN! Freedom iz RIGHT DERE!"); }
  else if (story.netHits === 1) thinkNow("Bap.", 90);
  else if (story.netHits === 3) thinkNow("It's loosening! Bap bap bap!", 120);
}
function swatHooman(){
  SFX.thunk(); thinkOnce('bapHooman', "Bapped da hooman. Hooman said 'ow'. No regrets.", 200);
}

// in swat order: a later thinkNow() wins when one paw hits several things
const SWAT_TARGETS = [
  { find: () => objs.filter(o => o.type === 'vase'), box: o => o, swat: swatVase },
  { find: () => levers, box: lv => ({ x:lv.tx*T+4, y:lv.ty*T+2, w:8, h:12 }), swat: swatLever },
  { find: () => feeders, box: fd => ({ x:fd.tx*T+2, y:fd.ty*T, w:12, h:16 }), swat: swatFeeder },
  { find: () => tilesOf('Z'), box: ([tx, ty]) => ({ x:tx*T+3, y:ty*T+2, w:10, h:12 }), swat: swatThermostat },
  { find: () => tilesOf('R'), box: ([tx, ty]) => ({ x:tx*T+22, y:ty*T+14, w:12, h:14 }), swat: swatValve },
  { find: () => fans, box: fan => ({ x:fan.tx*T+1, y:fan.ty*T, w:14, h:16 }), swat: swatFan },
  { find: () => tilesOf('W'), box: ([tx, ty]) => ({ x:tx*T-6, y:ty*T-10, w:28, h:26 }), swat: swatWindow },
  { find: () => cur.human ? [cur.human] : [], box: hm => ({ x:hm.x - 8, y:130, w:16, h:46 }), swat: swatHooman },
];

function doPaw(){
  const r = pawRect(); let hit = false;
  for (const { find, box, swat } of SWAT_TARGETS)
    for (const t of find())
      if (rectOv(r.x, r.y, r.w, r.h, box(t))) { swat(t); hit = true; }
  if (!hit) SFX.swipe();
}

function gateBlocked(g){
  const bodies = [player, ...objs, ...roombas];
  return tilesOf(g).some(([tx, ty]) => bodies.some(b => rectOv(tx*T, ty*T, T, T, b)));
}
function setGate(g, open, silent){
  if (open === story.gateOpen[g]) return;
  if (!open && gateBlocked(g)) return;
  story.gateOpen[g] = open;
  if (!silent && grid.some(row => row.includes(g))) SFX.gate();
}
function restsOn(b, pl){
  return Math.abs(b.y + b.h - (pl.ty + 1) * T) < 1 && b.x < pl.tx*T + 15 && b.x + b.w > pl.tx*T + 1;
}
function updatePlates(silent){
  const want = {};
  for (const pl of plates) {
    const was = pl.down, byPlayer = restsOn(player, pl);
    pl.held = objs.some(b => restsOn(b, pl));
    pl.down = byPlayer || pl.held;
    if (pl.down && !was && !silent) {
      SFX.plate();
      const thought = GATES[pl.g].plate;
      if (byPlayer) thinkOnce('plate' + pl.g, thought.player);
      else thinkOnce('plateObj' + pl.g, thought.heavy);
    }
    want[pl.g] = want[pl.g] || pl.down;
  }
  for (const g in want) setGate(g, want[g], silent);
  setGate('K', story.leverOn, silent);
}

const DEATH = {
  roomba: { msg:"Roomba'd!", thought:"Note to self: Roomba bad.",          sfx:SFX.die,    col:'#f0a040' },
  water:  { msg:"SPLOOSH!",  thought:"WET. I iz WET. Worst. Day. Ever.",   sfx:SFX.splash, col:'#8fd3ff' },
  cactus: { msg:"OUCH!",     thought:"Cactus. Pointy. Lesson learned.",    sfx:SFX.die,    col:'#f0a040' },
  zap:    { msg:"ZAP!",      thought:"ZAPPED. Mah fur iz all fluffy now.", sfx:SFX.die,    col:'#fff27a' },
  hob:    { msg:"HOT!",      thought:"Hot hot HOT! Da hob iz not a bed.",  sfx:SFX.die,    col:'#f0a040' },
};
function die(cause){
  if (state !== 'play') return;
  state = 'dead'; deadT = 80; deaths++;
  const d = DEATH[cause] || DEATH.roomba;
  deathMsg = d.msg;
  d.sfx();
  puff(player.x + 6, player.y + 5, 18, d.col, 1.4);
  thinkNow(!seen.has('die' + cause) ? d.thought : ["Ow. Undignified.", "Dat was anuvver life.", "Nine lives iz not dat many."][deaths % 3]);
  seen.add('die' + cause);
}

const sparkOn = () => frame % 160 < 60, sparkWarn = () => frame % 160 >= 135;
const hobOn = () => (frame + 50) % 220 < 100, hobWarn = () => (frame + 50) % 220 >= 185;
function hazardAt(p){
  const x0 = p.x + 2, y0 = p.y + 2, w = p.w - 4, h = p.h - 2;
  for (let ty = Math.floor(y0 / T); ty <= Math.floor((y0 + h) / T); ty++)
    for (let tx = Math.floor(x0 / T); tx <= Math.floor((x0 + w) / T); tx++) {
      const c = tile(tx, ty), x = tx*T, y = ty*T;
      let rr = null, cause = null;
      if (c === '~') { rr = { x, y:y+6, w:T, h:10 }; cause = 'water'; }
      else if (c === '*') { rr = { x:x+4, y:y+3, w:8, h:13 }; cause = 'cactus'; }
      else if (c === 'e' && sparkOn()) { rr = { x, y:y+10, w:T, h:6 }; cause = 'zap'; }
      else if (c === 'h' && hobOn()) { rr = { x:x+2, y:y+5, w:12, h:11 }; cause = 'hob'; }
      if (rr && rectOv(x0, y0, w, h, rr)) return cause;
    }
  return null;
}

function updateHeat(){
  if (story.valveOpen && story.heatingOn) story.heat = Math.min(900, story.heat + 1); else story.heat = Math.max(0, story.heat - 1);
}
function tickStudyAnim(){
  if (anim.netShake > 0) anim.netShake--;
  if (anim.netFall > 0 && anim.netFall < 60) anim.netFall++;
  if (story.windowOpen && anim.win < 1) anim.win = Math.min(1, anim.win + 0.04);
}
function updateHooman(){
  const h = cur.human;
  if (!h) return;
  h.t++;
  if (h.state === 'sit' && story.heat > 200 && !story.windowOpen) { h.state = 'hot'; thinkOnce('hot', "Hooman iz getting sweaty. Heh heh heh."); }
  else if (h.state === 'hot') {
    if (story.heat < 100) h.state = 'sit';
    else if (story.heat > 480) { h.state = 'walk'; SFX.sigh(); thinkNow("Hooman iz getting up... GO HOOMAN GO."); }
  } else if (h.state === 'walk') {
    h.x += 0.45;
    if (h.x >= h.tx) { h.x = h.tx; h.state = 'open'; h.t = 0; }
  } else if (h.state === 'open') {
    if (h.t === 35) { story.windowOpen = true; SFX.gate(); thinkNow("HOOMAN OPENED DA WINDOW! ...but dere iz a mosquito net. Must... bap... net."); }
    if (h.t > 75) h.state = 'back';
  } else if (h.state === 'back') {
    h.x -= 0.45;
    if (h.x <= h.sx) { h.x = h.sx; h.state = 'relax'; }
  }
}

function doorAt(p){
  const c = tile(Math.floor((p.x + p.w/2) / T), Math.floor((p.y + p.h/2) / T));
  return (c >= '1' && c <= '9') ? c : null;
}
function goDoor(d){
  for (const id of ROOM_IDS) {
    if (id === cur.id) continue;
    const dd = world[id].doors.find(o => o.d === d);
    if (dd) { SFX.door(); player.vx = 0; player.vy = 0; enterRoom(id, dd.tx*T + 2, dd.ty*T + 6, player.facing); return; }
  }
}

function updateBird(){
  if (story.birdState === 'perched') {
    story.birdT++;
    if (cur.id === 'bedroom' && story.birdT % 150 === 30) SFX.chirp();
    if (cur.id === 'bedroom' && story.birdT % 150 === 75) SFX.chatter();
    if (held.left || held.right || pressed.has('jump')) { story.birdState = 'flying'; story.birdT = 0; SFX.flap(); }
  } else if (story.birdState === 'flying') {
    if (++story.birdT > 70) {
      story.birdState = 'gone';
      thinkNow("NOOO. Birb flew away. RUDE.", 170);
      think("Da study haz da big window. Hooman sits in dere. If I get hooman to open it... birb iz MINE. Study iz to da right, past da landing.", 360);
      think("(JUMP at tall furniture to grab the edge, then JUMP again to climb.)", 330);
    }
  }
}

function updatePlayerState(dir){
  const p = player;
  if (p.state === 'climb') updateClimb();
  else if (p.state === 'hang') updateHang(dir);
  else if (p.state === 'shimmy') updateShimmy();
  else return updateOnFoot(dir);
  return false;
}

function updateClimb(){
  const p = player;
  p.ct++;
  if (p.ct >= 16) { p.x = p.cx1; p.y = p.cy1; p.state = 'normal'; p.ground = true; p.vx = p.vy = 0; }
}
function updateHang(dir){
  const p = player;
  if (pressed.has('down') || dir === -p.facing) { p.state = 'normal'; p.grabCD = 14; p.vy = 0.5; }
  else if (p.jumpBuf > 0 && p.mid) {
    // shimmy up one shelf, if there's room
    if (!hitSolid(p.x, p.y - T, p.w, p.h)) { p.jumpBuf = 0; p.state = 'shimmy'; p.ct = 0; p.cy0 = p.y; SFX.grab(); }
  }
  else if (p.jumpBuf > 0) { p.jumpBuf = 0; p.state = 'climb'; p.ct = 0; p.cx0 = p.x; p.cy0 = p.y; SFX.climb(); }
}
function updateShimmy(){
  const p = player;
  p.ct++;
  p.y = p.cy0 - T * Math.min(1, p.ct / 10);
  if (p.ct < 10) return;
  p.hly -= T; p.y = p.hly - 3; p.state = 'hang';
  const aty = p.hly / T;
  p.mid = tile(p.htx, aty - 1) === 'C';
  if (!p.mid) {
    const cx = p.facing > 0 ? p.htx*T + 1 : p.htx*T + T - p.w - 1, cy = p.hly - p.h;
    if (solidAt(p.htx, aty - 1) || hitSolid(cx, cy, p.w, p.h)) { p.state = 'normal'; p.grabCD = 14; }
    else { p.cx1 = cx; p.cy1 = cy; }
  }
}

// Returns true when Lyra left the room, so the rest of the frame must not run.
function updateOnFoot(dir){
  const p = player;
  if (useDoorway()) return true;
  runAndJump(dir);
  dropOrMeow();
  applyGravityAndCollide();
  if (!p.ground && p.vy > -1.6 && p.grabCD === 0) tryGrab();
  if (pressed.has('paw') && p.state === 'normal') { p.pawT = 12; doPaw(); }
  blowByFans();
  if (p.pushing) thinkOnce('push', "Boxes. Best fing hoomans ever made.", 150);
  return crossRoomEdge();
}

function useDoorway(){
  const p = player;
  const door = p.ground ? doorAt(p) : null;
  if (!door) return false;
  thinkOnce('door', "A doorway. (Stand in it and press JUMP to go through.)", 240);
  if (p.jumpBuf === 0) return false;
  p.jumpBuf = 0; goDoor(door);
  return true;
}
function runAndJump(dir){
  const p = player;
  if (dir) p.facing = dir;
  const target = dir * RUN * (p.pushing ? 0.6 : 1);
  p.vx += (target - p.vx) * (p.ground ? 0.35 : 0.2);
  if (Math.abs(p.vx) < 0.05) p.vx = 0;
  if (p.ground) { p.coyote = 6; p.dbl = false; } else if (p.coyote > 0) p.coyote--;
  if (p.jumpBuf === 0) return;
  if (p.coyote > 0) {
    p.vy = JUMPV; p.jumpBuf = 0; p.coyote = 0; p.ground = false; SFX.jump();
    if (cur.id === 'living' && !story.hasZoomies && p.x > 12*T) thinkOnce('tooHigh', "Too high. I need sum serious zoomies for dat.");
  } else if (story.hasZoomies && !p.dbl) {
    p.vy = JUMPV; p.jumpBuf = 0; p.dbl = true; SFX.djump();
    puff(p.x + 6, p.y + p.h, 8, '#9dffb0', .8);
  }
}
function dropOrMeow(){
  const p = player;
  if (pressed.has('down') && p.ground) {
    if (onShelf(p)) { p.dropT = 10; p.ground = false; }
    else { p.meowT = 45; meow(); }
  }
  if (p.dropT > 0) p.dropT--;
}
function applyGravityAndCollide(){
  const p = player;
  p.vy = Math.min(MAXF, p.vy + GRAV);
  movePlayerX(p.vx);
  const wasGround = p.ground, fallV = p.vy;
  p.ground = false;
  moveBodyY(p, p.vy, { boxes:true, drop:p.dropT > 0 });
  if (!p.ground) p.ground = grounded(p);
  if (p.ground && !wasGround && fallV > 3) puff(p.x + 6, p.y + p.h, 6, '#d8c8b0', .7);
}
function blowByFans(){
  const p = player;
  for (const fan of fans) {
    if (!fan.on) continue;
    const top = (fan.ty + 1) * T;
    if (p.ground && Math.abs(p.y + p.h - top) < 1 && p.x + p.w/2 < fan.tx*T + 6 && p.x > fan.tx*T - 7*T) {
      movePlayerX(fan.dir * 0.75);
      if (frame % 4 === 0) particles.push({ x:fan.tx*T + 2, y:top - 4 - Math.random()*8, vx:fan.dir * 3, vy:0, life:25, col:'rgba(220,235,255,.7)' });
      thinkOnce('fan', "Da fan iz blowing me AWAY! Must... reach... fan... and bap it.");
    }
  }
}
// walking off the edge of the screen into the next room
function crossRoomEdge(){
  const p = player;
  const cx = p.x + p.w / 2;
  if (cx >= 0 && cx <= W) return false;
  const n = roomAt(cur.def.gx + (cx < 0 ? -1 : 1), cur.def.gy);
  if (n) { enterRoom(n, cx < 0 ? W - p.w - 1 : 1, p.y, cx < 0 ? -1 : 1); return true; }
  p.x = Math.max(0, Math.min(W - p.w, p.x));
  return false;
}

function updateObjectPhysics(){
  for (const o of objs) {
    o.vy = Math.min(MAXF, o.vy + GRAV);
    if (o.type === 'vase' || o.vx) {
      moveObjX(o, o.vx);
      if (o.ground) o.vx *= (o.type === 'box' ? 0.5 : 0.8);
      if (Math.abs(o.vx) < 0.05) o.vx = 0;
    }
    const wasG = o.ground, v = o.vy;
    o.ground = false;
    moveBodyY(o, o.vy);
    if (!o.ground) o.ground = grounded(o);
    if (o.type === 'box') {
      if (wasG && !o.ground && o.pushT > 0) o.vx = o.pushDir * 1.2;
      if (o.pushT > 0) o.pushT--;
    }
    if (o.ground && !wasG && v > 2) {
      if (o.type === 'vase') SFX.clink(); else SFX.plate();
      puff(o.x + o.w/2, o.y + o.h, 5, '#d8c8b0', .7);
    }
  }
}

function updateRoombaAI(){
  const p = player;
  for (const r of roombas) {
    const nx = r.x + r.vx;
    const front = r.vx > 0 ? nx + r.w : nx;
    const ahead = solidAt(Math.floor(front / T), Math.floor((r.y + r.h + 1) / T));
    if (hitSolid(nx, r.y, r.w, r.h) || !ahead || objs.some(o => rectOv(nx, r.y, r.w, r.h, o))) r.vx *= -1;
    else r.x = nx;
    if (p.state !== 'climb' && rectOv(p.x + 2, p.y + 2, p.w - 4, p.h - 2, r)) die('roomba');
  }
}

function updatePlay(){
  const p = player;
  if (pressed.has('restart')) { resetRoom(); return; }
  if (p.grabCD > 0) p.grabCD--;
  if (p.pawT > 0) p.pawT--;
  if (p.meowT > 0) p.meowT--;
  if (pressed.has('jump')) p.jumpBuf = 7; else if (p.jumpBuf > 0) p.jumpBuf--;
  const dir = (held.right ? 1 : 0) - (held.left ? 1 : 0);

  if (updatePlayerState(dir)) return;

  updateObjectPhysics();

  updateRoombaAI();

  updatePlates(false);
  updateHeat();
  tickStudyAnim();
  updateHooman();
  if (p.state === 'normal' || p.state === 'hang') { const hz = hazardAt(p); if (hz) { die(hz); return; } }
  placeThoughts();

  if (collectPickups()) return;
  updateFeedersAndKibble();
  checkEscape();
}

// Tutorial thoughts Lyra has the first time she stands somewhere.
const PLACE_THOUGHTS = [
  { room:'hall', key:'hallStuck', when: p => p.ground && p.y > 150 && p.x < 9*T && p.x > 6*T && !story.gateOpen.K,
    text:"Stairs too tall from dis side. But dat box looks pushable." },
  { room:'landing', key:'gateK', when: p => p.x > 15*T && !story.gateOpen.K,
    text:"Won't budge. It haz a little yellow light. Like... a light switch?" },
  { room:'kitchen', key:'feeder', when: p => feeders.length && p.x < 8*T && p.x > 5*T,
    text:"Da Feed-O-Matic. Only gives breakfast at 7am. Unless I persuade it. (SWAT it.)" },
  { room:'kitchen', key:'hobSeen', when: p => p.y < 150 && p.x > 12*T,
    text:"Dat hob keeps turning on. Time it right. (Walk across when the flames are off.)" },
  { room:'office', key:'wires', when: p => p.y > 150 && p.x > 8*T && p.x < 11*T,
    text:"Sparky wires. Only cross when dey stop sparking.", dur:180 },
];
function placeThoughts(){
  for (const pt of PLACE_THOUGHTS)
    if (pt.room === cur.id && pt.when(player)) thinkOnce(pt.key, pt.text, pt.dur);
}

// Returns true on the catnip frame, which ends the frame there.
function collectPickups(){
  const p = player;
  for (const f of fishes) {
    if (!f.got && rectOv(p.x, p.y, p.w, p.h, f)) {
      f.got = true; fishGot++; SFX.fish(); puff(f.x + 5, f.y + 2, 8, '#8fd3ff', .8);
    }
  }
  for (const it of cur.items) {
    if (!it.got && rectOv(p.x, p.y, p.w, p.h, it)) {
      it.got = true; story.hasZoomies = true; SFX.win(); meow();
      puff(it.x + 3, it.y + 3, 20, '#9dffb0', 1.2);
      thinkNow("CATNIP!! I feel... ZOOOOMY. (Press JUMP again in mid-air to double jump.)", 420);
      return true;
    }
  }
  return false;
}

function updateFeedersAndKibble(){
  const p = player;
  for (const fd of feeders) { if (fd.cool > 0) fd.cool--; if (fd.shake > 0) fd.shake--; }
  for (const k of kibbles) {
    k.vy = Math.min(MAXF, k.vy + GRAV);
    moveObjX(k, k.vx); if (k.ground) k.vx *= 0.8;
    k.ground = false; moveBodyY(k, k.vy); if (!k.ground) k.ground = grounded(k);
  }
  for (let i = kibbles.length - 1; i >= 0; i--) {
    const k = kibbles[i];
    if (k.vy >= 0 && rectOv(p.x, p.y, p.w, p.h, k)) {
      kibbles.splice(i, 1); SFX.crunch(); puff(k.x, k.y, 4, '#c08a4a', .6);
      if (deaths > 0) { deaths--; } else thinkOnce('full', "Already haz nine lives. Eating it anyway.", 160);
    }
  }
}

// Standing in the open study window with the net down wins the game.
function checkEscape(){
  const p = player;
  if (state !== 'play' || p.state !== 'normal' || !p.ground) return;
  const c = tile(Math.floor((p.x + p.w/2) / T), Math.floor((p.y + p.h/2) / T));
  if (c === 'W' && story.windowOpen && story.netDown) { state = 'exit'; exitT = 45; meow(); }
}

function update(){
  frame++;
  for (const g in GATES) anim.gates[g] += ((story.gateOpen[g] ? 1 : 0) - anim.gates[g]) * 0.2;
  if (fadeT > 0) fadeT--;
  if (thoughts.length && state !== 'title' && state !== 'win') {
    const th = thoughts[0];
    if (++th.t > th.dur) thoughts.shift();
  }

  if (state === 'title') {
    if (pressed.has('jump') || pressed.has('paw')) newGame();
  } else if (state === 'play') {
    updateBird();
    updatePlay();
    if (state === 'play') updateHints();
  } else if (state === 'dead') {
    if (--deadT <= 0) {
      respawnAtEntry();
      fadeT = 16; state = 'play';
    }
  } else if (state === 'exit') {
    if (--exitT <= 0) { state = 'win'; winT = 0; winCatY = roofYAt(158, 0) - 9; SFX.win(); }
  } else if (state === 'win') {
    winT++;
    if (winT > 60 && (pressed.has('jump') || pressed.has('paw'))) state = 'title';
  }

  for (const pt of particles) { pt.x += pt.vx; pt.y += pt.vy; pt.vy += 0.08; pt.life--; }
  particles = particles.filter(pt => pt.life > 0);
  pressed.clear();
}
/* ---------- Rendering ---------- */
function text(str, x, y, col = '#f1e7da', align = 'left', size = 8, font = 'px', shadow = true){
  textQ.push({ str, x, y, col, align, size, font, shadow });
}
function flushText(){
  for (const t of textQ) {
    const fam = t.font === 'vt' ? 'VT323, monospace' : '"Press Start 2P", monospace';
    dctx.font = `${Math.round(t.size * S)}px ${fam}`;
    dctx.textAlign = t.align; dctx.textBaseline = 'alphabetic';
    if (t.shadow) { dctx.fillStyle = 'rgba(0,0,0,.6)'; dctx.fillText(t.str, (t.x + 1) * S, (t.y + 1) * S); }
    dctx.fillStyle = t.col; dctx.fillText(t.str, t.x * S, t.y * S);
  }
  textQ.length = 0;
}
function wrap(str, max){
  const words = str.split(' '), lines = []; let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > max) { lines.push(line.trim()); line = w; }
    else line += ' ' + w;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

function drawSolid(tx, ty){
  const pal = cur.def.pal, x = tx*T, y = ty*T;
  const wall = (a, b) => tile(a, b) === '#';
  ctx.fillStyle = pal.base; ctx.fillRect(x, y, T, T);
  if (!wall(tx, ty-1)) { ctx.fillStyle = pal.hi; ctx.fillRect(x, y, T, 2); }
  if (!wall(tx, ty+1)) { ctx.fillStyle = pal.lo; ctx.fillRect(x, y+T-2, T, 2); }
  if (!wall(tx-1, ty)) { ctx.fillStyle = pal.hi2; ctx.fillRect(x, y, 1, T); }
  if (!wall(tx+1, ty)) { ctx.fillStyle = pal.lo; ctx.fillRect(x+T-1, y, 1, T); }
  const h = (tx*73 + ty*37) % 11;
  ctx.fillStyle = pal.lo;
  ctx.fillRect(x + 2 + h % 6, y + 5 + (h % 3) * 3, 5, 1);
  ctx.fillRect(x + 9 - (h % 4), y + 12 - (h % 2) * 2, 4, 1);
}
const BOOKS = ['#c0504d','#e0b040','#4f7fd6','#5cc46a','#d9d0c0','#8e5bb8','#e07b39'];
function drawFurniture(c, tx, ty){
  const x = tx*T, y = ty*T, same = (a, b) => tile(a, b) === c;
  const top = !same(tx, ty-1), lft = !same(tx-1, ty), rgt = !same(tx+1, ty);
  const f = (col, a, b, w, h) => { ctx.fillStyle = col; ctx.fillRect(x+a, y+b, w, h); };
  if (c === 'B') {           // bed
    f('#5c3d28', 0, 11, T, 5);
    f('#efe6f4', 0, 0, T, 11);
    f('#5a6fd0', lft ? 8 : 0, 3, lft ? 8 : T, 8);
    f('#8093e6', lft ? 10 : 3, 5, 2, 2); f('#8093e6', lft ? 13 : 10, 8, 2, 1);
    if (lft) { f('#ffffff', 1, -1, 7, 5); f('#5c3d28', 0, -10, 3, 21); f('#7a5238', 0, -10, 3, 2); }
    if (rgt) f('#5c3d28', 13, -2, 3, 13);
  } else if (c === 'S') {    // sofa
    f('#2f6f6b', 0, 0, T, 14);
    f('#4aa39c', 1, 1, T-2, 5); f('#6cc4bc', 1, 1, T-2, 1);
    f('#1f4d4a', 0, 12, T, 2);
    if (lft) { f('#2f6f6b', 0, -5, 4, 8); f('#4aa39c', 1, -4, 2, 2); f('#3a2616', 1, 14, 2, 2); }
    if (rgt) { f('#2f6f6b', 12, -5, 4, 8); f('#4aa39c', 13, -4, 2, 2); f('#3a2616', 13, 14, 2, 2); }
  } else if (c === 'C') {    // bookcase / wall cabinet
    f('#5a3a26', 0, 0, T, T);
    const ix = lft ? 2 : 0, iw = T - ix - (rgt ? 2 : 0);
    f('#24160d', ix, top ? 2 : 0, iw, T - (top ? 2 : 0));
    f('#7a5236', 0, 7, T, 1); f('#7a5236', 0, 15, T, 1);
    for (const row of [0, 8]) {
      let bx = x + ix, i = 0; const end = x + ix + iw;
      while (true) {
        const bw = 1 + ((tx*7 + ty*3 + i*5 + row) % 2), bh = 4 + ((tx*3 + ty*5 + i*7 + row) % 3);
        if (bx + bw > end) break;
        ctx.fillStyle = BOOKS[(tx*5 + ty*3 + i + row) % BOOKS.length];
        ctx.fillRect(bx, y + row + 7 - bh, bw, bh);
        bx += bw + ((i*3 + tx) % 4 === 0 ? 2 : 0); i++;
      }
    }
    if (top) f('#8a6246', 0, 0, T, 2);
  } else if (c === 'L') {    // dresser / TV stand
    f('#8a5a34', 0, 0, T, T);
    if (top) f('#b07a4a', 0, 0, T, 2);
    f('#6a4226', 0, 8, T, 1); f('#6a4226', 0, 15, T, 1);
    if (lft) f('#6a4226', 0, 0, 1, T); if (rgt) f('#6a4226', T-1, 0, 1, T);
    f('#ffd35a', 7, 4, 2, 1); f('#ffd35a', 7, 11, 2, 1);
  } else if (c === 'F') {    // fridge
    f('#dfe7ea', 0, 0, T, T);
    if (top) f('#f4f8fa', 0, 0, T, 2);
    if (lft) { f('#b9c4c9', 0, 0, 1, T); f('#9aa6ab', 3, 4, 1, 7); }
    if (rgt) f('#b9c4c9', T-1, 0, 1, T);
    if (top) f('#9aa6ab', 0, 12, T, 1);
    if (top && rgt) { f('#ff6b6b', 8, 5, 2, 2); f('#6bd0ff', 11, 8, 2, 2); }
  } else if (c === 'U') {    // kitchen counter
    f('#9b7a58', 0, 0, T, T);
    if (top) { f('#c9c3b8', 0, 0, T, 3); f('#8f897f', 0, 3, T, 1); }
    f('#6f5238', 8, top ? 5 : 0, 1, T); f('#6f5238', 0, 15, T, 1);
    f('#e8dcc0', 6, top ? 8 : 5, 1, 2); f('#e8dcc0', 10, top ? 8 : 5, 1, 2);
  } else if (c === 'A') {    // bath rim
    f('#eef2f4', 0, 0, T, T);
    f('#ffffff', 0, 0, T, 2);
    f('#c9d3d8', 0, T-3, T, 3);
    if (tile(tx+1, ty) === '~' || tile(tx+1, ty+1) === '~') f('#d7e0e4', T-3, 2, 3, T-2);
    if (tile(tx-1, ty) === '~' || tile(tx-1, ty+1) === '~') f('#d7e0e4', 0, 2, 3, T-2);
  } else if (c === 'H') {    // stool
    f('#9b6b43', 1, 0, 14, 3); f('#c99a68', 1, 0, 14, 1);
    f('#6a4428', 2, 3, 2, 13); f('#6a4428', 12, 3, 2, 13); f('#6a4428', 3, 10, 10, 1);
  }
}
function drawTable(tx, ty){
  const x = tx*T, y = ty*T;
  let ly = ty + 1; while (ly < grid.length && !solidAt(tx, ly)) ly++;
  const legH = ly*T - (y + 3);
  ctx.fillStyle = '#6a4226';
  if (tile(tx-1, ty) !== 't') ctx.fillRect(x+1, y+3, 2, legH);
  if (tile(tx+1, ty) !== 't') ctx.fillRect(x+13, y+3, 2, legH);
  ctx.fillStyle = '#8a5a34'; ctx.fillRect(x, y, T, 3);
  ctx.fillStyle = '#b07a4a'; ctx.fillRect(x, y, T, 1);
}
function drawShelf(x, y){
  ctx.fillStyle = '#9b6b43'; ctx.fillRect(x, y, T, 4);
  ctx.fillStyle = '#c99a68'; ctx.fillRect(x, y, T, 1);
  ctx.fillStyle = '#5c3d24'; ctx.fillRect(x, y+4, T, 1); ctx.fillRect(x+3, y+5, 2, 3); ctx.fillRect(x+11, y+5, 2, 3);
}
function drawDoor(x, y){
  ctx.fillStyle = '#2a1c12'; ctx.fillRect(x+1, y-12, 14, 28);
  ctx.fillStyle = '#8a5a34'; ctx.fillRect(x+2, y-11, 12, 27);
  ctx.fillStyle = '#a8703f'; ctx.fillRect(x+3, y-9, 10, 9); ctx.fillRect(x+3, y+2, 10, 11);
  ctx.fillStyle = '#7a4d2c'; ctx.fillRect(x+4, y-8, 8, 7); ctx.fillRect(x+4, y+3, 8, 9);
  ctx.fillStyle = '#ffd35a'; ctx.fillRect(x+11, y+1, 2, 2);
  ctx.fillStyle = `rgba(255,220,140,${0.4 + 0.2*Math.sin(frame/15)})`; ctx.fillRect(x+2, y+15, 12, 1);
}
function drawWindow(x, y){
  const gx = x-4, gy = y-14, gw = 24, gh = 30;
  // moonlight spill
  ctx.fillStyle = 'rgba(190,210,255,0.05)';
  ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx+gw, gy+gh); ctx.lineTo(gx-110, H); ctx.lineTo(gx-190, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = `rgba(255,240,190,${0.10 + 0.05*Math.sin(frame/20)})`; ctx.fillRect(gx-5, gy-5, gw+10, gh+10);
  ctx.fillStyle = '#e9dfcc'; ctx.fillRect(gx, gy, gw, gh);
  const bands = ['#0d1638','#16224a','#1f2e5e','#2a3c72'];
  bands.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(gx+2, gy+2 + i*6.5, gw-4, 7); });
  ctx.fillStyle = '#fff4c8'; ctx.fillRect(gx+13, gy+5, 6, 6);
  ctx.fillStyle = '#0d1638'; ctx.fillRect(gx+16, gy+4, 4, 4);
  ctx.fillStyle = '#ffffff';
  [[5,6],[9,13],[6,19],[16,17],[4,24]].forEach(([a,b]) => { if ((frame + a*7) % 90 > 10) ctx.fillRect(gx+a, gy+b, 1, 1); });
  // raised sash
  ctx.fillStyle = '#e9dfcc'; ctx.fillRect(gx, gy+9, gw, 2);
  ctx.fillStyle = 'rgba(200,220,255,.25)'; ctx.fillRect(gx+2, gy+2, gw-4, 7);
  // curtains
  ctx.fillStyle = '#b0413e'; ctx.fillRect(gx-4, gy-3, 4, gh+3); ctx.fillRect(gx+gw, gy-3, 4, gh+3);
  ctx.fillStyle = '#7d2b2a'; ctx.fillRect(gx-3, gy-3, 1, gh+3); ctx.fillRect(gx+gw+2, gy-3, 1, gh+3);
  ctx.fillStyle = '#5a3a2a'; ctx.fillRect(gx-6, gy-4, gw+12, 2);
}
function drawGate(tx, ty, g){
  const x = tx*T, y = ty*T, a = anim.gates[g];
  ctx.fillStyle = '#cfc8b8'; ctx.fillRect(x+1, y, 2, T); ctx.fillRect(x+13, y, 2, T);
  const bh = Math.round(T * (1 - a));
  if (bh > 0) {
    ctx.fillStyle = '#f6f1e6';
    for (const bx of [4, 7, 10]) ctx.fillRect(x+bx, y, 2, bh);
    ctx.fillRect(x+3, y+1, 10, 1);
    if (bh > 3) ctx.fillRect(x+3, y+bh-2, 10, 1);
  }
  ctx.fillStyle = story.gateOpen[g] ? '#5cff8a' : GATES[g].col;
  ctx.fillRect(x+1, y+2, 2, 2);
}
function drawPlate(pl){
  const x = pl.tx*T, y = pl.ty*T;
  ctx.fillStyle = '#3a3a48'; ctx.fillRect(x+1, y+14, 14, 2);
  ctx.fillStyle = GATES[pl.g].col; ctx.fillRect(x+2, y + (pl.down ? 15 : 13), 12, pl.down ? 1 : 2);
}
function drawLever(lv){
  const x = lv.tx*T, y = lv.ty*T;
  ctx.fillStyle = '#e8e0d0'; ctx.fillRect(x+5, y+3, 6, 10);
  ctx.fillStyle = '#b8b0a0'; ctx.fillRect(x+5, y+12, 6, 1);
  ctx.fillStyle = story.leverOn ? '#5cff8a' : '#8a8378'; ctx.fillRect(x+7, story.leverOn ? y+4 : y+8, 2, 4);
  if (!story.leverOn && (frame >> 5) & 1) { ctx.fillStyle = GATES.K.col; ctx.fillRect(x+7, y+1, 2, 1); }
}
function drawBox(o){
  const x = Math.round(o.x), y = Math.round(o.y);
  ctx.fillStyle = '#e0b476'; for (let j = 0; j < 3; j++) ctx.fillRect(x + j + 1, y - 1 - j, o.w, 1);
  ctx.fillStyle = '#7a5226'; for (let i = 0; i < 2; i++) ctx.fillRect(x + o.w + i, y - 1 - i, 1, o.h);
  ctx.fillStyle = '#8f6230'; ctx.fillRect(x, y, o.w, o.h);
  ctx.fillStyle = '#c08a4a'; ctx.fillRect(x+1, y+1, o.w-2, o.h-2);
  ctx.fillStyle = '#d7a462'; ctx.fillRect(x+1, y+1, o.w-2, 1);
  ctx.fillStyle = '#e8cf98'; ctx.fillRect(x+6, y+1, 2, o.h-2);
  ctx.fillStyle = '#8f6230'; ctx.fillRect(x+2, y+9, 3, 1); ctx.fillRect(x+9, y+9, 3, 1);
}
function drawRoomba(r){
  const x = Math.round(r.x), y = Math.round(r.y);
  ctx.fillStyle = '#1d1d24';
  ctx.fillRect(x+3, y, r.w-6, 1); ctx.fillRect(x+1, y+1, r.w-2, 1); ctx.fillRect(x, y+2, r.w, 4); ctx.fillRect(x+2, y+6, r.w-4, 1);
  ctx.fillStyle = '#4a4a5a'; ctx.fillRect(x+4, y+1, r.w-8, 1); ctx.fillRect(x+2, y+2, r.w-4, 1);
  ctx.fillStyle = '#8888a0'; ctx.fillRect(r.vx > 0 ? x+r.w-2 : x, y+3, 2, 2);
  ctx.fillStyle = (frame >> 4) & 1 ? '#ff5a5a' : '#7a1e1e'; ctx.fillRect(x+7, y+3, 2, 1);
  if (frame % 6 < 3) { ctx.fillStyle = 'rgba(200,200,220,.4)'; ctx.fillRect(r.vx > 0 ? x-2 : x+r.w+1, y+5, 1, 1); }
}

function drawCat(){
  const p = player, flip = p.facing < 0;
  if (state === 'dead') {
    ctx.save(); ctx.translate(Math.round(p.x + 6), Math.round(p.y + 5)); ctx.scale(1, -1);
    drawSprite(CAT.jump, CAT_PAL, -8, -5, flip); ctx.restore(); return;
  }
  const blink = (frame % 200) < 6 ? { k:'o' } : null;
  if (p.state === 'hang' || p.state === 'shimmy') {
    ctx.save();
    ctx.translate(Math.round(p.x + p.w/2 + p.facing*1), Math.round(p.y + 8));
    ctx.rotate(p.facing > 0 ? -Math.PI/2 : Math.PI/2); ctx.scale(p.facing, 1);
    drawSprite(CAT.jump, CAT_PAL, -8, -5, false, 1, blink);
    ctx.restore();
    return;
  }
  let x = p.x, y = p.y, spr = CAT.idle;
  if (p.state === 'climb') {
    const t = p.ct / 16;
    y = t < 0.5 ? p.cy0 + (p.cy1 - p.cy0) * (t * 2) : p.cy1;
    x = t < 0.5 ? p.cx0 : p.cx0 + (p.cx1 - p.cx0) * ((t - 0.5) * 2);
    spr = CAT.jump;
  } else if (!p.ground) spr = CAT.jump;
  else if (Math.abs(p.vx) > 0.3) spr = (Math.floor(frame / (p.pushing ? 9 : 6)) % 2) ? CAT.run1 : CAT.run2;
  drawSprite(spr, CAT_PAL, x - 2, y + 1, flip, 1, blink);
  if (p.pawT > 4) {
    ctx.fillStyle = CAT_PAL.w;
    const reach = p.pawT > 8 ? 4 : 2;
    ctx.fillRect(p.facing > 0 ? x + p.w + reach - 2 : x - reach - 1, y + 5, 3, 2);
  }
  if (p.meowT > 0) {
    const bx = Math.round(x + (p.facing > 0 ? 8 : -26)), by = Math.round(y - 14);
    ctx.fillStyle = '#fff'; ctx.fillRect(bx, by, 30, 11);
    ctx.fillRect(p.facing > 0 ? bx + 2 : bx + 26, by + 11, 2, 2);
    text('mew', bx + 3, by + 9, '#20121e', 'left', 8, 'px', false);
  }
}

function drawHeart(x, y, col){
  ctx.fillStyle = col;
  ctx.fillRect(x+1, y, 2, 1); ctx.fillRect(x+4, y, 2, 1);
  ctx.fillRect(x, y+1, 7, 2); ctx.fillRect(x+1, y+3, 5, 1); ctx.fillRect(x+2, y+4, 3, 1); ctx.fillRect(x+3, y+5, 1, 1);
}
function panel(x, y, w, h){
  ctx.fillStyle = '#120d1c'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#f0a040'; ctx.fillRect(x, y, w, 2); ctx.fillRect(x, y+h-2, w, 2); ctx.fillRect(x, y, 2, h); ctx.fillRect(x+w-2, y, 2, h);
}
function drawNightSky(){
  const bands = ['#0b1030','#101741','#161f52','#1d2862','#243272','#2c3b80'];
  bands.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(0, i*22, W, 23); });
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 40; i++) {
    const sx = (i*97) % W, sy = (i*53) % 110;
    if ((frame + i*13) % 120 > 8) ctx.fillRect(sx, sy, 1, 1);
  }
  ctx.fillStyle = '#fff4c8'; ctx.fillRect(250, 22, 18, 18); ctx.fillRect(248, 26, 22, 10); ctx.fillRect(254, 20, 10, 22);
  ctx.fillStyle = '#e8dca8'; ctx.fillRect(256, 28, 3, 3); ctx.fillRect(262, 34, 2, 2);
}
const ROOFS = [[0,140,70],[70,128,60],[130,146,50],[180,132,70],[250,142,80]];
function roofX(x, offset){ return ((x - offset) % 330 + 330) % 330 - 10; }
function drawRooftops(offset){
  for (const [x, y, w] of ROOFS) {
    for (const rx of [roofX(x, offset), roofX(x, offset) - 330]) {
      if (rx > W || rx + w < 0) continue;
      ctx.fillStyle = '#0a0a18';
      ctx.fillRect(rx, y, w, H - y);
      ctx.fillRect(rx + 10, y - 12, 6, 12); ctx.fillRect(rx + 9, y - 14, 8, 2);
      ctx.fillStyle = '#1c1c34'; ctx.fillRect(rx, y, w, 1);
      if ((x / 10) % 2) { ctx.fillStyle = '#ffd35a'; ctx.fillRect(rx + 30, y + 16, 4, 5); }
    }
  }
}
function roofYAt(px, offset){
  for (const [x, y, w] of ROOFS)
    for (const rx of [roofX(x, offset), roofX(x, offset) - 330])
      if (px >= rx && px < rx + w) return y;
  return 140;
}

const BIRD1 = ["..bb...", ".bbbk..", "bbbbbo.", ".bbb...", "..y.y.."];
const BIRD2 = ["b....b.", ".b..b..", "..bbbk.", ".bbbbbo", "..bb..."];
const BIRD3 = ["..bbbk.", ".bbbbbo", "..bb...", ".b..b..", "b....b."];
const BIRD_PAL = { b:'#6b8fd8', k:'#101018', o:'#ffb040', y:'#ffb040' };
function birdPos(){
  // bird perched on the outside sill of the bedroom window, then flies off
  if (story.birdState === 'gone') return null;
  if (story.birdState === 'perched') return { x:109 + ((story.birdT >> 6) % 3 === 2 ? 1 : 0), y:130 + ((story.birdT >> 4) % 4 === 0 ? -1 : 0), spr:BIRD1, flip:(story.birdT >> 7) % 2 === 1 };
  { const k = story.birdT; return { x:109 + k * 0.9, y:130 - k * 0.8 - Math.sin(k/3)*1.5, spr:(k >> 2) & 1 ? BIRD2 : BIRD3, flip:false }; }
  return null;
}
function drawBedroomWindow(x, y){
  const gx = x, gy = y, gw = 34, gh = 30;
  ctx.fillStyle = '#e9dfcc'; ctx.fillRect(gx, gy, gw, gh);
  const bands = ['#2b3b78','#4a4f8c','#8a6a9a','#d48a7a','#f2b27a'];
  bands.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(gx+2, gy+2 + i*5.2, gw-4, 6); });
  ctx.fillStyle = '#fff'; ctx.fillRect(gx+6, gy+5, 1, 1); ctx.fillRect(gx+22, gy+8, 1, 1);
  // tree branch outside
  ctx.fillStyle = '#2a1c22'; ctx.fillRect(gx+2, gy+20, 14, 2); ctx.fillRect(gx+12, gy+17, 2, 3);
  const b = birdPos();
  if (b) {
    ctx.save(); ctx.beginPath(); ctx.rect(gx+2, gy+2, gw-4, gh-4); ctx.clip();
    drawSprite(b.spr, BIRD_PAL, b.x, b.y - 3, b.flip); ctx.restore();
  }
  ctx.fillStyle = '#e9dfcc'; ctx.fillRect(gx+16, gy, 2, gh); ctx.fillRect(gx, gy+14, gw, 2);
  ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(gx+4, gy+4, 1, 6); ctx.fillRect(gx+20, gy+18, 1, 5);
  ctx.fillStyle = '#c9bca4'; ctx.fillRect(gx-2, gy+gh, gw+4, 3);
}
function drawFeeder(tx, ty){
  const fd = feeders.find(f => f.tx === tx && f.ty === ty);
  const sx = fd && fd.shake ? ((fd.shake >> 1) % 2 ? 1 : -1) : 0;
  const x = tx*T + sx, y = ty*T;
  ctx.fillStyle = '#9aa4b0'; ctx.fillRect(x+2, y-6, 12, 20);
  ctx.fillStyle = '#d7dee6'; ctx.fillRect(x+3, y-5, 10, 18);
  ctx.fillStyle = '#b8c2cc'; ctx.fillRect(x+3, y-8, 10, 3);
  ctx.fillStyle = '#20243a'; ctx.fillRect(x+4, y-3, 8, 6);
  const sad = fd && fd.cool > 0;
  ctx.fillStyle = sad ? '#ff6b6b' : '#6bffb0';
  if (sad) { ctx.fillRect(x+5, y-2, 1, 1); ctx.fillRect(x+6, y-1, 1, 1); ctx.fillRect(x+9, y-2, 1, 1); ctx.fillRect(x+10, y-1, 1, 1); }
  else { ctx.fillRect(x+5, y-2, 2, 1); ctx.fillRect(x+9, y-2, 2, 1); ctx.fillRect(x+6, y+1, 4, 1); }
  ctx.fillStyle = '#8a93a0'; ctx.fillRect(x+6, y+6, 4, 3);
  ctx.fillStyle = '#c0504d'; ctx.fillRect(x+1, y+13, 14, 3);
  ctx.fillStyle = '#e07b75'; ctx.fillRect(x+1, y+13, 14, 1);
  if (fd && fd.hits > 0 && fd.cool === 0) { ctx.fillStyle = '#ffd35a'; for (let i = 0; i < fd.hits; i++) ctx.fillRect(x+4 + i*3, y+4, 2, 1); }
}
const CATNIP = ["..g.g.", "g.ggg.", ".ggg.g", "..gg..", ".bbbb.", ".bwwb.", ".bbbb."];
const CATNIP_PAL = { g:'#6fdc6f', b:'#b0413e', w:'#fff1dc' };

const DEPTH_TOP  = { A:'#ffffff', B:'#f7f1fb', S:'#6cc4bc', C:'#9a7052', L:'#c08a58', F:'#f7fafb', U:'#e2ddd4', H:'#d7a877', '=':'#d7a877', t:'#c08a58' };
const DEPTH_SIDE = { A:'#b9c4c9', B:'#3d2819', S:'#1f4d4a', C:'#3a2618', L:'#5e3b21', F:'#9aa6ab', U:'#6f5238', '=':'#5c3d24', t:'#5c3a20' };
function drawDepth(){
  // Prince-of-Persia style fake depth: every block gets a top face and a right side face,
  // slanting up and to the right, as if seen from slightly above and to the left
  const pal = cur.def.pal;
  for (let ty = 0; ty < grid.length; ty++)
    for (let tx = 0; tx < grid[0].length; tx++) {
      const c = grid[ty][tx];
      if (!(SOLID.has(c) || c === '=' || c === 't')) continue;
      const x = tx*T, y = ty*T;
      const top = c === '#' ? pal.hi : DEPTH_TOP[c];
      const side = c === '#' ? pal.lo : DEPTH_SIDE[c];
      if (!SOLID.has(tile(tx, ty-1))) {
        for (let j = 0; j < 4; j++) {
          ctx.fillStyle = j === 3 ? (c === '#' ? pal.hi2 : side || top) : top;
          ctx.fillRect(x + Math.round((j + 1) * 0.75), y - 1 - j, T, 1);
        }
      }
      if (side && !SOLID.has(tile(tx+1, ty)) && tile(tx+1, ty) !== c) {
        const h = (c === '=' || c === 't') ? 3 : T;
        ctx.fillStyle = side;
        for (let i = 0; i < 3; i++) ctx.fillRect(x + T + i, y - Math.round((i + 1) * 4 / 3), 1, h);
      }
    }
}

function drawHazards(){
  for (const [tx, ty] of tilesOf('*eghZR')) {
    const c = grid[ty][tx], x = tx*T, y = ty*T;
    const f = (col, a, b, w, h) => { ctx.fillStyle = col; ctx.fillRect(x+a, y+b, w, h); };
    if (c === '*') {          // cactus in a pot
      f('#b0583a', 4, 11, 8, 5); f('#d07050', 4, 11, 8, 1);
      f('#3f9a4e', 6, 2, 4, 9); f('#3f9a4e', 3, 5, 2, 4); f('#3f9a4e', 11, 4, 2, 4); f('#3f9a4e', 4, 8, 2, 1); f('#3f9a4e', 10, 7, 1, 1);
      f('#6fd07a', 7, 2, 1, 8);
      ctx.fillStyle = '#f4f1d0';
      for (const [a, b] of [[5,3],[10,4],[5,7],[10,9],[2,6],[13,5],[8,1]]) ctx.fillRect(x+a, y+b, 1, 1);
    } else if (c === 'e') {   // sparking cable
      ctx.fillStyle = '#15151c';
      for (let i = 0; i < T; i++) ctx.fillRect(x+i, y + 14 + Math.round(Math.sin((tx*T + i) / 3)), 1, 1);
      if (sparkOn()) {
        ctx.fillStyle = 'rgba(140,200,255,.25)'; ctx.fillRect(x, y+8, T, 8);
        for (let i = 0; i < 7; i++) { ctx.fillStyle = Math.random() < .5 ? '#fff27a' : '#ffffff'; ctx.fillRect(x + Math.random()*T, y + 8 + Math.random()*7, 1, 1); }
      } else if (sparkWarn() && frame % 8 < 4) { ctx.fillStyle = '#fff27a'; ctx.fillRect(x + (frame*7 % T), y+13, 1, 1); }
    } else if (c === 'h') {   // hob on the counter
      f('#2a2a30', 1, 13, 14, 3); f('#555560', 3, 14, 3, 1); f('#555560', 10, 14, 3, 1);
      if (hobOn()) {
        for (let i = 0; i < 6; i++) {
          const fh = 4 + ((frame >> 2) + i * 3) % 5;
          ctx.fillStyle = i % 2 ? '#ffb040' : '#ff6b3a'; ctx.fillRect(x + 2 + i*2, y + 13 - fh, 2, fh);
          ctx.fillStyle = '#fff27a'; ctx.fillRect(x + 2 + i*2, y + 12, 1, 1);
        }
      } else if (hobWarn()) { ctx.fillStyle = frame % 10 < 5 ? '#ff3a3a' : '#7a1e1e'; ctx.fillRect(x+2, y+13, 12, 1); }
    } else if (c === 'g') {   // desk fan
      const fan = fans.find(o => o.tx === tx && o.ty === ty), on = fan && fan.on;
      f('#4a4a55', 5, 14, 7, 2); f('#6a6a78', 8, 9, 2, 5);
      f('#9aa4b0', 3, 1, 10, 9); f('#2a2e38', 4, 2, 8, 7);
      const ph = on ? (frame >> 1) % 2 : 0;
      ctx.fillStyle = '#d7dee6';
      if (ph) { ctx.fillRect(x+7, y+2, 2, 7); ctx.fillRect(x+4, y+5, 8, 1); } else { ctx.fillRect(x+5, y+3, 2, 2); ctx.fillRect(x+9, y+6, 2, 2); ctx.fillRect(x+9, y+3, 2, 2); ctx.fillRect(x+5, y+6, 2, 2); }
      f(on ? '#6bffb0' : '#ff6b6b', 11, 14, 1, 1);
    } else if (c === 'Z') {   // thermostat
      f('#e8e0d0', 4, 3, 8, 11); f('#b8b0a0', 4, 13, 8, 1);
      f('#20243a', 5, 5, 6, 4);
      if (story.heatingOn) { f('#ffb040', 7, 6, 2, 2); f('#ff6b3a', 7, 7, 2, 1); } else { f('#3a4058', 6, 7, 4, 1); }
      f('#8a8378', 7, 10, 2, 2);
      if (!story.heatingOn && (frame >> 5) & 1) f('#ff6b3a', 11, 3, 1, 1);
    } else if (c === 'R') {   // radiator with valve
      const hot = story.valveOpen && story.heatingOn;
      f('#8a8f98', 1, 30, 2, 2); f('#8a8f98', 21, 30, 2, 2);
      for (let i = 0; i < 7; i++) { f(hot ? '#ffc8a0' : '#e6e9ee', 1 + i*3, 8, 2, 22); f(hot ? '#e89a70' : '#b9bfc8', 1 + i*3, 8, 1, 22); }
      f(hot ? '#d8845a' : '#a0a6b0', 1, 12, 21, 1); f(hot ? '#d8845a' : '#a0a6b0', 1, 26, 21, 1);
      f('#8a8f98', 22, 24, 6, 2); f('#8a8f98', 27, 24, 2, 8);
      f(story.valveOpen ? '#6bffb0' : '#ff6b6b', 24, 19, 5, 3); f('#5a5f68', 26, 22, 1, 2);
      if (hot) for (let i = 0; i < 5; i++) { ctx.fillStyle = 'rgba(255,190,140,.5)'; ctx.fillRect(x + 3 + i*4 + Math.round(Math.sin((frame + i*9) / 6)), y + 6 - ((frame + i*7) % 14), 1, 2); }
    }
  }
}
function drawWater(){
  for (const [tx, ty] of tilesOf('~')) {
    const x = tx*T, y = ty*T;
    ctx.fillStyle = 'rgba(58,120,200,.78)'; ctx.fillRect(x, y+6, T, 10);
    ctx.fillStyle = 'rgba(170,215,255,.9)';
    for (let i = 0; i < T; i += 2) ctx.fillRect(x + i, y + 6 + Math.round(Math.sin((frame / 10) + (tx*T + i) / 4)), 2, 1);
    if ((frame + tx*13) % 90 < 3) { ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 6, y + 9, 1, 1); }
  }
}
function drawStudyWindow(x, y){
  const gx = x - 6, gy = y - 16, gw = 28, gh = 32;
  ctx.fillStyle = `rgba(255,220,170,${0.08 + 0.03*Math.sin(frame/25)})`; ctx.fillRect(gx-6, gy-6, gw+12, gh+8);
  ctx.fillStyle = '#e9dfcc'; ctx.fillRect(gx, gy, gw, gh);
  ['#6f86c8','#8f96c8','#c49ab0','#eab090','#f6cf8a'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(gx+2, gy+2 + i*5.6, gw-4, 6); });
  // a branch outside, and the birb, waiting
  ctx.fillStyle = '#2a1c22'; ctx.fillRect(gx+10, gy+21, 16, 2); ctx.fillRect(gx+14, gy+18, 2, 3);
  drawSprite(BIRD1, BIRD_PAL, gx+15 + ((frame >> 6) % 3 === 2 ? 1 : 0), gy+16 + ((frame >> 4) % 4 === 0 ? -1 : 0), (frame >> 7) % 2 === 1);
  const mid = gy + 15;
  // upper sash
  ctx.fillStyle = 'rgba(210,230,255,.22)'; ctx.fillRect(gx+2, gy+2, gw-4, 13);
  // lower sash slides up when the hooman opens it
  const slide = Math.round(anim.win * 13);
  ctx.fillStyle = '#e9dfcc'; ctx.fillRect(gx, mid - slide, gw, 2);
  if (anim.win < 1) {
    ctx.fillStyle = 'rgba(210,230,255,.28)'; ctx.fillRect(gx+2, mid + 2 - slide, gw-4, 13);
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(gx+5, mid + 5 - slide, 1, 5); ctx.fillRect(gx+6, mid + 4 - slide, 1, 2);
  }
  ctx.fillStyle = '#e9dfcc'; ctx.fillRect(gx+13, gy, 2, 15 - slide);
  // mosquito net over the opening
  if (story.windowOpen && !story.netDown) {
    const sx = anim.netShake ? ((anim.netShake >> 1) % 2 ? 1 : -1) : 0;
    ctx.fillStyle = 'rgba(190,195,205,.55)';
    for (let i = 2; i < gw - 2; i += 2) ctx.fillRect(gx + i + sx, mid + 2, 1, 13);
    for (let j = 2; j < 15; j += 2) ctx.fillRect(gx + 2 + sx, mid + j, gw - 4, 1);
    ctx.fillStyle = '#8a8f98'; ctx.fillRect(gx + 2 + sx, mid + 2, gw - 4, 1);
    for (let k = 0; k < story.netHits; k++) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(gx + 6 + k*4 + sx, mid + 6 + (k % 2) * 4, 3, 2); }
  }
  if (anim.netFall > 0 && anim.netFall < 60) {
    ctx.globalAlpha = 1 - anim.netFall / 60;
    ctx.fillStyle = 'rgba(190,195,205,.8)';
    for (let i = 0; i < 12; i++) ctx.fillRect(gx + 2 + i*2, mid + anim.netFall * 1.2 + (i % 3), 1, 10);
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = '#e9dfcc'; ctx.fillRect(gx, gy+gh-2, gw, 2);
  ctx.fillStyle = '#b0413e'; ctx.fillRect(gx-4, gy-3, 4, gh+3); ctx.fillRect(gx+gw, gy-3, 4, gh+3);
  ctx.fillStyle = '#7d2b2a'; ctx.fillRect(gx-3, gy-3, 1, gh+3); ctx.fillRect(gx+gw+2, gy-3, 1, gh+3);
  ctx.fillStyle = '#5a3a2a'; ctx.fillRect(gx-6, gy-4, gw+12, 2);
}
function drawHuman(h){
  const x = Math.round(h.x), sitting = h.state === 'sit' || h.state === 'hot' || h.state === 'relax';
  const skin = '#e8b890', hair = '#3a2418', top = '#4f7fd6', jeans = '#2e3f6a', shoe = '#1a1a22';
  const r = (col, a, b, w, hh) => { ctx.fillStyle = col; ctx.fillRect(x + a, b, w, hh); };
  if (sitting) {
    r(jeans, -9, 153, 10, 5);            // thighs
    r(jeans, -10, 158, 4, 14);           // shins
    r(shoe, -12, 172, 6, 3);
    r(top, -2, 136, 7, 19);              // torso
    r(skin, -3, 126, 7, 9);              // head
    r(hair, -3, 125, 8, 3); r(hair, 3, 126, 2, 7);
    r('#20121e', -2, 129, 1, 1);         // eye
    if (h.state === 'hot') {
      const fanUp = (frame >> 3) % 2;
      r(top, -6, 138, 4, 3); r(skin, -8, fanUp ? 131 : 134, 3, 4);   // fanning hand
      ctx.fillStyle = '#8fd3ff';
      for (let i = 0; i < 3; i++) ctx.fillRect(x + 4 + (i % 2) * 2, 127 + ((frame + i*10) % 16), 1, 2);
      if ((frame >> 5) & 1) text('phew', x - 18, 120, '#f1e7da', 'left', 8, 'vt');
    } else {
      r(top, -8, 146, 7, 3); r(skin, -10, 146, 2, 3);                 // arms to laptop
      r('#cfd6dc', -15, 150, 9, 2); r('#cfd6dc', -15, 141, 2, 10);     // laptop
      r('#9fe0ff', -14, 142, 1, 7);
      if (h.state === 'relax' && (frame >> 6) % 3 === 0) text('ahh', x - 16, 120, '#f1e7da', 'left', 8, 'vt');
    }
  } else {
    const step = h.state === 'walk' || h.state === 'back' ? ((frame >> 3) % 2) : 0;
    const face = h.state === 'back' ? -1 : 1;
    r(jeans, -3, 158, 3, 15 - step); r(jeans, 1, 158, 3, 14 + step);  // legs
    r(shoe, -4, 173 - step, 4, 3); r(shoe, 1, 172 + step, 4, 3);
    r(top, -4, 138, 9, 21);
    r(skin, -3, 128, 7, 9);
    r(hair, -3, 127, 8, 3); r(hair, face > 0 ? -3 : 3, 128, 2, 6);
    r('#20121e', face > 0 ? 2 : -2, 131, 1, 1);
    if (h.state === 'open') {
      const reach = Math.min(1, h.t / 20);
      for (let i = 0; i < 12; i++) r(top, 3 + Math.round(i * 0.8 * reach), 139 - Math.round(i * 1.4 * reach), 2, 2);
      r(skin, 3 + Math.round(10 * reach), 136 - Math.round(17 * reach), 3, 3);
    } else r(top, face > 0 ? 3 : -5, 140 + step, 3, 10);
  }
}

function drawLevel(){
  const pal = cur.def.pal;
  ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = pal.stripe;
  for (let x = 6; x < W; x += 12) ctx.fillRect(x, 0, 2, H);
  for (let y = 10; y < H; y += 24) for (let x = 0; x < W; x += 12) ctx.fillRect(x + ((y/24|0)%2)*6, y, 1, 1);

  drawDepth();
  for (let ty = 0; ty < grid.length; ty++)
    for (let tx = 0; tx < grid[0].length; tx++) {
      const c = grid[ty][tx];
      if (c === '#') drawSolid(tx, ty);
      else if (SOLID.has(c)) drawFurniture(c, tx, ty);
      else if (c === '=') drawShelf(tx*T, ty*T);
      else if (c === 't') drawTable(tx, ty);
    }
  for (let ty = 0; ty < grid.length; ty++)
    for (let tx = 0; tx < grid[0].length; tx++) {
      const c = grid[ty][tx];
      if (c >= '1' && c <= '9') drawDoor(tx*T, ty*T);
      else if (c === 'W') drawStudyWindow(tx*T, ty*T);
      else if (c === 'w') drawBedroomWindow(tx*T, ty*T);
      else if (c === 'M') drawFeeder(tx, ty);
      else if (isGate(c)) drawGate(tx, ty, c);
    }
  levers.forEach(drawLever);
  drawHazards();
  ctx.save(); ctx.translate(1, -2);
  plates.forEach(drawPlate);
  for (const f of fishes) if (!f.got) drawSprite(FISH, FISH_PAL, f.x, f.y + Math.round(Math.sin(frame/12 + f.x) * 1.5), false);
  for (const it of cur.items) if (!it.got) {
    ctx.fillStyle = `rgba(157,255,176,${0.15 + 0.1*Math.sin(frame/10)})`; ctx.fillRect(it.x - 3, it.y - 3, 12, 13);
    drawSprite(CATNIP, CATNIP_PAL, it.x, it.y);
  }
  for (const o of objs) o.type === 'box' ? drawBox(o) : drawSprite(VASE, VASE_PAL, o.x, o.y);
  for (const k of kibbles) { ctx.fillStyle = '#8f5a2a'; ctx.fillRect(Math.round(k.x), Math.round(k.y), 3, 3); ctx.fillStyle = '#c08a4a'; ctx.fillRect(Math.round(k.x), Math.round(k.y), 2, 1); }
  roombas.forEach(drawRoomba);
  if (cur.human) drawHuman(cur.human);
  drawCat();
  drawWater();
  ctx.restore();
  // doorway prompt
  const p = player;
  if (state === 'play' && p.ground && p.state === 'normal' && doorAt(p) && (frame >> 4) & 1) {
    const ax = Math.round(p.x + p.w/2), ay = Math.round(p.y - 8);
    ctx.fillStyle = '#ffd35a';
    ctx.fillRect(ax, ay, 1, 1); ctx.fillRect(ax-1, ay+1, 3, 1); ctx.fillRect(ax-2, ay+2, 5, 1);
  }
  for (const pt of particles) { ctx.fillStyle = pt.col; ctx.fillRect(Math.round(pt.x), Math.round(pt.y), 1, 1); }
}

function drawMinimap(x0, y0){
  for (const id of ROOM_IDS) {
    const d = ROOMS[id], x = x0 + d.gx * 9, y = y0 + d.gy * 6;
    ctx.fillStyle = id === cur.id ? '#f0a040' : (world[id].visited ? '#6a5a8a' : '#2a2238');
    ctx.fillRect(x, y, 8, 5);
  }
  // the room the current hint points to pulses: a glowing frame (and fill, unless Lyra is in it)
  const target = hintFor(cur.id).room, d = ROOMS[target];
  if (!d) return;
  const x = x0 + d.gx * 9, y = y0 + d.gy * 6;
  ctx.globalAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(frame / 7));
  ctx.fillStyle = '#fff3b0';
  if (target !== cur.id) ctx.fillRect(x + 1, y + 1, 6, 3);
  ctx.fillRect(x - 1, y - 1, 10, 1); ctx.fillRect(x - 1, y + 5, 10, 1);
  ctx.fillRect(x - 1, y, 1, 5); ctx.fillRect(x + 8, y, 1, 5);
  ctx.globalAlpha = 1;
}
function drawHUD(){
  ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 0, W, 13);
  text(cur.def.name, 4, 10, '#f1e7da');
  if (story.hasZoomies) drawSprite(CATNIP, CATNIP_PAL, 138, 3);
  drawMinimap(152, 1);
  drawSprite(FISH, FISH_PAL, 216, 4);
  text(`${fishGot}/${fishTotal}`, 228, 10, '#8fd3ff');
  drawHeart(284, 3, '#ff6b8a');
  text(`${Math.max(0, 9 - deaths)}`, 294, 10, '#ff9fb2');
}
function wrapPx(str, maxW){
  const words = str.split(' '), lines = []; let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (dctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}
function drawThought(){
  const th = thoughts[0];
  if (!th || state === 'title' || state === 'win') return;
  const a = Math.max(0, Math.min(1, th.t / 8, (th.dur - th.t) / 20));
  const fs = Math.round(10.5 * S);
  dctx.font = `${fs}px VT323, monospace`;
  dctx.textAlign = 'left'; dctx.textBaseline = 'alphabetic';
  const lines = wrapPx(th.text, 230 * S);
  const pad = 5 * S, lh = fs * 0.95;
  const w = Math.max(...lines.map(l => dctx.measureText(l).width)) + pad * 2;
  const h = lines.length * lh + pad * 1.3;
  // Lyra's head, in screen pixels (entities are drawn 2px up for the depth effect)
  const hx = (player.x + player.w / 2 + 1 + player.facing * 3) * S, hy = (player.y - 3) * S;
  // bubble goes at the top, unless Lyra is up there, then at the bottom
  let y = Math.round(16 * S);
  const below = hy < y + h + 26 * S;
  if (below) y = Math.round(cvs.height - h - 6 * S);
  const x = Math.round(Math.max(4 * S, Math.min(cvs.width - w - 4 * S, hx - w * 0.35)));
  dctx.globalAlpha = a;
  dctx.fillStyle = 'rgba(255,248,238,.96)';
  dctx.strokeStyle = '#2b2238'; dctx.lineWidth = Math.max(1, S * 0.75);
  // trail of shrinking bubbles from the cloud down (or up) to Lyra's head
  const sx = Math.max(x + 12 * S, Math.min(x + w - 12 * S, hx));
  const sy = below ? y : y + h;
  const ex = hx, ey = below ? hy + 14 * S : hy - 3 * S;
  const dist = Math.hypot(ex - sx, ey - sy);
  const n = Math.max(3, Math.min(6, Math.round(dist / (11 * S))));
  for (let i = 1; i <= n; i++) {
    const k = i / (n + 0.6);
    const r = (3.4 - 2.4 * (i - 1) / Math.max(1, n - 1)) * S;
    dctx.beginPath(); dctx.arc(sx + (ex - sx) * k, sy + (ey - sy) * k, r, 0, Math.PI * 2);
    dctx.fill(); dctx.stroke();
  }
  // cloud-ish bubble: rounded box with a few puffs along the edges
  dctx.beginPath();
  if (dctx.roundRect) dctx.roundRect(x, y, w, h, 7 * S); else dctx.rect(x, y, w, h);
  dctx.fill(); dctx.stroke();
  dctx.fillStyle = '#2b2238';
  lines.forEach((ln, i) => dctx.fillText(ln, x + pad, y + pad * 0.6 + (i + 0.85) * lh));
  dctx.globalAlpha = 1;
}

function drawTitle(){
  ctx.fillStyle = '#231a38'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#2a2042'; for (let x = 6; x < W; x += 12) ctx.fillRect(x, 0, 2, H);
  ctx.fillStyle = '#48301f'; ctx.fillRect(0, 160, W, 32);
  ctx.fillStyle = '#6b4a3a'; ctx.fillRect(0, 160, W, 3);
  const wx = 214, wy = 44;
  ctx.fillStyle = 'rgba(190,210,255,0.06)';
  ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx+72, wy+84); ctx.lineTo(wx-40, 160); ctx.lineTo(wx-140, 160); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e9dfcc'; ctx.fillRect(wx, wy, 72, 84);
  ['#0d1638','#16224a','#1f2e5e','#2a3c72'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(wx+4, wy+4 + i*19, 64, 20); });
  ctx.fillStyle = '#fff4c8'; ctx.fillRect(wx+42, wy+12, 14, 14);
  ctx.fillStyle = '#0d1638'; ctx.fillRect(wx+49, wy+10, 9, 9);
  ctx.fillStyle = '#e9dfcc'; ctx.fillRect(wx, wy+40, 72, 4); ctx.fillRect(wx+34, wy+44, 4, 40);
  ctx.fillStyle = '#b0413e'; ctx.fillRect(wx-10, wy-6, 10, 94); ctx.fillRect(wx+72, wy-6, 10, 94);
  ctx.fillStyle = '#5a3a2a'; ctx.fillRect(wx-14, wy-8, 100, 3);
  ctx.fillStyle = '#6b4a3a'; ctx.fillRect(wx-6, wy+84, 84, 5);
  drawSprite(CAT.idle, CAT_PAL, 120, 133, false, 3, (frame % 200) < 6 ? { k:'o' } : null);
  text('CATSCAPE', 20, 44, '#f0a040', 'left', 16);
  text('Lyra wants that bird.', 20, 66, '#f1e7da');
  text('One whole house.', 20, 80, '#f1e7da');
  text('One hooman in the way.', 20, 94, '#f1e7da');
  if ((frame >> 5) & 1) text('Press JUMP to start', 20, 182, '#8fd3ff');
}

function drawWin(){
  drawNightSky();
  const off = winT * 0.4;
  drawRooftops(off);
  // Lyra trots along the rooftops (the roofs scroll under her), hopping between heights
  const target = roofYAt(158, off) - 9;
  winCatY += (target - winCatY) * (target < winCatY ? 0.35 : 0.5);
  const bob = Math.abs(winCatY - target) < 1 ? -Math.round(Math.abs(Math.sin(winT / 6))) : 0;
  drawSprite((winT >> 3) % 2 ? CAT.run1 : CAT.run2, CAT_PAL, 150, Math.round(winCatY) + bob, false, 1);
  drawSprite((winT >> 2) & 1 ? BIRD2 : BIRD3, BIRD_PAL, 206 + Math.sin(winT/20)*10, 100 + Math.sin(winT/9)*4);
  panel(14, 16, W - 28, 88);
  text('Freedom!', W/2, 40, '#f0a040', 'center', 16);
  text('Lyra iz out.', W/2, 58, '#f1e7da', 'center');
  text('Da birb iz nervous.', W/2, 70, '#f1e7da', 'center');
  text(`Fish: ${fishGot}/${fishTotal}`, W/2, 86, '#8fd3ff', 'center');
  text(`Lives left: ${Math.max(0, 9 - deaths)}/9`, W/2, 98, '#ff9fb2', 'center');
  if (winT > 60 && (frame >> 5) & 1) text('Press JUMP to play again', W/2, 186, '#f1e7da', 'center');
}

function render(){
  textQ.length = 0;
  if (state === 'title') drawTitle();
  else if (state === 'win') drawWin();
  else {
    drawLevel();
    drawHUD();
    if (state === 'dead') {
      ctx.fillStyle = `rgba(20,0,10,${0.5 * (1 - deadT / 80)})`; ctx.fillRect(0, 0, W, H);
      text(deathMsg, W/2, 100, '#ff6b6b', 'center', 16);
    }
  }
  dctx.setTransform(1, 0, 0, 1, 0, 0);
  dctx.imageSmoothingEnabled = false;
  dctx.drawImage(lo, 0, 0, cvs.width, cvs.height);
  flushText();
  drawThought();
  let fade = 0;
  if (state !== 'title' && state !== 'win') {
    if (fadeT > 0) fade = Math.min(1, fadeT / 16);
    if (state === 'exit') fade = 1 - exitT / 45;
  }
  if (fade > 0) { dctx.fillStyle = `rgba(0,0,0,${fade})`; dctx.fillRect(0, 0, cvs.width, cvs.height); }
}
/* ---------- Layout & loop ---------- */
const stage = document.getElementById('stage');
function fit(){
  const aw = stage.clientWidth - 8, ah = stage.clientHeight - 8;
  let sc = Math.min(aw / W, ah / H);
  if (sc >= 2) sc = Math.floor(sc);
  sc = Math.max(sc, 0.5);
  const cw = Math.floor(W * sc), ch = Math.floor(H * sc);
  cvs.style.width = cw + 'px';
  cvs.style.height = ch + 'px';
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  cvs.width = Math.round(cw * dpr); cvs.height = Math.round(ch * dpr);
  S = cvs.width / W;
}
const fullBtn = document.getElementById('btnFull');
const appEl = document.getElementById('app');
if (document.fullscreenEnabled && appEl.requestFullscreen) {
  fullBtn.hidden = false;
  fullBtn.addEventListener('click', e => {
    e.currentTarget.blur();
    if (document.fullscreenElement) document.exitFullscreen(); else appEl.requestFullscreen().catch(() => {});
  });
  document.addEventListener('fullscreenchange', () => { fullBtn.textContent = document.fullscreenElement ? 'Exit full' : 'Full screen'; setTimeout(fit, 50); });
}
new ResizeObserver(fit).observe(stage);
addEventListener('resize', fit);
fit();

let acc = 0, last = performance.now();
const STEP = 1000 / 60;
function loop(now){
  acc += Math.min(100, now - last); last = now;
  while (acc >= STEP) { update(); acc -= STEP; }
  render();
  requestAnimationFrame(loop);
}
// Test hook: only active when a test harness sets globalThis.__CATSCAPE_TEST__ before loading.
if (globalThis.__CATSCAPE_TEST__) {
  Object.defineProperties(globalThis.__CATSCAPE_TEST__, Object.getOwnPropertyDescriptors({
    update, render, press, release, newGame, enterRoom, ROOM_IDS,
    get state(){ return state; }, get player(){ return player; }, get cur(){ return cur; },
    get frame(){ return frame; },
    get objs(){ return objs; }, get gateOpen(){ return story.gateOpen; }, get thoughts(){ return thoughts; },
    get hint(){ return { ...hintFor(cur.id), step: nextStep().key, auto: { ...autoCount }, idleT }; },
    get deaths(){ return deaths; }, get story(){ return story; },
    cheat: { zoomies(){ story.hasZoomies = true; }, gate(g, v){ story.gateOpen[g] = v; }, heating(v){ story.heatingOn = v; } },
  }));
  return;
}
const start = () => requestAnimationFrame(loop);
if (document.fonts && document.fonts.load) {
  Promise.race([Promise.all([document.fonts.load('8px "Press Start 2P"'), document.fonts.load('10px VT323')]), new Promise(r => setTimeout(r, 1500))]).then(start, start);
} else start();
})();
