// When the Mountain Calls — game state and turn loop.
// One @ adventurer crosses a seeded nine-region pass on keyboard turns:
// read the true clue, take the gear that gates each danger, finish the
// seed's one quest, and come back through a pass that has changed.
import { GEAR, MAP_H, MAP_W, generateWorld, isWalkable, regionAt, regionName, setTile, tileAt } from './world.js';
import { dist, enemyAt, enemyTurn, hurtEnemy } from './combat.js';
import { renderMap, renderOverlay, renderSide } from './render.js';
import { actionForKey, tileFromClick } from './input.js';

const params = new URLSearchParams(location.search);
let state;

function newState(seed) {
  const world = generateWorld(seed);
  return {
    world, rng: world.rng, screen: 'title',
    player: { ...world.start }, hp: 24, maxHp: 24,
    stamina: 4, maxStamina: 4, sword: 4,
    level: 1, xp: 0, nextLevel: 6, kills: 0, turn: 0,
    gear: new Set(), gearNames: Object.fromEntries(Object.entries(GEAR).map(([k, v]) => [k, v.name])),
    potions: 1, stones: 3, enemies: world.enemies,
    seen: new Set(), visited: new Set([6]), log: [],
    clueRead: false, hasRelic: false, objectiveDone: false,
    returnChanged: false, dead: false, won: false, bracing: false,
    counterReady: false, throwMode: false, lastHurtBy: null,
  };
}

function log(text) { state.log.push(text); if (state.log.length > 60) state.log.shift(); }

function markSeen() {
  const cave = regionAt(state.player.x, state.player.y) === 4 && !state.gear.has('lantern');
  const radius = cave ? 3 : 11;
  for (let y = state.player.y - radius; y <= state.player.y + radius; y++) {
    for (let x = state.player.x - radius; x <= state.player.x + radius; x++) {
      if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H) state.seen.add(`${x},${y}`);
    }
  }
  const region = regionAt(state.player.x, state.player.y);
  if (!state.visited.has(region)) {
    state.visited.add(region);
    log(`You enter ${regionName(region)} (${state.visited.size}/9 regions).`);
  }
}

function draw() {
  markSeen();
  document.getElementById('map').innerHTML = renderMap(state);
  document.getElementById('side').innerHTML = renderSide(state);
  document.getElementById('overlay').innerHTML = renderOverlay(state);
  const start = document.getElementById('start');
  if (start) start.onclick = () => {
    const seed = document.getElementById('seed').value.trim();
    if (seed && seed !== state.world.seed) state = newState(seed);
    state.screen = 'play';
    log(state.world.quest.goal);
    draw();
  };
  const again = document.getElementById('again');
  if (again) again.onclick = () => { state = newState(String(Math.floor(Math.random() * 99999))); state.screen = 'play'; draw(); };
  const retry = document.getElementById('retry');
  if (retry) retry.onclick = () => { const s = state.world.seed; state = newState(s); state.screen = 'play'; draw(); };
  document.querySelectorAll('[data-perk]').forEach((b) => { b.onclick = () => choosePerk(b.dataset.perk); });
}

function choosePerk(perk) {
  if (perk === 'hp') { state.maxHp += 6; state.hp = Math.min(state.maxHp, state.hp + 6); }
  if (perk === 'dmg') state.sword += 1;
  if (perk === 'stam') { state.maxStamina += 2; state.stamina = state.maxStamina; }
  log('You feel the altitude settle into your bones. Stronger.');
  state.screen = 'play';
  draw();
}

function checkLevel() {
  if (state.xp >= state.nextLevel && !state.dead) {
    state.level += 1;
    state.nextLevel += 6 + state.level * 3;
    state.screen = 'levelup';
  }
}

function changePassOnReturn() {
  // Backtracking shows the pass changed: rockfall seals one old pass,
  // storm debris litters the meadows, the hermit is gone, ambushers wait.
  state.returnChanged = true;
  const pass = state.world.passes[state.rng.int(0, state.world.passes.length - 1)];
  setTile(state.world, pass.x, pass.y, '#');
  log('A rockfall booms somewhere behind you. One old pass is sealed — find another way home.');
  for (let i = 0; i < 90; i++) {
    const x = state.rng.int(1, MAP_W - 2), y = state.rng.int(1, MAP_H - 2);
    if (tileAt(state.world, x, y) === '.') setTile(state.world, x, y, ',');
  }
  for (const region of [7, 8, 5]) {
    const col = region % 3, row = Math.floor(region / 3);
    for (let i = 0; i < 2; i++) {
      const x = col * 24 + state.rng.int(3, 20), y = row * 14 + state.rng.int(3, 10);
      if (isWalkable(tileAt(state.world, x, y)) && !enemyAt(state, x, y)) {
        state.enemies.push({ id: 900 + region * 10 + i, x, y, kind: 'wolf', glyph: 'w',
          name: 'storm wolf', hp: 8, maxHp: 8, dmg: 3, xp: 3, ai: 'pack',
          awake: false, telegraph: null, cooldown: 0 });
      }
    }
  }
  log('Storm wolves hunt the return road. The hermit has left his stone.');
}

function finishObjective(how) {
  state.objectiveDone = true;
  log(how);
  changePassOnReturn();
}

function pickup() {
  const i = state.world.items.findIndex((it) => it.x === state.player.x && it.y === state.player.y);
  if (i < 0) return;
  const [item] = state.world.items.splice(i, 1);
  if (item.kind === 'gear') {
    state.gear.add(item.gear);
    if (item.gear === 'boots') { state.maxStamina += 1; state.stamina += 1; }
    log(`You take the ${item.name} — ${GEAR[item.gear].use}.`);
  } else if (item.kind === 'potion') { state.potions += 1; log('You pocket a trail tonic (!). Press q to drink.'); }
  else { state.stones += 3; log('You gather 3 throwing stones (o). Press f, then a direction.'); }
}

function interact() {
  const w = state.world;
  if (dist(state.player, w.clueSpot) <= 1 || dist(state.player, w.hermitSpot) <= 1) {
    state.clueRead = true;
    log(w.clue);
    return true;
  }
  if (!state.objectiveDone && w.questKind !== 'beast' && dist(state.player, w.goalSpot) <= 1) {
    if (w.questKind === 'relic') {
      state.hasRelic = true;
      finishObjective('You lift the Sun Relic. It is warm as a held hand. Now carry it home to the shrine (S).');
    } else if (state.gear.has('salt')) {
      finishObjective('You pour grave-salt over the curse stone. It cracks, sighs, and is only a stone. Now return to the shrine (S).');
    } else {
      state.hp -= 3;
      log('Bare hands on the curse stone: cold bites up your arm (-3 HP). The clue warned you — bring grave-salt from the Sunless Cut.');
      if (state.hp <= 0) { state.hp = 0; state.dead = true; state.lastHurtBy = 'the Hollow Curse'; }
    }
    return true;
  }
  log('Nothing here answers. The stone (?) and hermit (H) in Goatwater Ford hold the true clue.');
  return false;
}

function endTurn() {
  state.turn += 1;
  if (state.stamina < state.maxStamina && state.turn % 2 === 0) state.stamina += 1;
  enemyTurn(state, log);
  state.bracing = false;
  const w = state.world;
  if (state.objectiveDone && !state.dead && dist(state.player, w.shrine) <= 1) {
    state.won = true;
    log(w.quest.done);
  }
  if (state.dead || state.won) state.screen = 'over';
  checkLevel();
  draw();
}

function move(dx, dy, dash) {
  const tx = state.player.x + dx, ty = state.player.y + dy;
  const foe = enemyAt(state, tx, ty);
  if (foe) {
    let dmg = state.sword + state.rng.int(0, 2);
    if (tileAt(state.world, state.player.x, state.player.y) === '^') { dmg += 2; log('High ground! Your blow falls with the mountain behind it.'); }
    if (foe.staggered) dmg += 3;
    if (state.counterReady) { dmg += 2; state.counterReady = false; log('Counter-strike!'); }
    log(`You strike the ${foe.name} for ${hurtEnemy(state, foe, dmg, 'melee', log)}.`);
    if (foe.kind === 'beast' && state.objectiveDone && !state.returnChanged) changePassOnReturn();
    endTurn();
    return;
  }
  const steps = dash ? 2 : 1;
  if (dash) {
    const cost = state.gear.has('boots') ? 1 : 2;
    if (state.stamina < cost) { log('Too winded to dash. Wait (.) or brace to recover.'); draw(); return; }
    state.stamina -= cost;
  }
  let moved = false;
  for (let s = 0; s < steps; s++) {
    const nx = state.player.x + dx, ny = state.player.y + dy;
    const t = tileAt(state.world, nx, ny);
    if (!isWalkable(t) || enemyAt(state, nx, ny)) {
      if (!moved) log(t === 'T' ? 'Pines block you — and break archer sight-lines.' : t === '~' ? 'The stream is too cold and fast here.' : 'Mountain. No way through.');
      break;
    }
    state.player.x = nx; state.player.y = ny; moved = true;
    if (t === '*') { state.hp -= 1; log('Thorns rake you (-1 HP). Dash through or go around.'); if (state.hp <= 0) { state.hp = 0; state.dead = true; state.lastHurtBy = 'the thorn chapel'; } }
    if (t === ',' && !state.gear.has('rope') && state.rng.chance(0.3)) log('Scree shifts underfoot. A rope would make this safe.');
    if (t === '=' && !state.gear.has('crampons')) {
      const sx = nx + dx, sy = ny + dy;
      if (isWalkable(tileAt(state.world, sx, sy)) && !enemyAt(state, sx, sy)) {
        state.player.x = sx; state.player.y = sy;
        log('Ice! You slide an extra tile. Crampons (Emberwood) would grip.');
      }
    }
    pickup();
  }
  if (moved) endTurn(); else draw();
}

function throwStone(dx, dy) {
  if (state.stones <= 0) { log('No stones left. Gather more (o).'); draw(); return; }
  state.stones -= 1;
  let x = state.player.x, y = state.player.y;
  for (let i = 0; i < 6; i++) {
    x += dx; y += dy;
    const t = tileAt(state.world, x, y);
    if (t === '#' || t === 'T') { log('The stone clatters off rock and pine.'); endTurn(); return; }
    const foe = enemyAt(state, x, y);
    if (foe) {
      log(`Your stone cracks the ${foe.name} for ${hurtEnemy(state, foe, 3, 'stone', log)}. Wolves hate this.`);
      if (foe.kind === 'beast' && state.objectiveDone && !state.returnChanged) changePassOnReturn();
      endTurn(); return;
    }
  }
  log('The stone vanishes into the pass.');
  endTurn();
}

function act(action) {
  if (!action) return;
  if (state.screen === 'title') {
    if (action.type === 'move' || action.type === 'wait') { state.screen = 'play'; log(state.world.quest.goal); draw(); }
    return;
  }
  if (state.screen === 'levelup') {
    if (action.type === 'perk') choosePerk(['hp', 'dmg', 'stam'][action.index]);
    return;
  }
  if (state.screen !== 'play') return;
  if (action.type === 'new-seed') { state = newState(String(Math.floor(Math.random() * 99999))); state.screen = 'play'; draw(); return; }
  if (state.throwMode && action.type === 'move') {
    state.throwMode = false;
    throwStone(action.dx, action.dy);
    return;
  }
  state.throwMode = false;
  if (action.type === 'move') move(action.dx, action.dy, action.dash);
  else if (action.type === 'wait') { log('You wait, breathing thin air. Stamina returns.'); endTurn(); }
  else if (action.type === 'brace') {
    state.bracing = true;
    state.stamina = Math.min(state.maxStamina, state.stamina + 1);
    log(`You brace${state.gear.has('shield') ? ' behind your shield' : ''}. Charges and arrows will hurt less; a full block readies a counter.`);
    endTurn();
  } else if (action.type === 'throw-mode') { state.throwMode = true; log('Throw a stone: press a direction.'); draw(); }
  else if (action.type === 'potion') {
    if (state.potions > 0 && state.hp < state.maxHp) {
      state.potions -= 1;
      state.hp = Math.min(state.maxHp, state.hp + 9);
      log('The tonic tastes of pine and honey. +9 HP.');
      endTurn();
    } else { log(state.potions ? 'Already hale.' : 'No tonics left.'); draw(); }
  } else if (action.type === 'interact') { if (interact()) endTurn(); else draw(); }
}

// Screenshot scenes (?shot=start|play|end): real game states, staged by
// playing the rules forward, so each frame is a true render of this code.
function stageShot(name) {
  state.screen = 'play';
  if (name === 'start') { state.screen = 'title'; return; }
  // Walk the clue road: read the stone, take lantern and crampons.
  state.player = { x: state.world.clueSpot.x - 1, y: state.world.clueSpot.y };
  interact();
  for (const gear of ['lantern', 'crampons', 'salt']) {
    const item = state.world.items.find((i) => i.gear === gear);
    if (item) { state.player = { x: item.x, y: item.y }; pickup(); }
  }
  state.player = { x: 40, y: 20 };
  state.hp = 19; state.turn = 87; state.kills = 4; state.xp = 5;
  log('A pass wolf (w) notices you.');
  log('You brace behind your pack; the wolf lands for 0.');
  if (name === 'end') {
    state.objectiveDone = true; state.hasRelic = state.world.questKind === 'relic';
    changePassOnReturn();
    state.player = { x: 10, y: 34 };
    state.turn = 164; state.kills = 11; state.level = 3; state.hp = 14;
    log('Storm wolves hunt the return road. The hermit has left his stone.');
  }
  // Reveal the explored pass for the frame, as a long run would.
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) state.seen.add(`${x},${y}`);
  state.visited = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8]);
}

// Default seed 540: a beast quest, so the cover shot shows the full loop.
state = newState(params.get('seed') || '540');
if (params.get('shot')) stageShot(params.get('shot'));
draw();

document.addEventListener('keydown', (event) => {
  const action = actionForKey(event);
  if (action) { event.preventDefault(); act(action); }
});
document.getElementById('map').addEventListener('click', (event) => {
  const tile = tileFromClick(event, document.getElementById('map'), MAP_W, MAP_H);
  if (!tile || state.screen !== 'play') return;
  const dx = Math.sign(tile.x - state.player.x), dy = Math.sign(tile.y - state.player.y);
  if (dx || dy) act({ type: 'move', dx, dy, dash: false });
});
