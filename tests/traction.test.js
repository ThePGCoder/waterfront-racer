import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerCar, animateWheels } from '../src/lib/game/car.js';
import { SkidMarks } from '../src/lib/game/skids.js';
import { DamageFX } from '../src/lib/game/damage.js';

// Open test area: isolates handling from circuit barriers and collision forces.
const track = {
  nearestGlobal: () => 0, nearestLocal: () => 0, lateral: () => 0, ds: 1,
  samples: [{ x: 0, z: 0 }], tangents: [{ x: 0, z: 1 }], normals: [{ x: -1, z: 0 }]
};
const drive = (car, seconds, controls = {}, fps = 120) => {
  const input = { throttle: 0, steer: 0, brake: 0, handbrake: false, ...controls };
  for (let i = 0; i < Math.round(seconds * fps); i++) car.update(1 / fps, input);
};
const rolling = (model, speed) => {
  const car = new PlayerCar(track, model);
  car.vz = speed;
  car.speed = speed;
  return car;
};

for (const model of ['m3', 'sierra', 'skyline']) {
  test(model + ' stationary burnout, launch and reverse', () => {
    const car = new PlayerCar(track, model);
    drive(car, 2, { throttle: 1, brake: 1 });
    assert.equal(car.burnout, true);
    assert.ok(Math.hypot(car.vx, car.vz) < 0.05);
    assert.ok(car.wheelspin > 10);
    drive(car, 2, { throttle: 1 });
    assert.equal(car.burnout, false);
    assert.ok(car.speed > 15);
    assert.ok(car.wheelspin < 3);
    car.place(0, 0, 0);
    drive(car, 1, { brake: 1 });
    assert.ok(car.speed < -3);
    assert.equal(car.burnout, false);
  });

  test(model + ' handbrake initiates a slide and lifting recovers grip', () => {
    const car = rolling(model, 22);
    drive(car, 0.65, { steer: 1, handbrake: true });
    assert.ok(car.slip > 4);
    assert.ok(car.drift > 0.8);
    assert.ok(car.rearLocked);
    drive(car, 0.8, { steer: -0.5 });
    assert.ok(car.slip < 2.5);
    drive(car, 0.5);
    assert.ok(car.drift < 0.1);
    assert.ok(car.slip < 0.5);
  });

  test(model + ' rolling burnout can rotate the car from rest', () => {
    const car = new PlayerCar(track, model);
    drive(car, 3, { throttle: 1, steer: 1, handbrake: true });
    assert.ok(Math.abs(car.h) > Math.PI);
    assert.ok(car.drift > 0.8);
    assert.ok(car.wheelspin > 4);
    car.resetToTrack();
    assert.equal(car.wheelspin, 0);
    assert.equal(car.slip, 0);
    assert.equal(car.yawRate, 0);
  });
}

test('RWD power slide is stronger than AWD, and straight-line high-speed drive does not skid', () => {
  const sierra = rolling('sierra', 24);
  const skyline = rolling('skyline', 24);
  drive(sierra, 1.2, { throttle: 1, steer: 1 });
  drive(skyline, 1.2, { throttle: 1, steer: 1 });
  assert.ok(sierra.slip > 4 && sierra.slip > skyline.slip * 1.5);
  const straight = rolling('sierra', 24);
  drive(straight, 2, { throttle: 1 });
  assert.equal(straight.slip, 0);
  assert.equal(straight.wheelspin, 0);
  assert.equal(straight.x, 0);
});

test('no wheelspin after running out of fuel or destroying the engine', () => {
  const car = new PlayerCar(track, 'sierra');
  drive(car, 1, { throttle: 1, brake: 1 });
  car.fuel = 0;
  drive(car, 0.1, { throttle: 1, brake: 1 });
  assert.ok(!car.burnout && car.wheelspin === 0 && car.throttle === 0);
  car.fuel = 10;
  car.damage = 1;
  drive(car, 0.1, { throttle: 1, brake: 1 });
  assert.ok(!car.burnout && car.wheelspin === 0 && car.throttle === 0);
});

test('handling is stable at 30 and 120 physics steps per second', () => {
  const a = rolling('m3', 20);
  const b = rolling('m3', 20);
  drive(a, 1, { throttle: 1, steer: 1 }, 30);
  drive(b, 1, { throttle: 1, steer: 1 }, 120);
  assert.ok(Math.abs(a.h - b.h) < 0.12);
  assert.ok(Math.abs(a.slip - b.slip) < 1);
});

test('burnout spins rear wheels, holds front wheels, emits rubber smoke and leaves two marks', () => {
  const player = new PlayerCar(track, 'm3');
  drive(player, 2, { throttle: 1, brake: 1 });
  const front = { front: true, pivot: new THREE.Object3D(), wheel: new THREE.Object3D() };
  const rear = { front: false, pivot: new THREE.Object3D(), wheel: new THREE.Object3D() };
  animateWheels({ userData: { wheels: [front, rear] } }, player.speed, player.steer, 0.1, player);
  assert.equal(front.wheel.rotation.x, 0);
  assert.ok(rear.wheel.rotation.x > 0);
  const scene = new THREE.Scene();
  const marks = new SkidMarks(scene);
  for (let i = 0; i < 120; i++) marks.track('p', 0, 0, 0, true, 0.035, true);
  assert.equal(marks.mesh.count, 2);
  marks.clear();
  assert.equal(marks.mesh.count, 0);
  const fx = new DamageFX(scene);
  fx.tyreDust(0.1, player);
  assert.ok(fx.tyreSmoke.alpha.some(alpha => alpha > 0));
  fx.clearTyreSmoke();
  assert.ok(fx.tyreSmoke.alpha.every(alpha => alpha === 0));
  fx.dispose();
});
