import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { arrangeSeats, findGroup, findTimedOutGroup, matchScore, windowAt } from "../scripts/matchmaking.mjs";
import { MatchRecords } from "../scripts/match-records.mjs";

const ticket = (score,order,since=0) => ({score,order,since});
test("win rate is mode specific and a small sample stays near the new-player estimate", () => {
  assert.equal(matchScore({wins:0,losses:0}),5000);
  assert.equal(matchScore({wins:1,losses:0}),6000);
  assert.ok(matchScore({wins:90,losses:10})>8500);
});
test("oldest eligible player gets the closest win rate; limits widen only as both players wait", () => {
  const queue = [ticket(2000,0),ticket(5000,1),ticket(5500,2),ticket(5100,3)];
  assert.deepEqual(findGroup(queue,2,0),[queue[1],queue[3]]);
  const waiting = [ticket(4500,0),ticket(5500,1,15000)];
  assert.equal(findGroup(waiting,2,29999),null);
  assert.deepEqual(findGroup(waiting,2,30000),waiting);
  assert.equal(windowAt(1000000),2500);
  assert.equal(findGroup([ticket(4999,0),ticket(7500,1)],2,1000000),null);
});
test("a four-seat group can skip a newly queued player with a narrower window and minimize team gap", () => {
  const queue = [ticket(3000,0),ticket(3400,1),ticket(3900,2),ticket(4000,3),ticket(3500,4,30000)];
  const group = findGroup(queue,4,30000);
  assert.deepEqual(group,queue.slice(0,4));
  for (const flip of [false,true]) {
    const slots = arrangeSeats(group,flip);
    const gap = Math.abs(slots[0].score+slots[2].score-slots[1].score-slots[3].score);
    assert.equal(gap,300);
  }
});
test("team results and draws persist across reopen, with independent duel and team records", t => {
  const directory = mkdtempSync(join(tmpdir(),"af-winrates-")), file = join(directory,"records.sqlite");
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const records = new MatchRecords(file);
  records.finish(["a","b"],0); records.finish(["a","b"],-1);
  records.finish(["a","b","c","d"],1); records.close();
  const next = new MatchRecords(file);
  try {
    assert.deepEqual({...next.get("a",2)},{wins:1,losses:0,draws:1});
    for (const id of ["a","c"]) assert.deepEqual({...next.get(id,4)},{wins:0,losses:1,draws:0});
    for (const id of ["b","d"]) assert.deepEqual({...next.get(id,4)},{wins:1,losses:0,draws:0});
    assert.equal(next.get("c",2).losses,0);
  } finally { next.close(); }
});

test("AI fills vacancies at one minute, preserving queue age and grouping humans on the same team", () => {
  const a=ticket(5000,0), b=ticket(3000,1,58_000), c=ticket(8500,2,59_000);
  assert.equal(findTimedOutGroup([a],2,59_999),null);
  assert.equal(findTimedOutGroup([],4,60_000),null);
  for (const count of [2,4]) for (let humans=1;humans<count;humans++) {
    const waiting=[a,b,c].slice(0,humans);
    const group=findTimedOutGroup([...waiting].reverse(),count,60_000);
    assert.deepEqual(group,waiting);
    for (const swap of [false,true]) {
      const seats=arrangeSeats(group,swap,count);
      assert.equal(seats.length,count);
      assert.deepEqual(new Set(seats.filter(Boolean)),new Set(waiting));
      const teams=[0,1].map(team=>seats.filter((p,i)=>p && i%2===team).length);
      assert.deepEqual(teams.sort(),humans===3 ? [1,2] : [0,humans]);
    }
  }
});
