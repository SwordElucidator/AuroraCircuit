// Keep travel analog. A second flick requires the thumb to pass through neutral.
export class TouchStick {
  constructor() {
    this.x = this.z = 0;
    this.pointer = null;
    this.sector = null;
    this.taps = [];
  }
  move(id, x, z) {
    if (this.pointer !== id) return;
    const radius = Math.hypot(x,z);
    const strength = Math.max(0, Math.min(1, (radius - .20) / .80));
    this.x = radius ? x / radius * strength : 0;
    this.z = radius ? z / radius * strength : 0;
    if (radius <= .30) this.sector = null;
    if (radius < .55) return;
    const sector = (Math.round(Math.atan2(z,x) * 4 / Math.PI) + 8) % 8;
    // A single coalesced move may traverse the center from back to front.
    if (this.sector === null || this.sector === 6 && sector === 2) {
      this.taps.push({id:"pad"+sector, x:x/radius, z:z/radius});
    }
    this.sector = sector;
  }
  release(id) {
    if (this.pointer !== id) return;
    this.pointer = this.sector = null;
    this.x = this.z = 0;
  }
}

export function bindTouchStick(element, controls) {
  const thumb = element.firstElementChild;
  function move(e) {
    const stick = controls.touchStick;
    if (stick.pointer !== e.pointerId) return;
    const box = element.getBoundingClientRect();
    const x = (e.clientX-box.left-box.width/2)/(box.width/2);
    const z = (box.top+box.height/2-e.clientY)/(box.height/2);
    stick.move(e.pointerId,x,z);
    const limit = Math.max(1,Math.hypot(x,z));
    const travel = (box.width-thumb.offsetWidth)/2;
    thumb.style.transform = `translate(${x/limit*travel}px,${-z/limit*travel}px)`;
  }
  controls.resetStickView = () => { thumb.style.transform = ""; };
  element.onpointerdown = e => {
    e.preventDefault();
    if (controls.touchStick.pointer !== null) return;
    element.setPointerCapture(e.pointerId);
    controls.touchStick.pointer = e.pointerId;
    move(e);
  };
  element.onpointermove = move;
  element.onpointerup = element.onpointercancel = element.onlostpointercapture = e => {
    if (controls.touchStick.pointer !== e.pointerId) return;
    controls.touchStick.release(e.pointerId);
    controls.resetStickView();
  };
}
