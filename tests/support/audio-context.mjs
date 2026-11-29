// A deterministic WebAudio clock shared by scheduling tests and the headless dispatch benchmark.
import assert from "node:assert/strict";

class Param {
  value = 1;
  constructor(trace) { if (trace) this.events = []; }
  cancelScheduledValues(time) { this.events?.push(["cancel", time]); }
  setTargetAtTime(value, time, constant) { this.events?.push(["target", value, time, constant]); }
  setValueAtTime(value, time) { this.value = value; this.events?.push(["set", value, time]); }
  linearRampToValueAtTime(value, time) { this.events?.push(["ramp", value, time]); }
}
class Node {
  outputs = new Set();
  connect(node) { assert.ok(node); this.outputs.add(node); return node; }
  disconnect() { this.outputs.clear(); }
}
export class ClockContext {
  currentTime = 0;
  sampleRate = 48000;
  sources = new Set();
  destination = new Node();
  constructor(trace = false) { this.trace = trace; }
  node(...params) {
    const node = new Node();
    for (const key of params) node[key] = new Param(this.trace);
    return node;
  }
  createGain() { return this.node("gain"); }
  createStereoPanner() { return this.node("pan"); }
  createBiquadFilter() { return this.node("frequency","gain","Q"); }
  createDynamicsCompressor() { return this.node("threshold","knee","ratio","attack","release"); }
  createConvolver() { return this.node(); }
  createBuffer(channels, length, sampleRate) {
    const data = Array.from({length:channels}, () => new Float32Array(length));
    return {numberOfChannels:channels, length, duration:length/sampleRate, sampleRate, getChannelData:i=>data[i]};
  }
  createBufferSource() {
    const ctx = this;
    return Object.assign(this.node("playbackRate"), {
      start(now, offset=0, duration) {
        assert.ok(offset >= 0 && offset < this.buffer.duration);
        if (duration !== undefined) assert.ok(offset+duration <= this.buffer.duration+.0001);
        this.offset = offset;
        this.end = this.loop ? Infinity : now + (duration ?? this.buffer.duration-offset)/this.playbackRate.value;
        ctx.sources.add(this);
      },
      stop(at=ctx.currentTime) { this.end = Math.min(this.end, at); },
    });
  }
  advance(t) {
    this.currentTime = t;
    for (const src of this.sources) if (src.end <= t) {
      this.sources.delete(src);
      src.onended?.();
    }
  }
}
