// Scripted finger paths for looking at a paper model from the side, on a 600 × 800 sheet.
// They follow what a hand does to a real book page: tap, drag the wrong way, push the page into a hump,
// push on until it comes over the finger, take the edge across.
import type { TimedEvent } from '../src/paper';

/** One straight stroke after another; `ms` is the time each stroke takes. A stroke to the same point is a pause. */
function path(start: [number, number], strokes: [x: number, y: number, ms: number][]): TimedEvent[] {
  const out: TimedEvent[] = [{ t: 0, id: 1, type: 'down', x: start[0], y: start[1] }];
  let [x, y] = start, t = 0;
  for (const [tx, ty, ms] of strokes) {
    const n = Math.max(1, Math.round(ms / 8));
    for (let i = 1; i <= n; i++) out.push({ t: t + (ms * i) / n, id: 1, type: 'move', x: x + ((tx - x) * i) / n, y: y + ((ty - y) * i) / n });
    x = tx; y = ty; t += ms;
  }
  out.push({ t, id: 1, type: 'up', x, y });
  return out;
}

export const scenarios: Record<string, { title: string; events: TimedEvent[] }> = {
  'tap': { title: 'tap in the middle', events: path([300, 400], [[300, 400, 120]]) },
  'away': { title: 'drag away from the spine', events: path([300, 400], [[500, 400, 400]]) },
  'along': { title: 'drag along the spine', events: path([300, 200], [[300, 500, 400]]) },
  'push-return': { title: 'push a little toward the spine, stop, let go', events: path([380, 400], [[350, 400, 300], [350, 400, 300]]) },
  'push-slip-flip': { title: 'push all the way to the spine', events: path([380, 400], [[20, 400, 1500], [20, 400, 200]]) },
  'push-slip-back': { title: 'push until the sheet slips off, then go back', events: path([380, 400], [[140, 400, 1000], [140, 400, 250], [450, 400, 1000]]) },
  'push-from-edge': { title: 'push from near the edge to the spine', events: path([540, 400], [[20, 400, 1500], [20, 400, 200]]) },
  'push-hold-spine': { title: 'push to the spine and keep the finger there', events: path([300, 400], [[25, 400, 1000], [25, 400, 2500]]) },
  'edge-flip': { title: 'take the edge to the spine', events: path([590, 400], [[20, 400, 1200], [20, 400, 200]]) },
  'edge-return': { title: 'take the edge and bring it back', events: path([590, 400], [[400, 400, 500], [590, 400, 500]]) },
  'teleport': { title: 'finger jumps 400 px in one step', events: [{ t: 0, id: 1, type: 'down', x: 380, y: 400 }, { t: 16, id: 1, type: 'move', x: -20, y: 400 }, { t: 316, id: 1, type: 'up', x: -20, y: 400 }] },
};
