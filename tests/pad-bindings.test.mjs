import test from "node:test";
import assert from "node:assert/strict";
import {PerspectiveCamera} from "three";
import {Controls, preferences, save} from "../web/input.js";
import {bindPadButton, padBindings, padDefaults, watchPadButtons} from "../web/pad-bindings.js";

function pad(index) {
  return {index, axes:[0,0], buttons:Array.from({length:18}, () => ({pressed:false}))};
}

test("capture ignores a held menu button and accepts a fresh press on either controller", () => {
  const first = pad(0), second = pad(2);
  const devices = [first, null, second];
  first.buttons[0].pressed = true;
  const read = watchPadButtons(devices);
  assert.equal(read(devices), undefined);
  second.buttons[16].pressed = true;
  assert.equal(read(devices), undefined);
  second.buttons[17].pressed = true;
  assert.equal(read(devices), 17);
  assert.equal(read(devices), undefined);
  first.buttons[0].pressed = false;
  read(devices);
  first.buttons[0].pressed = true;
  assert.equal(read(devices), 0);
  second.buttons[9].pressed = true;
  assert.equal(read(devices), 9);
});

test("remapping persists per seat, swaps occupied buttons and feeds movement and actions", t => {
  let stored = JSON.stringify({bindingVersion:6, binds:[{main_shot:"KeyV"}]});
  const prior = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {configurable:true, value:{
    getItem:() => stored, setItem:(_, value) => { stored = value; },
  }});
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, "localStorage", prior);
    else delete globalThis.localStorage;
  });
  const settings = preferences();
  assert.deepEqual(settings.padBinds, Array.from({length:4}, () => padDefaults));
  bindPadButton(settings.padBinds[1], "main_shot", padDefaults.right);
  bindPadButton(settings.padBinds[1], "boost", 17);
  bindPadButton(settings.padBinds[1], "melee", 9);
  assert.equal(settings.padBinds[1].melee, padDefaults.melee);
  save(settings);
  const loaded = preferences();
  assert.deepEqual(loaded.padBinds, settings.padBinds);
  assert.equal(loaded.binds[0].main_shot, "KeyV");
  const first = pad(0), second = pad(2);
  Object.defineProperty(navigator, "getGamepads", {configurable:true, value:() => [first, null, second]});
  t.after(() => delete navigator.getGamepads);
  const controls = new Controls(loaded), camera = new PerspectiveCamera();
  first.buttons[padDefaults.main_shot].pressed = true;
  second.buttons[padDefaults.main_shot].pressed = true;
  assert.equal(controls.get(0,2,camera).held.main_shot, true);
  let p2 = controls.get(1,2,camera);
  assert.equal(p2.held.main_shot, false);
  assert.equal(p2.x, 1);
  second.buttons[padDefaults.main_shot].pressed = false;
  second.buttons[15].pressed = second.buttons[17].pressed = true;
  p2 = controls.get(1,2,camera);
  assert.equal(p2.held.main_shot, true);
  assert.equal(p2.held.boost, true);
  assert.equal(p2.x, 0);
});

test("PS combat defaults upgrade stock seats and preserve a customized legacy seat", () => {
  const expected = {left:14,right:15,up:12,down:13,jump:0,lock:1,main_shot:2,melee:3,
    special_melee:4,sub_shot:5,boost:6,special_shot:7,view:10,awaken:11};
  const old = {...expected,boost:7,lock:6,view:11,main_shot:5,sub_shot:1,special_shot:3,melee:2,awaken:10};
  const custom = {...old,main_shot:8};
  assert.deepEqual(padDefaults,expected);
  assert.deepEqual(padBindings(old,true),expected);
  assert.deepEqual(padBindings(custom,true),custom);
  assert.deepEqual(padBindings(old),old);
});
