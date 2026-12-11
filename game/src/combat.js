// Combat and enemy minds. Every ordinary foe offers a choice: wolves flank,
// archers keep their distance, brutes telegraph a charge you can sidestep,
// wraiths shrug off steel but fear salt, and the Beast paws before it lunges.
import { isWalkable, tileAt } from './world.js';

export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export function enemyAt(state, x, y) {
  return state.enemies.find((e) => e.hp > 0 && e.x === x && e.y === y);
}

export function hurtPlayer(state, amount, source, log) {
  let dmg = amount;
  if (state.bracing) {
    dmg = Math.max(0, dmg - (state.gear.has('shield') ? 4 : 2));
    log(`You brace behind ${state.gear.has('shield') ? 'your shield' : 'your pack'}; ${source} lands for ${dmg}.`);
    if (dmg === 0) state.counterReady = true;
  }
  state.hp -= dmg;
  state.lastHurtBy = source;
  if (state.hp <= 0) { state.hp = 0; state.dead = true; }
  return dmg;
}

export function hurtEnemy(state, enemy, amount, how, log) {
  let dmg = amount;
  if (enemy.ai === 'wraith' && how === 'melee' && !state.gear.has('salt')) {
    dmg = Math.max(1, Math.floor(amount / 2));
    log(`Steel passes half-through the wraith (${dmg}). Salt would bite.`);
  }
  if (enemy.ai === 'wraith' && state.gear.has('salt') && how !== 'stone') dmg += 2;
  enemy.hp -= dmg;
  enemy.awake = true;
  if (enemy.hp <= 0) {
    state.kills += 1;
    state.xp += enemy.xp;
    log(`The ${enemy.name} ${enemy.kind === 'beast' ? 'flees over the ridge, beaten!' : 'goes down.'} (+${enemy.xp} xp)`);
    if (enemy.kind === 'beast') state.objectiveDone = true;
  }
  return dmg;
}

function stepToward(state, e, tx, ty) {
  const options = DIRS
    .map(([dx, dy]) => ({ x: e.x + dx, y: e.y + dy }))
    .filter((p) => isWalkable(tileAt(state.world, p.x, p.y))
      && !(p.x === state.player.x && p.y === state.player.y)
      && !enemyAt(state, p.x, p.y))
    .sort((a, b) => dist(a, { x: tx, y: ty }) - dist(b, { x: tx, y: ty }));
  if (options.length && dist(options[0], { x: tx, y: ty }) < dist(e, { x: tx, y: ty })) {
    e.x = options[0].x; e.y = options[0].y;
    return true;
  }
  return false;
}

function stepAway(state, e) {
  const options = DIRS
    .map(([dx, dy]) => ({ x: e.x + dx, y: e.y + dy }))
    .filter((p) => isWalkable(tileAt(state.world, p.x, p.y)) && !enemyAt(state, p.x, p.y))
    .sort((a, b) => dist(b, state.player) - dist(a, state.player));
  if (options.length && dist(options[0], state.player) > dist(e, state.player)) {
    e.x = options[0].x; e.y = options[0].y;
  }
}

function hasLine(state, e) {
  const dx = Math.sign(state.player.x - e.x), dy = Math.sign(state.player.y - e.y);
  if (dx !== 0 && dy !== 0 && Math.abs(state.player.x - e.x) !== Math.abs(state.player.y - e.y)) return false;
  let x = e.x + dx, y = e.y + dy;
  while (x !== state.player.x || y !== state.player.y) {
    const t = tileAt(state.world, x, y);
    if (t === '#' || t === 'T') return false;
    x += dx; y += dy;
  }
  return true;
}

// One full enemy phase, after the player's action.
export function enemyTurn(state, log) {
  for (const e of state.enemies) {
    if (e.hp <= 0 || state.dead) continue;
    const d = dist(e, state.player);
    if (!e.awake && d <= 7) { e.awake = true; log(`A ${e.name} (${e.glyph}) notices you.`); }
    if (!e.awake || d > 12) continue;
    if (e.cooldown > 0) e.cooldown -= 1;

    // Telegraphs resolve first: standing in the marked line is a choice.
    if (e.telegraph) {
      const t = e.telegraph; e.telegraph = null;
      if (state.player.x === t.x && state.player.y === t.y) {
        const dmg = hurtPlayer(state, e.dmg + 2, `the ${e.name}'s charge`, log);
        log(`The ${e.name} crashes into you for ${dmg}! Sidestepping the pawed ground avoids it.`);
      } else {
        e.x = t.x; e.y = t.y;
        log(`The ${e.name} charges past you and staggers — strike now for bonus damage.`);
        e.staggered = 1;
      }
      continue;
    }
    if (e.staggered) { e.staggered = 0; continue; }

    if (d <= 1) {
      const dmg = hurtPlayer(state, e.dmg, `the ${e.name}`, log);
      if (!state.bracing) log(`The ${e.name} hits you for ${dmg}.`);
      continue;
    }
    if (e.ai === 'archer') {
      if (d <= 6 && hasLine(state, e) && e.cooldown === 0) {
        e.cooldown = 2;
        const dmg = hurtPlayer(state, e.dmg, 'an arrow', log);
        log(`An arrow from the ${e.name} finds you for ${dmg}. Break its line or close fast.`);
      } else if (d < 4) stepAway(state, e);
      else stepToward(state, e, state.player.x, state.player.y);
      continue;
    }
    if ((e.ai === 'brute' || e.ai === 'beast') && d >= 2 && d <= 4 && e.cooldown === 0
        && (e.x === state.player.x || e.y === state.player.y)) {
      e.telegraph = { x: state.player.x, y: state.player.y };
      e.cooldown = 3;
      log(`The ${e.name} paws the ground, eyes on your tile (X). Move, brace, or eat the charge.`);
      continue;
    }
    if (e.ai === 'pack') {
      // Wolves aim for the tile beside you, so a corner is safety and open ground is not.
      const flank = { x: state.player.x + Math.sign(e.x - state.player.x), y: state.player.y };
      if (!stepToward(state, e, flank.x, flank.y)) stepToward(state, e, state.player.x, state.player.y);
      continue;
    }
    if (e.ai === 'wraith' && d <= 5 && state.rng.chance(0.35)) {
      const spots = DIRS.map(([dx, dy]) => ({ x: state.player.x + dx * 2, y: state.player.y + dy * 2 }))
        .filter((p) => isWalkable(tileAt(state.world, p.x, p.y)) && !enemyAt(state, p.x, p.y));
      if (spots.length) { const s = state.rng.pick(spots); e.x = s.x; e.y = s.y; log('The wraith folds through the cold and reappears beside you.'); continue; }
    }
    stepToward(state, e, state.player.x, state.player.y);
  }
}
