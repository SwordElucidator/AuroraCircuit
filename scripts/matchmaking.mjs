import { randomInt } from "node:crypto";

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

export function findTimedOutGroup(queue, count, now) {
  if (!queue.some(ticket => now - ticket.since >= 60_000)) return null;
  // Full human matches go through findGroup and its win-rate windows.
  return [...queue].sort((a,b) => a.order-b.order).slice(0,count-1);
}

export function arrangeSeats(group, swap, count = group.length) {
  // P1/P3 play P2/P4. Pair the highest with the lowest for the closest team totals.
  const [a,b,c,d] = group;
  let slots;
  if (count === 2) slots = [a, b ?? null];
  else if (d) slots = [a,b,d,c];
  else {
    const team = [...group];
    // With three humans, draw who partners the CPU. Either side can be the human pair.
    const solo = c ? team.splice(randomInt(3),1)[0] : null;
    slots = [team[0],solo,team[1] ?? null,null];
  }
  return swap ? slots.map((_,i) => slots[i^1]) : slots;
}
