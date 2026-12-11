// World generation: a seeded mountain pass of nine connected regions (3x3),
// one quest chosen by the seed, a true clue, and gear that gates the dangers.
import { makeRng } from './random.js';

export const MAP_W = 72;
export const MAP_H = 42;
export const REGION_W = 24;
export const REGION_H = 14;

export const QUESTS = {
  relic: {
    title: 'Recover the Sun Relic',
    goal: 'Take the Sun Relic (*) from the far shrine and carry it back to the trailhead shrine (S).',
    done: 'The relic is home. The pass lets go of your sleeve.',
  },
  curse: {
    title: 'Break the Hollow Curse',
    goal: 'Touch the curse stone (*) with grave-salt in your pack, then return to the trailhead shrine (S).',
    done: 'The curse breaks like ice on a boot. The pass breathes again.',
  },
  beast: {
    title: 'Drive Out the Pass Beast',
    goal: 'Find the great beast (B) in the far region and drive it from the pass, then return to the trailhead shrine (S).',
    done: 'The beast is gone over the ridge. Bells ring at the trailhead.',
  },
};

const REGION_NAMES = [
  ['White Shoulder', 'The Frozen Stair', 'Crown of Bells'],
  ['Pine Hollow', 'The Sunless Cut', 'Thorn Chapel'],
  ['Trailhead Meadow', 'Goatwater Ford', 'Emberwood'],
];
const BIOMES = [
  ['ice', 'ice', 'summit'],
  ['forest', 'cave', 'thorn'],
  ['meadow', 'stream', 'forest'],
];

export const GEAR = {
  lantern: { glyph: '(', name: 'storm lantern', use: 'lights the Sunless Cut' },
  crampons: { glyph: 'v', name: 'iron crampons', use: 'grip on ice; no sliding' },
  rope: { glyph: '&', name: 'climbing rope', use: 'cross scree and chasms safely' },
  salt: { glyph: '%', name: 'grave-salt', use: 'hurts wraiths; breaks the curse' },
  shield: { glyph: ')', name: 'oaken shield', use: 'brace blocks far more' },
  boots: { glyph: 'u', name: 'wind boots', use: '+1 stamina, dash costs less' },
};

const ENEMY_KINDS = {
  wolf: { glyph: 'w', name: 'pass wolf', hp: 6, dmg: 2, xp: 2, ai: 'pack' },
  archer: { glyph: 'a', name: 'ridge archer', hp: 5, dmg: 2, xp: 3, ai: 'archer' },
  brute: { glyph: 'O', name: 'stone brute', hp: 14, dmg: 4, xp: 5, ai: 'brute' },
  wraith: { glyph: 'W', name: 'hollow wraith', hp: 8, dmg: 3, xp: 4, ai: 'wraith' },
  goat: { glyph: 'g', name: 'mad goat', hp: 4, dmg: 1, xp: 1, ai: 'goat' },
  beast: { glyph: 'B', name: 'the Pass Beast', hp: 30, dmg: 5, xp: 12, ai: 'beast' },
};

export function regionAt(x, y) {
  const col = Math.min(2, Math.floor(x / REGION_W));
  const row = Math.min(2, Math.floor(y / REGION_H));
  return row * 3 + col;
}
export function regionName(i) {
  return REGION_NAMES[Math.floor(i / 3)][i % 3];
}
export function regionBiome(i) {
  return BIOMES[Math.floor(i / 3)][i % 3];
}

function idx(x, y) { return y * MAP_W + x; }

export function generateWorld(seedText) {
  const rng = makeRng(seedText);
  const tiles = new Array(MAP_W * MAP_H).fill('.');
  const questKind = rng.pick(Object.keys(QUESTS));

  // Region borders are mountain walls; each shared border gets one pass gap,
  // so all nine regions connect and backtracking is a real route choice.
  const passes = [];
  for (const bx of [REGION_W, REGION_W * 2]) {
    for (let row = 0; row < 3; row++) {
      const gy = row * REGION_H + rng.int(3, REGION_H - 4);
      passes.push({ x: bx, y: gy });
      for (let y = row * REGION_H; y < (row + 1) * REGION_H; y++) tiles[idx(bx, y)] = '#';
      tiles[idx(bx, gy)] = '+'; tiles[idx(bx, gy + 1)] = '+';
    }
  }
  for (const by of [REGION_H, REGION_H * 2]) {
    for (let col = 0; col < 3; col++) {
      const gx = col * REGION_W + rng.int(3, REGION_W - 4);
      passes.push({ x: gx, y: by });
      for (let x = col * REGION_W; x < (col + 1) * REGION_W; x++) tiles[idx(x, by)] = '#';
      tiles[idx(gx, by)] = '+'; tiles[idx(gx + 1, by)] = '+';
    }
  }
  for (let x = 0; x < MAP_W; x++) { tiles[idx(x, 0)] = '#'; tiles[idx(x, MAP_H - 1)] = '#'; }
  for (let y = 0; y < MAP_H; y++) { tiles[idx(0, y)] = '#'; tiles[idx(MAP_W - 1, y)] = '#'; }

  const reserved = new Set();
  const reserve = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) reserved.add(idx(x + dx, y + dy)); };
  const freeSpot = (region) => {
    const col = region % 3, row = Math.floor(region / 3);
    for (let tries = 0; tries < 300; tries++) {
      const x = col * REGION_W + rng.int(2, REGION_W - 3);
      const y = row * REGION_H + rng.int(2, REGION_H - 3);
      if (tiles[idx(x, y)] === '.' && !reserved.has(idx(x, y))) { reserve(x, y); return { x, y }; }
    }
    return { x: col * REGION_W + 12, y: row * REGION_H + 7 };
  };

  const start = { x: 4, y: MAP_H - 5 };
  reserve(start.x, start.y);
  const shrine = { x: 3, y: MAP_H - 4 };
  reserve(shrine.x, shrine.y);
  const goalSpot = freeSpot(2);
  const clueSpot = freeSpot(7);
  const hermitSpot = freeSpot(7);

  // Gear is placed on the way out, each piece answering a later danger.
  // Salt sits in the dark cave it protects you in; crampons wait in Emberwood
  // before the ice rows; the shield is earned in Pine Hollow.
  const gearPlan = [
    ['lantern', 7], ['crampons', 8], ['salt', 4], ['rope', 5], ['shield', 3], ['boots', 1],
  ];
  const items = [];
  for (const [kind, region] of gearPlan) {
    const s = freeSpot(region);
    items.push({ ...s, kind: 'gear', gear: kind, glyph: GEAR[kind].glyph, name: GEAR[kind].name });
  }
  for (let region = 0; region < 9; region++) {
    const p = freeSpot(region);
    items.push({ ...p, kind: 'potion', glyph: '!', name: 'trail tonic' });
    const s = freeSpot(region);
    items.push({ ...s, kind: 'stones', glyph: 'o', name: 'throwing stones' });
  }

  // Biome dressing: the terrain itself is the tactical board.
  const dressing = {
    meadow: [[',', 26], ['T', 8]],
    stream: [['~', 34], ['T', 10], [',', 14]],
    forest: [['T', 44], [',', 16]],
    cave: [[':', 90], ['#', 22]],
    thorn: [['*', 40], ['T', 14], [',', 12]],
    ice: [['=', 64], ['^', 12], [',', 10]],
    summit: [['=', 40], ['^', 26], [',', 12]],
  };
  for (let region = 0; region < 9; region++) {
    const col = region % 3, row = Math.floor(region / 3);
    for (const [glyph, count] of dressing[regionBiome(region)]) {
      for (let i = 0; i < count; i++) {
        const x = col * REGION_W + rng.int(1, REGION_W - 2);
        const y = row * REGION_H + rng.int(1, REGION_H - 2);
        if (tiles[idx(x, y)] === '.' && !reserved.has(idx(x, y))) tiles[idx(x, y)] = glyph;
      }
    }
  }
  tiles[idx(shrine.x, shrine.y)] = 'S';
  tiles[idx(clueSpot.x, clueSpot.y)] = '?';

  // Enemies scale with distance from the trailhead; kinds teach one lesson each.
  const enemies = [];
  const kindByBiome = {
    meadow: ['goat'], stream: ['wolf', 'goat'], forest: ['wolf', 'archer'],
    cave: ['wraith', 'wolf'], thorn: ['archer', 'wolf'], ice: ['wolf', 'brute'],
    summit: ['brute', 'archer', 'wraith'],
  };
  let nextId = 1;
  for (let region = 0; region < 9; region++) {
    if (region === 6) continue;
    const dist = Math.abs((region % 3) - 0) + Math.abs(Math.floor(region / 3) - 2);
    const count = 2 + dist;
    for (let i = 0; i < count; i++) {
      const s = freeSpot(region);
      const kind = rng.pick(kindByBiome[regionBiome(region)]);
      const base = ENEMY_KINDS[kind];
      enemies.push({ id: nextId++, ...s, kind, glyph: base.glyph, name: base.name,
        hp: base.hp + dist, maxHp: base.hp + dist, dmg: base.dmg, xp: base.xp, ai: base.ai,
        awake: false, telegraph: null, cooldown: 0 });
    }
  }
  if (questKind === 'beast') {
    const base = ENEMY_KINDS.beast;
    enemies.push({ id: nextId++, x: goalSpot.x, y: goalSpot.y, kind: 'beast', glyph: 'B',
      name: base.name, hp: base.hp, maxHp: base.hp, dmg: base.dmg, xp: base.xp,
      ai: 'beast', awake: false, telegraph: null, cooldown: 0 });
  }

  const clueByQuest = {
    relic: `The hermit's stone is true: the Sun Relic rests in ${regionName(2)}, and the wolves fear a thrown stone more than a sword. Carry it home; the pass will not let you leave the way you came.`,
    curse: `The hermit's stone is true: the curse stone waits in ${regionName(2)}. Grave-salt (find it in ${regionName(4)}) breaks it; bare hands only feed it. Then run home — the pass changes behind you.`,
    beast: `The hermit's stone is true: the Pass Beast lairs in ${regionName(2)}. Brace (Space) when it paws the ground, strike from high ground (^), and never fight it on ice without crampons.`,
  };

  return {
    seed: String(seedText), rng, tiles, passes, start, shrine, goalSpot,
    clueSpot, hermitSpot, items, enemies, questKind,
    quest: QUESTS[questKind], clue: clueByQuest[questKind],
  };
}

export function tileAt(world, x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return '#';
  return world.tiles[idx(x, y)];
}
export function setTile(world, x, y, glyph) { world.tiles[idx(x, y)] = glyph; }
export function isWalkable(glyph) { return glyph !== '#' && glyph !== 'T' && glyph !== '~'; }
