// Rendering: the whole nine-region pass as coloured ASCII, readable at a
// glance, with quest, gear and log beside it. No images, no network.
import { MAP_H, MAP_W, regionAt, regionBiome, regionName, tileAt } from './world.js';
import { enemyAt } from './combat.js';

const COLORS = {
  '#': '#5b6b82', '.': '#8fa37a', ',': '#b09a6a', T: '#3f7d4e', '~': '#4a90c4',
  '=': '#bfe6f2', '^': '#e8e2d0', '*': '#c45a7a', ':': '#4a4a63', '+': '#e0c080',
  S: '#ffd75e', '?': '#7ee8d8', '@': '#ffffff', X: '#ff5544',
  w: '#c8b090', a: '#e08a4a', O: '#a8a8b8', W: '#b8a8e8', g: '#d8c8a8', B: '#ff7755',
  '!': '#ff6b9a', o: '#c8c8c8', '(': '#ffe28a', v: '#a8d8ea', '&': '#d8a86a',
  '%': '#f2f2f2', ')': '#c89858', u: '#8ae8c8',
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const span = (glyph, dim) =>
  `<span style="color:${COLORS[glyph] || '#d8d8d8'}${dim ? ';opacity:.34' : ''}">${esc(glyph)}</span>`;

export function renderMap(state) {
  const itemAt = new Map(state.world.items.map((i) => [`${i.x},${i.y}`, i]));
  const rows = [];
  for (let y = 0; y < MAP_H; y++) {
    let row = '';
    for (let x = 0; x < MAP_W; x++) {
      const key = `${x},${y}`;
      const seen = state.seen.has(key);
      const inCave = regionBiome(regionAt(x, y)) === 'cave' && !state.gear.has('lantern');
      const near = Math.max(Math.abs(x - state.player.x), Math.abs(y - state.player.y)) <= 3;
      if (x === state.player.x && y === state.player.y) { row += span('@'); continue; }
      const foe = enemyAt(state, x, y);
      const telegraphed = state.enemies.some((e) => e.hp > 0 && e.telegraph && e.telegraph.x === x && e.telegraph.y === y);
      if (telegraphed) { row += span('X'); continue; }
      if (inCave && !near && regionAt(state.player.x, state.player.y) === regionAt(x, y)) { row += span(':', true); continue; }
      if (!seen) { row += span(tileAt(state.world, x, y) === '#' ? '#' : '.', true); continue; }
      if (foe) { row += span(foe.glyph); continue; }
      if (x === state.world.hermitSpot.x && y === state.world.hermitSpot.y && !state.returnChanged) { row += span('H'); continue; }
      if (!state.objectiveDone && state.world.questKind !== 'beast'
          && x === state.world.goalSpot.x && y === state.world.goalSpot.y) { row += span('*'); continue; }
      const item = itemAt.get(key);
      row += span(item ? item.glyph : tileAt(state.world, x, y));
    }
    rows.push(row);
  }
  return rows.join('\n');
}

function bar(value, max, glyph, color) {
  const filled = Math.max(0, Math.round((value / max) * 12));
  return `<span style="color:${color}">${glyph.repeat(filled)}</span><span style="opacity:.3">${glyph.repeat(12 - filled)}</span> ${value}/${max}`;
}

export function renderSide(state) {
  const region = regionAt(state.player.x, state.player.y);
  const gear = [...state.gear].length
    ? [...state.gear].map((g) => state.gearNames[g]).join(', ')
    : 'bare pack — gear in the pass gates its dangers';
  const phase = state.dead ? 'THE RUN ENDS'
    : state.won ? 'THE PASS IS CROSSED'
    : state.objectiveDone ? 'RETURN — the pass has changed' : 'OUTWARD';
  return `
    <h1>WHEN THE MOUNTAIN CALLS</h1>
    <p class="sub">An ASCII roguelike · seed <b>${esc(state.world.seed)}</b> · turn ${state.turn}</p>
    <p class="region">${regionName(region)} <span>(${regionBiome(region)})</span></p>
    <p>HP ${bar(state.hp, state.maxHp, '♥', '#ff6b7a')}<br>
       Stamina ${bar(state.stamina, state.maxStamina, '◆', '#ffd75e')}<br>
       Level ${state.level} · xp ${state.xp} · kills ${state.kills}</p>
    <h2>Quest — ${esc(state.world.quest.title)}</h2>
    <p>${esc(state.world.quest.goal)}</p>
    <p class="phase">${phase}</p>
    <h2>Pack</h2>
    <p>${esc(gear)}<br>tonics (!) ${state.potions} · stones (o) ${state.stones}${state.hasRelic ? '<br><b>Carrying the Sun Relic *</b>' : ''}</p>
    <h2>${state.clueRead ? 'The true clue' : 'Clue'}</h2>
    <p>${state.clueRead ? esc(state.world.clue) : 'A hermit (H) and a standing stone (?) wait in Goatwater Ford. Their clue is always true.'}</p>
    <h2>Log</h2>
    <div class="log">${state.log.slice(-9).map((l) => `<p>${esc(l)}</p>`).join('')}</div>
    <h2>Keys</h2>
    <p class="keys">Move <b>arrows / WASD / hjkl</b> (bump to fight) · <b>.</b> wait ·
    <b>Space</b> brace · <b>Shift+move</b> dash · <b>f</b> throw stone (aim with move key) ·
    <b>q</b> drink tonic · <b>e</b> read / talk · <b>Shift+N</b> new seed · click a tile to step toward it</p>
    <p class="legend">@ you · S shrine · + pass · ^ high ground (+dmg) · = ice (slides) ·
    * thorn / objective · : dark cave · T pine (cover) · ~ stream · X charge landing</p>`;
}

export function renderOverlay(state) {
  if (state.screen === 'title') {
    return `<div class="overlay"><div class="card">
      <h1>WHEN THE MOUNTAIN CALLS</h1>
      <p>Nine regions. One seed, one quest. Gear gates the danger,<br>
      the clue is true, and the way back is not the way you came.</p>
      <p class="quest">${esc(state.world.quest.title)} — ${esc(state.world.quest.goal)}</p>
      <p>Seed <input id="seed" value="${esc(state.world.seed)}" size="10">
      <button id="start">Cross the pass</button></p>
      <p class="keys">Arrows/WASD move &amp; fight · Space brace · Shift+move dash ·
      f throw stone · q tonic · e read clue</p>
      <p class="credit">Original ASCII art drawn in code; no asset packs used.</p>
    </div></div>`;
  }
  if (state.screen === 'over') {
    const won = state.won;
    return `<div class="overlay"><div class="card">
      <h1>${won ? 'THE PASS LETS YOU GO' : 'THE MOUNTAIN KEEPS YOU'}</h1>
      <p>${won ? esc(state.world.quest.done)
        : `Death ends the run: ${esc(state.lastHurtBy || 'the mountain')} finished what the pass began.`}</p>
      <p>Quest: ${esc(state.world.quest.title)} · seed ${esc(state.world.seed)}<br>
      Turns ${state.turn} · kills ${state.kills} · level ${state.level} ·
      regions visited ${state.visited.size}/9 · gear found ${state.gear.size}/6</p>
      <p><button id="again">New run (new seed)</button>
      <button id="retry">Retry this seed</button></p>
    </div></div>`;
  }
  if (state.screen === 'levelup') {
    return `<div class="overlay"><div class="card">
      <h1>LEVEL ${state.level}</h1><p>The mountain teaches. Choose:</p>
      <p><button data-perk="hp">1 · +6 max HP and heal 6</button></p>
      <p><button data-perk="dmg">2 · +1 sword damage</button></p>
      <p><button data-perk="stam">3 · +2 max stamina</button></p>
    </div></div>`;
  }
  return '';
}
