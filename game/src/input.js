// Keyboard and mouse input, translated into game actions.
const MOVES = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
  y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1],
};

export function actionForKey(event) {
  const key = event.key;
  if (key === 'N') return { type: 'new-seed' };
  const move = MOVES[key] || MOVES[key.toLowerCase()];
  if (move) return { type: 'move', dx: move[0], dy: move[1], dash: event.shiftKey };
  if (key === '.' || key === '5') return { type: 'wait' };
  if (key === ' ') return { type: 'brace' };
  if (key === 'f' || key === 'F') return { type: 'throw-mode' };
  if (key === 'q' || key === 'Q') return { type: 'potion' };
  if (key === 'e' || key === 'E') return { type: 'interact' };
  if (['1', '2', '3'].includes(key)) return { type: 'perk', index: Number(key) - 1 };
  return null;
}

export function tileFromClick(event, mapEl, mapW, mapH) {
  const rect = mapEl.getBoundingClientRect();
  const x = Math.floor(((event.clientX - rect.left) / rect.width) * mapW);
  const y = Math.floor(((event.clientY - rect.top) / rect.height) * mapH);
  if (x < 0 || y < 0 || x >= mapW || y >= mapH) return null;
  return { x, y };
}
