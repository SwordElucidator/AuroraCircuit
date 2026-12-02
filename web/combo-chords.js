// The three bits refer to logical actions, independent of key codes and pad layout.
export const chordKeys=["main_shot","melee","jump"];
export const chordActions=["","main_shot","melee","sub_shot","jump","special_shot","special_melee","awaken"];
export const chordWindow=2;
export const boostTapWindow=21;
export const chordLabels={sub_shot:"A+B",special_shot:"A+C",special_melee:"B+C",awaken:"A+B+C"};
export const consumesMain = input => input?.chord>1 && !input.held?.main_shot &&
  input.press?.some(key=>key==="sub_shot" || key==="special_shot" || key==="awaken");

export class ChordButtons {
  constructor() {
    this.down=0;
    this.used=0;
    this.at=[-Infinity,-Infinity,-Infinity];
    this.pair=0;
    this.prefix=0;
    this.lastSoloJump=-Infinity;
    this.dashTap=false;
  }
  sample(mask,frame,axis,out) {
    const changed=this.down^mask, fresh=changed&mask, lifted=changed&this.down;
    if (lifted&4) {
      this.lastSoloJump=(this.used&4) || this.dashTap ? -Infinity : this.at[2];
      this.dashTap=false;
    }
    if (fresh&4) this.dashTap=mask===4 && frame-this.lastSoloJump<=boostTapWindow;
    if ((lifted&1) && !(this.used&1)) {
      out.releaseShot=true;
      out.primaryTaps=(out.primaryTaps ?? 0)+1;
    }
    if (lifted & out.previous) out.previous=0;
    if (lifted & this.prefix) this.prefix=0;
    if (lifted&this.pair) this.pair=0;
    for (const bits of out.pending.keys()) if (bits&lifted) out.pending.delete(bits);
    this.used &= mask;
    this.down=mask;
    if (!fresh) return;
    let recent=0;
    for (let i=0;i<3;i++) {
      const bit=1<<i;
      if (fresh&bit) this.at[i]=frame;
      if ((mask&bit) && frame-this.at[i]<=chordWindow) recent|=bit;
    }
    // Holding the second jump sustains BD. Later A, B or A+B belong to the
    // new attack. A fresh C pressed with an attack still forms its chord.
    if (this.dashTap && frame>this.at[2]) recent &= ~4;
    let chord=recent & ~this.used;
    if (recent===7 && this.pair && (fresh & ~this.pair)) chord=7;
    if (chordLabels[chordActions[chord]]) {
      // Replace prefixes collected in this very sample too, including A+B
      // followed by C between two simulation ticks.
      for (const [bits,index] of out.pending) {
        if ((bits&chord)!==bits) continue;
        out.press[index]=null;
        out.pending.delete(bits);
      }
      out.from=out.previous && (chord & out.previous)===out.previous ? out.previous : 0;
      out.remaining=Math.max(0,chordWindow-(frame-Math.min(...this.at.filter((_,i)=>chord&(1<<i)))));
      this.prefix=chord;
      this.used|=chord;
      this.pair=chord===7 ? 0 : chord;
      out.chord=chord;
      out.pending.set(chord,out.press.length);
      out.press.push(chordActions[chord]);
      out.axis=axis;
    } else {
      for (let i=0;i<3;i++) if(fresh&(1<<i)) {
        out.pending.set(1<<i,out.press.length);
        out.press.push(chordKeys[i]);
      }
      if (fresh===1 || fresh===2 || fresh===4) {
        this.prefix=out.chord=fresh;
        out.remaining=chordWindow;
      }
    }
  }
}

// A single or a two-button prefix starts on its own input tick. During the
// overlap window only that seat's unspent startup or take-off can be replaced.
// Hits, spent attacks and other players' clocks never participate in the swap.
const locomotionScalars=["ground","mobility","motionFrame","steerRate","bdAttackReadyAt","bdStepReadyAt","coastBrakeScale","inertiaLanding","airDash","hot","thrust","bank"];
const vectors=["pos","vel","impulse","face"];
export function prepareChord(a,c,world) {
  const now=world.inputFrame, mask=c.chord, action=chordActions[mask];
  const valid=!!action && c.press?.includes(action);
  let prefix=a.chordPrefix;
  const interrupted=a.dead || a.down || a.stun || a.stop;
  if (prefix && (interrupted || a.hp!==prefix.hp || a.reactionAt!==prefix.reaction ||
      (a.mobility!==prefix.mobility && ["step","shield"].includes(a.mobility)))) {
    a.chordPrefix=prefix=null;
  }
  if (prefix) {
    const upgrading=valid && c.chordFrom===prefix.mask && (mask&prefix.mask)===prefix.mask &&
      now<=prefix.until;
    if (upgrading) {
      const old=chordActions[prefix.mask];
      if (a.queue.get(old)===prefix.frame) a.queue.delete(old);
      if (prefix.branch && a.bufferedBranch===prefix.branch) a.bufferedBranch=prefix.previousBranch;
      const started=prefix.move && a.move===prefix.move && !a.moveSpent;
      if (started || prefix.jumpSpent) {
        if (started) {
          a.move=null;
          a.frame=0;
          a.bufferedBranch=null;
        }
        for (const k of locomotionScalars) a[k]=prefix[k];
        for (const k of vectors) a[k].copy(prefix[k]);
        a.boost=Math.min(a.def.boost_max,a.boost+prefix.jumpSpent);
      }
      if (started && prefix.wake && a.trackEpoch===a.wakeEndEpoch) {
        // An otherwise untouched get-up retains only the ticks still owed.
        a.wake=Math.max(0,prefix.wake-(world.frame-prefix.frame));
      }
      if (prefix.mask===4) {
        if (prefix.dashParent && !a.move) a.move=prefix.dashParent;
        if (a.queue.get("boost")===prefix.frame) a.queue.delete("boost");
        a.lastJump=prefix.lastJump;
        a.jumpControlsBD=prefix.jumpControlsBD;
        a.jumpTapSpend=prefix.jumpTapSpend;
        a.dashPrepaid=prefix.dashPrepaid;
      }
      a.chordPrefix=null;
    } else if (now>=prefix.until || valid) {
      a.chordPrefix=null;
      if (prefix.launch) a.chordLaunch=prefix;
    }
  }
  if (!valid || mask===1 || mask===7 || interrupted || c.chordWait===0) return;
  const next={mask,frame:world.frame,until:now+Math.min(chordWindow,c.chordWait ?? chordWindow),
    hp:a.hp,reaction:a.reactionAt,lastJump:a.lastJump,jumpSpent:0,wake:a.wake,
    jumpControlsBD:a.jumpControlsBD,jumpTapSpend:a.jumpTapSpend,dashPrepaid:a.dashPrepaid,
    previousBranch:a.bufferedBranch};
  for (const k of locomotionScalars) next[k]=a[k];
  for (const k of vectors) next[k]=a[k].clone();
  a.chordPrefix=next;
}
