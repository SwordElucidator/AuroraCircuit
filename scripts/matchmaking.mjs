// Integer basis points keep inclusive window boundaries stable.
const windows = [500, 1000, 1500, 2000, 2500];
export const windowAt = waitMs => windows[Math.min(windows.length-1, Math.floor(Math.max(0,waitMs)/15000))];
export function matchScore({wins, losses}) {
  return Math.round(10000 * (wins+2) / (wins+losses+4));
}

// For each allowed window, consider only players who have waited long enough
// to accept it. The tightest group including any one player is contiguous here.
export function findGroup(queue, count, now) {
  if (queue.length < count) return null;
  const sorted = [...queue].sort((a,b) => a.score-b.score || a.order-b.order);
  let best, oldest = Infinity, spread = Infinity;
  for (const limit of windows) {
    const eligible = sorted.filter(p => windowAt(now-p.since) >= limit);
    for (let i=0; i+count<=eligible.length; i++) {
      const gap = eligible[i+count-1].score - eligible[i].score;
      if (gap > limit) continue;
      const group = eligible.slice(i,i+count);
      const first = Math.min(...group.map(p => p.order));
      if (first < oldest || (first === oldest && gap < spread)) {
        best = group; oldest = first; spread = gap;
      }
    }
  }
  return best || null;
}

export function arrangeSeats(group, swap) {
  // P1/P3 play P2/P4. Pair the highest with the lowest for the closest team totals.
  const [a,b,c,d] = group;
  const slots = d ? [a,b,d,c] : [a,b];
  return swap ? slots.map((_,i) => slots[i^1]) : slots;
}
