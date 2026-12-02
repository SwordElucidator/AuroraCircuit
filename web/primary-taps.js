// Keep distinct physical trigger releases behind a primary already in progress.
// Store the series in the action queue so a hit, shield or reset discards it too.
const seriesKey="primarySeries";
export function discardPrimarySeries(a) {
  if (a.queue.delete(seriesKey)) a.queue.delete("main_shot");
}
export function appendPrimaryTaps(a,count,frame) {
  let series=a.queue.get(seriesKey);
  const queued=a.queue.has("main_shot");
  if (!series && (a.move && a.move.move_id!=="main_shot" ||
      !a.move && !queued && count===1)) return false;
  const stock=a.kit.main_shot.ammo_max ? a.ammo.main_shot.n : Infinity;
  const unpaid=a.move?.move_id==="main_shot" && !a.moveSpent ? 1 : 0;
  const limit=Math.min(3,stock)-unpaid;
  if (limit<=0) return true;
  if (!series) {
    series={axes:[],since:frame};
    if (queued) series.axes.push((a.queuedAxes.get("main_shot") ?? a.axis).clone());
    a.queue.set(seriesKey,series);
  }
  for(let i=0;i<count && series.axes.length<limit;i++) series.axes.push(a.axis.clone());
  return true;
}
export function preparePrimaryTap(a,frame) {
  const series=a.queue.get(seriesKey);
  if (!series) return;
  series.since??=frame;
  const m=a.kit.main_shot;
  // One weapon cycle per pending tap. Never carry an empty trigger into reload.
  const cycle=Math.max(m.startup_ticks+m.active_ticks+m.recovery_ticks,m.cooldown_ticks);
  if (m.ammo_max && !a.ammo.main_shot.n || frame-series.since>cycle+15 || a.hot) {
    discardPrimarySeries(a);
    return;
  }
  if (!a.queue.has("main_shot")) a.queue.set("main_shot",frame);
  a.queuedAxes.set("main_shot",series.axes[0]);
}
export function consumePrimaryTap(a,move) {
  const series=a.queue.get(seriesKey);
  if (!series) return;
  if (move.move_id!=="main_shot" || move.supportShot) {
    discardPrimarySeries(a);
    return;
  }
  series.axes.shift();
  if (!series.axes.length) a.queue.delete(seriesKey);
  else series.since=null;
}
export {seriesKey as primarySeriesKey};
