export function randomFighterPools(roster) {
  const pools = new Map();
  for (const cost of [0, 2000, 2500, 3000]) {
    const fighters = Object.keys(roster).filter(id => !cost || roster[id].cost === cost);
    if (fighters.length) pools.set(cost ? "random-" + cost : "random", {
      label: cost ? "随机 " + cost : "随机", fighters,
    });
  }
  return pools;
}

export function resolveFighter(choice, pools) {
  const pool = pools.get(choice);
  return pool ? pool.fighters[Math.floor(Math.random() * pool.fighters.length)] : choice;
}
