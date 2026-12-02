// The portrait stops the combat clock. Stick flicks and button edges still use
// physical 60 Hz timestamps, independently for each occupied seat.
import {boostTapWindow} from "./combo-chords.js";
import {directionGesture} from "./locomotion.js";

const movement=["jump","shield","step","boost"];
export class BurstInput {
  constructor(a,input,frame) {
    this.held=input?.held || {};
    this.lastStick=a.lastStick && {...a.lastStick,frame:a.lastStick.frame-frame};
    this.lastJump=a.lastJump-frame;
    this.move=null;
    this.switchLock=false;
    this.awaken=false;
  }
  sample(input={},time) {
    const held=input.held || {};
    const fresh=k=>input.press?.includes(k) || (held[k] && !this.held[k]);
    if (fresh("lock")) {
      this.switchLock=!this.switchLock;
      this.view=input.lockView;
    }
    if (fresh("awaken")) {
      this.awaken=true;
      this.move=null;
    }
    for(const tap of input.directionTaps || []) {
      const key=directionGesture(this.lastStick,tap,time);
      if (key) this.move={key,x:tap.x,z:tap.z};
      this.lastStick=key ? null : {id:tap.id,frame:time};
    }
    for(const key of movement) if(fresh(key)) {
      const doubleJump=key==="jump" && time-this.lastJump<=boostTapWindow;
      this.move={key:doubleJump?"boost":key,x:input.x || 0,z:input.z || 0,doubleJump};
      if(key==="jump") this.lastJump=doubleJump?-Infinity:time;
    }
    this.held=held;
  }
  resume(a,input,time,wasCaster) {
    this.sample(input,time);
    const press=(input.press || []).filter(k=>!movement.includes(k) && k!=="lock" && k!=="awaken");
    if(this.switchLock) press.push("lock");
    if((this.awaken && !wasCaster) || input.press?.includes("awaken")) press.push("awaken");
    if(this.move) press.push(this.move.key);
    // readInput handles attacks, hitstun, energy and protection on the live clock.
    // We've already interpreted the physical movement edges and double taps.
    for(const k of [...movement,"lock"]) a.held[k]=!!input.held?.[k];
    a.lastJump=-Infinity;
    a.lastStick=null;
    return {...input,press,directionTaps:[],lockView:this.view};
  }
  restoreGesture(a,time,frame) {
    a.lastStick=this.lastStick && {...this.lastStick,frame:frame-(time-this.lastStick.frame)};
    a.lastJump=frame-(time-this.lastJump);
    if(this.move?.doubleJump) a.jumpControlsBD=!!this.held.jump;
  }
}
