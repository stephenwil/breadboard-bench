// Raspberry Pi Pico and DHT22. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/model.js';

const checks = (d) => M.analyze(d).checks;
const errors = (d) => checks(d).filter((c) => c.level === 'error');
const has = (d, code) => checks(d).some((c) => c.code === code);

test('Pico straddles the centre gap of one board: pin 40 at c, pin 1 seven pitches below, two free holes each side', () => {
  const d = M.newDesign();
  M.placePart(d, { type: 'rpi-pico', at: 'c5' });
  const L = M.analyze(d).layout[0];
  const at = (key) => L.pins.find((p) => p.key === key).hole;
  assert.equal(at('pin40'), 'c5');
  assert.equal(L.pins.find((p) => p.key === 'pin40').label, 'VBUS');
  assert.equal(at('pin21'), 'c24');
  assert.equal(at('pin1'), 'h5');
  assert.equal(L.pins.find((p) => p.key === 'pin1').name, 'GP0');
  assert.equal(at('pin20'), 'h24');
  assert.equal(L.pins.length, 40);
  for (const h of ['d5', 'e5', 'f5', 'g5']) assert.ok(L.covered.includes(h), `${h} is under the board`);
  for (const h of ['a5', 'b5', 'i5', 'j5']) assert.ok(!L.covered.includes(h), `${h} stays free`);
  // GP15 is pin 20; reaching it uses a free hole in its strip below the board
  const w = M.addWire(d, { from: 'U1.GP15', to: 'a40' });
  assert.match(w.from, /^[ij]24$/);
  assert.deepEqual(errors(d), []);
});

test('Pico rotated 180 puts pin 40 in row h with pins 1-20 above', () => {
  const d = M.newDesign();
  M.placePart(d, { type: 'rpi-pico', at: 'h30', rotation: 180 });
  const L = M.analyze(d).layout[0];
  assert.equal(L.pins.find((p) => p.key === 'pin1').hole, 'c30');
  assert.equal(L.pins.find((p) => p.key === 'pin20').hole, 'c11');
  assert.throws(() => M.placePart(M.newDesign(), { type: 'rpi-pico', at: 'f5' }), /7 pitches below/);
});

test('Pico on USB supplies VBUS (5 V) and 3V3; fed through VSYS it needs 1.8-5.5 V', () => {
  const d = M.newDesign();
  M.placePart(d, { type: 'rpi-pico', at: 'c5' });
  M.addWire(d, { from: 'U1.3V3', to: 'T+' });
  M.addWire(d, { from: 'U1.GND', to: 'T-' });
  const a = M.analyze(d);
  assert.equal(a.nets.find((n) => n.pins.some((p) => p.label === '3V3')).volts, 3.3);
  assert.equal(a.nets.find((n) => n.pins.some((p) => p.label === 'VBUS')).volts, 5);

  const e = M.newDesign();
  M.placePart(e, { type: 'rpi-pico', at: 'c20', props: { power: 'vsys-pin' } });
  assert.ok(errors(e).some((c) => c.code === 'mcu-unpowered' && /VSYS pin.*1\.8–5\.5 V/.test(c.message)));
  M.placePart(e, { type: 'mb102-power', at: '1', props: { top: '5V', bottom: '3V3' } });
  M.addWire(e, { from: 'U1.VSYS', to: 'T+' });
  M.addWire(e, { from: 'U1.GND', to: 'T-' });
  assert.ok(!has(e, 'mcu-unpowered'));
  assert.equal(M.analyze(e).nets.find((n) => n.pins.some((p) => p.label === '3V3')).volts, 3.3);

  const f = M.newDesign();
  M.placePart(f, { type: 'mb102-power', at: '1', props: { top: '5V', bottom: '3V3' } });
  M.placePart(f, { type: 'rpi-pico', at: 'c20' });
  M.addWire(f, { from: 'U1.VSYS', to: 'T+' });
  assert.ok(checks(f).some((c) => c.code === 'mcu-backfeed' && /Schottky/.test(c.message)));
});

test('Pico I2C must use a matching SDA/SCL pair on one controller, with an Arduino-Pico hint', () => {
  const ok = M.newDesign();
  M.placePart(ok, { type: 'rpi-pico', at: 'c5' });
  M.placePart(ok, { type: 'bme280-3v3', at: 'f40' });
  for (const [from, to] of [['U1.3V3', 'B+'], ['U1.GND', 'B-'], ['U2.VCC', 'B+'], ['U2.GND', 'B-'], ['U2.SDA', 'U1.GP4'], ['U2.SCL', 'U1.GP5']]) M.addWire(ok, { from, to });
  assert.deepEqual(errors(ok), []);
  assert.ok(checks(ok).some((c) => c.code === 'firmware' && /Wire\.setSDA\(4\); Wire\.setSCL\(5\); Wire\.begin\(\)/.test(c.message)));

  const one = M.newDesign();
  M.placePart(one, { type: 'rpi-pico', at: 'c5' });
  M.placePart(one, { type: 'bme280-3v3', at: 'f40' });
  for (const [from, to] of [['U1.3V3', 'B+'], ['U1.GND', 'B-'], ['U2.VCC', 'B+'], ['U2.GND', 'B-'], ['U2.SDA', 'U1.GP6'], ['U2.SCL', 'U1.GP7']]) M.addWire(one, { from, to });
  assert.ok(checks(one).some((c) => c.code === 'firmware' && /Wire1\.setSDA\(6\)/.test(c.message)));

  const bad = M.newDesign();
  M.placePart(bad, { type: 'rpi-pico', at: 'c5' });
  M.placePart(bad, { type: 'bme280-3v3', at: 'f40' });
  for (const [from, to] of [['U1.3V3', 'B+'], ['U1.GND', 'B-'], ['U2.VCC', 'B+'], ['U2.GND', 'B-'], ['U2.SDA', 'U1.GP5'], ['U2.SCL', 'U1.GP4']]) M.addWire(bad, { from, to });
  const e = errors(bad).filter((c) => c.code === 'i2c-pins');
  assert.equal(e.length, 1);
  assert.match(e[0].message, /GP5 can't be I²C SDA.*GP4, GP8.*GP4 can't be I²C SCL/);

  const mixed = M.newDesign();
  M.placePart(mixed, { type: 'rpi-pico', at: 'c5' });
  M.placePart(mixed, { type: 'bme280-3v3', at: 'f40' });
  for (const [from, to] of [['U1.3V3', 'B+'], ['U1.GND', 'B-'], ['U2.VCC', 'B+'], ['U2.GND', 'B-'], ['U2.SDA', 'U1.GP4'], ['U2.SCL', 'U1.GP7']]) M.addWire(mixed, { from, to });
  assert.ok(errors(mixed).some((c) => c.code === 'i2c-pins' && /same controller/.test(c.message)));
});

test('Pico UART: module TX must reach a UART RX pin; the hint names Serial1 or Serial2', () => {
  const build = (rx, tx) => {
    const d = M.newDesign();
    M.placePart(d, { type: 'rpi-pico', at: 'c5' });
    M.placePart(d, { type: 'gps-neo6m', at: 'f40' });
    for (const [from, to] of [['U1.VBUS', 'B+'], ['U1.GND', 'B-'], ['U2.VCC', 'B+'], ['U2.GND', 'B-'], ['U2.TX', `U1.GP${rx}`], ...(tx === undefined ? [] : [['U2.RX', `U1.GP${tx}`]])]) M.addWire(d, { from, to });
    return d;
  };
  const ok = build(5, 4);
  assert.deepEqual(errors(ok), []);
  assert.ok(checks(ok).some((c) => c.code === 'firmware' && /Serial2\.setRX\(5\); Serial2\.setTX\(4\); Serial2\.begin\(9600\)/.test(c.message)));
  assert.ok(checks(build(1)).some((c) => c.code === 'firmware' && /Serial1\.setRX\(1\); Serial1\.begin/.test(c.message)));
  assert.ok(errors(build(4, 5)).some((c) => c.code === 'uart-pins' && /GP4 can't be UART RX/.test(c.message)));
  assert.ok(errors(build(1, 4)).some((c) => c.code === 'uart-pins' && /same UART/.test(c.message)));
});

const dhtBoard = ({ type = 'dht22', vcc = 'B+', pull, ohms = 10000, rail = '3V3' } = {}) => {
  const d = M.newDesign();
  M.placePart(d, { type: 'mb102-power', at: '1', props: { top: '5V', bottom: rail } });
  M.placePart(d, { type: 'esp32-s3-devkitc-1', at: 'b10', props: { power: '5v-pin' } });
  M.placePart(d, { type, at: 'f40' });
  for (const [from, to] of [['U1.5V', 'T+'], ['U1.GND', 'T-'], ['T-', 'B-'], ['U2.GND', 'B-'], [`U2.${type === 'dht22' ? 'VDD' : 'VCC'}`, vcc], ['U2.DATA', 'U1.GPIO4']]) M.addWire(d, { from, to });
  if (pull) M.placePart(d, { type: 'resistor', at: 'j41', to: pull, props: { ohms } });
  return d;
};

test('DHT22: pull-up to 3.3 V is clean, with a firmware hint; missing pull-up warns', () => {
  const ok = dhtBoard({ pull: 'B+45' });
  assert.deepEqual(errors(ok), []);
  assert.ok(!has(ok, 'dht-no-pullup'));
  assert.ok(checks(ok).some((c) => c.code === 'firmware' && /DHT dht\(4, DHT22\)/.test(c.message)));
  assert.ok(has(dhtBoard(), 'dht-no-pullup'));
  assert.ok(has(dhtBoard({ pull: 'B+45', ohms: 470 }), 'dht-pullup-value'));
});

test('DHT22: a pull-up to 5 V, or a 5 V module with its onboard pull-up, is an error', () => {
  const five = dhtBoard({ pull: 'T+45' });
  assert.ok(errors(five).some((c) => c.code === 'dht-5v-data' && /R1/.test(c.message)));
  const mod = dhtBoard({ type: 'dht22-module', vcc: 'T+' });
  assert.ok(errors(mod).some((c) => c.code === 'dht-5v-data' && /onboard pull-up/.test(c.message)));
  const mod3 = dhtBoard({ type: 'dht22-module' });
  assert.deepEqual(errors(mod3), []);
  assert.ok(!has(mod3, 'dht-no-pullup'));
});

test('DHT22: DATA unconnected or on a rail', () => {
  const d = M.newDesign();
  M.placePart(d, { type: 'esp32-s3-devkitc-1', at: 'b10' });
  M.placePart(d, { type: 'dht22', at: 'f40' });
  assert.ok(errors(d).some((c) => c.code === 'dht-unconnected'));
  M.addWire(d, { from: 'U2.DATA', to: 'B+' });
  M.addWire(d, { from: 'U1.3V3', to: 'B+' });
  assert.ok(errors(d).some((c) => c.code === 'dht-data-power'));
});

test('listParts shows the Pico headers by pin number side', () => {
  const pico = M.listParts().find((p) => p.type === 'rpi-pico');
  assert.match(pico.pins['pins 40–21'], /^VBUS VSYS G 3V3EN 3V3 VREF 28 AGND/);
  assert.match(pico.pins['pins 1–20'], /^0 1 G 2 3 4 5 G/);
  assert.deepEqual(M.listParts().find((p) => p.type === 'dht22').pins, 'VDD DATA NC GND');
});
