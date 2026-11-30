// Breadboard model: geometry, part library, design operations, netlist and design checks.
// Units are hole pitches (0.1 in / 2.54 mm). Columns are 1-based like the numbers printed on a board.
// A design can hold several breadboards stacked top to bottom. Holes on board 1 are written a12 / T+5;
// holes on later boards carry a prefix: 2:a12, 2:B-7.

export const ROW_Y = { a: 0, b: 1, c: 2, d: 3, e: 4, f: 7, g: 8, h: 9, i: 10, j: 11 };
export const RAIL_Y = { 'T-': -3.5, 'T+': -2.5, 'B+': 13.5, 'B-': 14.5 };
export const RAILS = Object.keys(RAIL_Y);
export const SIZES = {
  half: { cols: 30, label: 'half-size breadboard (30 columns)' },
  full: { cols: 63, label: 'full-size breadboard (63 columns)' },
};
export const RAIL_SETS = { both: ['T-', 'T+', 'B+', 'B-'], top: ['T-', 'T+'], bottom: ['B+', 'B-'], none: [] };
export const WIRE_COLORS = ['red', 'black', 'orange', 'yellow', 'green', 'blue', 'purple', 'white', 'grey'];
const Y_ROW = Object.fromEntries(Object.entries(ROW_Y).map(([r, y]) => [y, r]));
// Board outline relative to its row a, with and without a rail pair on that side.
const EDGE = { top: { rails: -4.8, none: -0.9 }, bottom: { rails: 15.8, none: 11.9 } };

export class ModelError extends Error {}
const fail = (m) => { throw new ModelError(m); };

// ---------- boards ----------
export function boardLayout(design) {
  const out = [];
  design.boards.forEach((b, i) => {
    const rails = RAIL_SETS[b.rails] || RAIL_SETS.both;
    const hasTop = rails.includes('T+'), hasBot = rails.includes('B+');
    const top = hasTop ? EDGE.top.rails : EDGE.top.none, bottom = hasBot ? EDGE.bottom.rails : EDGE.bottom.none;
    let oy = 0;
    if (i > 0) {
      const p = out[i - 1];
      const seam = !p.hasBot && !hasTop ? 0.2 : 0.6;
      oy = typeof b.offset === 'number' ? p.oy + b.offset : p.oy + p.bottom + seam - top;
    }
    out.push({ index: i + 1, size: b.size, cols: SIZES[b.size].cols, rails, railsMode: b.rails, splitRails: !!b.splitRails, oy, top, bottom, hasTop, hasBot });
  });
  return out;
}
const prefix = (k) => (k > 1 ? `${k}:` : '');

export function parseHole(s, design, layout = boardLayout(design)) {
  const m = /^\s*(?:(\d)\s*:\s*)?(T\+|T-|B\+|B-|[a-jA-J])\s*(\d{1,2})\s*$/.exec(String(s ?? ''));
  if (!m) return null;
  const k = m[1] ? +m[1] : 1, B = layout[k - 1];
  if (!B) return null;
  const row = m[2].length === 1 ? m[2].toLowerCase() : m[2].toUpperCase();
  const col = +m[3];
  if (col < 1 || col > B.cols) return null;
  const rail = row.length === 2;
  if (rail && !B.rails.includes(row)) return null;
  const ly = rail ? RAIL_Y[row] : ROW_Y[row];
  return { id: prefix(k) + row + col, board: k, row, col, rail, ly, y: B.oy + ly };
}
function hole(board, row, col, design, layout) { return parseHole(prefix(board) + row + col, design, layout); }
function holeAtY(col, y, design, layout) {
  for (const B of layout) {
    const ly = y - B.oy, r = Math.round(ly);
    if (Math.abs(ly - r) < 0.25 && Y_ROW[r] !== undefined && col <= B.cols) return hole(B.index, Y_ROW[r], col, design, layout);
  }
  return null;
}
function holesInColumn(col, design, layout) {
  const out = [];
  for (const B of layout) {
    if (col > B.cols) continue;
    for (const r of [...B.rails, ...Object.keys(ROW_Y)]) out.push(hole(B.index, r, col, design, layout));
  }
  return out;
}
export function allHoles(design, layout = boardLayout(design)) {
  const out = [];
  for (const B of layout) for (let c = 1; c <= B.cols; c++) for (const r of [...B.rails, ...Object.keys(ROW_Y)]) out.push(hole(B.index, r, c, design, layout));
  return out;
}
export function stripOf(h, design, layout = boardLayout(design)) {
  const p = `${h.board}:`;
  if (h.rail) {
    const B = layout[h.board - 1];
    return p + h.row + (B.splitRails ? (h.col <= Math.ceil(B.cols / 2) ? 'L' : 'R') : '');
  }
  return p + (h.ly <= 4 ? 'U' : 'L') + h.col;
}
export function stripHoles(strip, design, layout = boardLayout(design)) {
  const [k, s] = strip.split(':'), B = layout[+k - 1], out = [];
  if (/^[TB][+-]/.test(s)) {
    const rail = s.slice(0, 2), side = s[2], half = Math.ceil(B.cols / 2);
    for (let c = 1; c <= B.cols; c++) {
      if ((side === 'L' && c > half) || (side === 'R' && c <= half)) continue;
      out.push(prefix(+k) + rail + c);
    }
    return out;
  }
  const c = +s.slice(1);
  for (const r of s[0] === 'U' ? 'abcde' : 'fghij') out.push(prefix(+k) + r + c);
  return out;
}
export function describeStrip(strip, design) {
  const [k, s] = strip.split(':');
  const where = design.boards.length > 1 ? ` on board ${k}` : '';
  if (/^[TB][+-]/.test(s)) {
    const name = { 'T+': 'top + rail', 'T-': 'top − rail', 'B+': 'bottom + rail', 'B-': 'bottom − rail' }[s.slice(0, 2)];
    return `${name}${s[2] ? ` (${s[2] === 'L' ? 'left' : 'right'} half)` : ''}${where}`;
  }
  return `column ${s.slice(1)} rows ${s[0] === 'U' ? 'a–e' : 'f–j'}${where}`;
}

// ---------- part library ----------
const devkitPin = (uart) => (label) => {
  if (label === '3V3') return { role: 'power', volts: 3.3, name: '3V3' };
  if (label === '5V') return { role: 'power', volts: 5, name: '5V' };
  if (label === 'G') return { role: 'gnd', name: 'GND' };
  if (label === 'RST') return { role: 'en', name: 'RST' };
  if (label === 'EN') return { role: 'en', name: 'EN' };
  if (label === 'NC') return { role: 'nc', name: 'NC' };
  if (label === 'TX') return { role: 'gpio', gpio: uart.TX, name: `TX (GPIO${uart.TX})` };
  if (label === 'RX') return { role: 'gpio', gpio: uart.RX, name: `RX (GPIO${uart.RX})` };
  return { role: 'gpio', gpio: +label, name: 'GPIO' + label };
};
// How a microcontroller board is powered. usb: the pins that become supplies when it runs from USB. feeds: the
// other power-prop options, each naming the pin the board is fed through, the voltage that pin takes and the
// pins that then become supplies. exclusive: the maker's advice on combining sources, quoted in back-feed warnings.
const ESP_SUPPLY = {
  usb: [['3V3', 3.3], ['5V', 5]],
  feeds: { '5v-pin': { pin: '5V', min: 5, max: 5, out: [['3V3', 3.3]] }, '3v3-pin': { pin: '3V3', min: 3.3, max: 3.3, out: [] } },
  exclusive: 'Espressif lists USB, the 5V pin and the 3V3 pin as mutually exclusive power options.',
};
const supplyOf = (lib) => lib.supply || ESP_SUPPLY;
// RP2040 pin muxing (RP2040 datasheet, table 280 "GPIO User Bank Functions"): F3 gives I2C0 SDA, I2C0 SCL, I2C1 SDA,
// I2C1 SCL on GPIO 4n..4n+3, and F2 gives UARTn TX, RX, CTS, RTS, with the UART number following 0,1,1,0 per group of 4.
const RP_IO = (g) => (g >= 0 && g <= 22) || (g >= 26 && g <= 28);
const rpI2c = (g) => (RP_IO(g) ? { bus: (g >> 1) & 1, sig: g & 1 ? 'SCL' : 'SDA' } : null);
const rpUart = (g) => (RP_IO(g) ? { uart: (((g >> 2) + 1) >> 1) & 1, sig: ['TX', 'RX', 'CTS', 'RTS'][g & 3] } : null);
// e.g. rpPins('I2C', 'SDA') -> "GP0, GP4, ... for I2C0 or GP2, GP6, ... for I2C1"
const rpPins = (kind, sig) => [0, 1].map((n) => `${[...Array(29).keys()].filter((g) => {
  const f = RP_IO(g) && (kind === 'I2C' ? rpI2c(g) : rpUart(g));
  return f && f.sig === sig && (kind === 'I2C' ? f.bus : f.uart) === n;
}).map((g) => `GP${g}`).join(', ')} for ${kind}${n}`).join(' or ');
const picoPin = (label) => {
  const named = {
    VBUS: { role: 'power', volts: 5, name: 'VBUS' }, VSYS: { role: 'power', name: 'VSYS' }, '3V3': { role: 'power', volts: 3.3, name: '3V3(OUT)' },
    G: { role: 'gnd', name: 'GND' }, AGND: { role: 'agnd', name: 'AGND' }, '3V3EN': { role: 'en', name: '3V3_EN' },
    RUN: { role: 'en', name: 'RUN' }, VREF: { role: 'vref', name: 'ADC_VREF' },
  };
  return named[label] || { role: 'gpio', gpio: +label, name: 'GP' + label };
};
const POWER_PROP = { default: 'usb', options: ['usb', '5v-pin', '3v3-pin'], help: 'usb: powered from its USB port, so the 3V3 and 5V pins are outputs. 5v-pin or 3v3-pin: fed from the breadboard through that pin. Espressif lists these as mutually exclusive.' };
const SPACING_NOTE = 'Header spacing is assumed to be 1.0 in. Check it against the dimension drawing for your board.';
const headerNames = (lib) => lib.headerNames || ['J1', 'J3'];
const OCTAL = ['N8R8', 'N16R8V', 'N32R8V', 'N32R16V'];

export const LIBRARY = {
  'esp32-s3-devkitc-1': {
    name: 'Espressif ESP32-S3-DevKitC-1 (v1.1 pinout)',
    kind: 'dual-header', mcu: true, prefix: 'U', short: 'ESP32-S3',
    description:
      'ESP32-S3 dev board with two 22-pin headers, J1 and J3. `at` is the hole for J1 pin 1 (3V3). Rotation 0: J1 runs towards higher columns and J3 sits 10 pitches below; rotation 180: towards lower columns with J3 10 pitches above. ' +
      'On a single breadboard it covers every row between its headers, so only one header keeps a free hole per pin. To reach both headers use two joined boards (new_design with boards: 2) and put J1 in row d or e of board 1.',
    rowSpacing: 10, spacingNote: SPACING_NOTE,
    headers: {
      J1: ['3V3', '3V3', 'RST', '4', '5', '6', '7', '15', '16', '17', '18', '8', '3', '46', '9', '10', '11', '12', '13', '14', '5V', 'G'],
      J3: ['G', 'TX', 'RX', '1', '2', '42', '41', '40', '39', '38', '37', '36', '35', '0', '45', '48', '47', '21', '20', '19', 'G', 'G'],
    },
    pinInfo: devkitPin({ TX: 43, RX: 44 }),
    ties: ['3V3', 'G'],
    props: {
      power: POWER_PROP,
      module: { default: 'N8R8', options: ['N8', 'N8R2', 'N8R8', 'N16R8V', 'N32R8V', 'N32R16V'], help: 'Module variant. Octal flash/PSRAM variants (N8R8, N16R8V, N32R8V, N32R16V) reserve GPIO35–37.' },
      revision: { default: 'v1.1', options: ['v1.0', 'v1.1'], help: 'The onboard RGB LED is on GPIO38 (v1.1) or GPIO48 (v1.0).' },
    },
    gpioNotes: (props) => [
      ...(OCTAL.includes(props.module) ? [{ gpios: [35, 36, 37], level: 'error', text: `is used internally by octal flash/PSRAM on the ${props.module}, so it isn't available` }] : []),
      { gpios: [0, 3, 45, 46], level: 'warning', text: 'is a strapping pin, sampled at boot; driving it can stop the board booting or change its mode' },
      { gpios: [19, 20], level: 'warning', text: 'is a native USB data line; using it disables native USB' },
      { gpios: [43, 44], level: 'warning', text: 'is UART0, used for the serial console and flashing' },
      { gpios: [props.revision === 'v1.0' ? 48 : 38], level: 'warning', text: `also drives the onboard RGB LED on ${props.revision} boards` },
    ],
  },
  'esp32-c5-devkitc-1': {
    name: 'Espressif ESP32-C5-DevKitC-1 (v1.2 pinout)',
    kind: 'dual-header', mcu: true, prefix: 'U', short: 'ESP32-C5',
    description:
      'ESP32-C5 dev board with two 16-pin headers, J1 and J3, using the v1.2 header table (boards from PW-2025-04-0446 on; v1.1 boards differ). `at` is the hole for J1 pin 1 (3V3). Placement works like the S3 board: one header per board on a single breadboard, both headers on two joined boards.',
    rowSpacing: 10, spacingNote: SPACING_NOTE,
    headers: {
      J1: ['3V3', 'RST', '2', '3', '0', '1', '6', '7', '8', '9', '10', '26', '25', '5V', 'G', 'NC'],
      J3: ['G', 'TX', 'RX', '24', '23', '15', '27', '4', '5', 'NC', '28', 'G', '14', '13', 'G', 'NC'],
    },
    pinInfo: devkitPin({ TX: 11, RX: 12 }),
    ties: ['3V3', 'G'],
    props: {
      power: POWER_PROP,
      psram: { default: 'no', options: ['no', 'yes'], help: 'Set to yes if your module has SPI PSRAM, which takes GPIO15.' },
    },
    gpioNotes: (props) => [
      ...(props.psram === 'yes' ? [{ gpios: [15], level: 'error', text: 'is used for SPI PSRAM on this module, so it isn\'t available' }] : []),
      { gpios: [2, 3, 7, 25, 26, 27, 28], level: 'warning', text: 'is a strapping pin, sampled at boot; driving it can stop the board booting or change its mode' },
      { gpios: [13, 14], level: 'warning', text: 'is a native USB data line; using it disables native USB' },
      { gpios: [11, 12], level: 'warning', text: 'is UART0, used for the serial console and flashing' },
      { gpios: [27], level: 'warning', text: 'also drives the onboard RGB LED' },
    ],
  },
  'esp32-devkitc-v4': {
    name: 'Espressif ESP32-DevKitC V4 (classic ESP32, WROOM/WROVER)',
    kind: 'dual-header', mcu: true, prefix: 'U', short: 'ESP32',
    description:
      'Classic ESP32 dev board with two 19-pin headers, J2 and J3 (Espressif ESP32-DevKitC V4 user guide, header block tables). `at` is the hole for J2 pin 1 (3V3). Placement works like the S3 board: one header per board on a single breadboard, both headers on two joined boards with J2 in row d or e of board 1. ' +
      'GPIO6–11 are the internal flash and are not usable. Strapping pins and input-only pins come from the ESP32 datasheet, not the DevKitC guide. VP and VN are shown as GPIO36 and GPIO39.',
    headerNames: ['J2', 'J3'],
    rowSpacing: 10, spacingNote: SPACING_NOTE,
    headers: {
      J2: ['3V3', 'EN', '36', '39', '34', '35', '32', '33', '25', '26', '27', '14', '12', 'G', '13', '9', '10', '11', '5V'],
      J3: ['G', '23', '22', 'TX', 'RX', '21', 'G', '19', '18', '5', '17', '16', '4', '0', '2', '15', '8', '7', '6'],
    },
    pinInfo: devkitPin({ TX: 1, RX: 3 }),
    ties: ['3V3', 'G'],
    props: {
      power: POWER_PROP,
      module: { default: 'wroom', options: ['wroom', 'wrover'], help: 'Boards with an ESP32-WROVER module use GPIO16 and GPIO17 for PSRAM; only WROOM and SOLO-1 boards have them free.' },
    },
    gpioNotes: (props) => [
      { gpios: [6, 7, 8, 9, 10, 11], level: 'error', text: 'is wired to the internal SPI flash, so it isn\'t available' },
      ...(props.module === 'wrover' ? [{ gpios: [16, 17], level: 'error', text: 'is reserved for PSRAM on WROVER modules, so it isn\'t available' }] : []),
      { gpios: [34, 35, 36, 39], level: 'warning', text: 'is input only, with no output driver or internal pull-up' },
      { gpios: [0, 2, 5, 12, 15], level: 'warning', text: 'is a strapping pin, sampled at boot; driving it can stop the board booting or change its mode' },
      { gpios: [1, 3], level: 'warning', text: 'is UART0, used for the serial console and flashing' },
    ],
  },
  'rpi-pico': {
    name: 'Raspberry Pi Pico (RP2040; Pico W, Pico 2 and Pico 2 W share the header pinout)',
    kind: 'dual-header', mcu: true, prefix: 'U', short: 'Pico',
    description:
      'Raspberry Pi Pico with two 20-pin rows 0.7 in apart, so it straddles the centre gap of one breadboard with two free holes per pin on each side. ' +
      '`at` is the hole for pin 40 (VBUS), at the USB end. Rotation 0: USB at the left, pins 40→21 run towards higher columns in the `at` row and pins 1→20 sit 7 pitches below, so put `at` in row c. Rotation 180: the same turned round, with `at` in row h. ' +
      'Pinout, power pins and row spacing ("one 0.1" pitch wider than a standard 40-pin DIP") are from the Raspberry Pi Pico datasheet (RP-008307-DS); I²C and UART pin options from the RP2040 datasheet, table 280. ' +
      'GPIO is 3.3 V only (RP2040 maximum: IOVDD + 0.5 V). VSYS takes 1.8–5.5 V. AGND is the ADC ground reference and is not modelled as joined to GND. Pico W and Pico 2 W use GP23–25 and GP29 for the radio, but those pins are not on the header.',
    rowSpacing: 7,
    headerNames: ['pins 40–21', 'pins 1–20'],
    pinKey: (hdr, i) => `pin${hdr === 'pins 1–20' ? i + 1 : 40 - i}`,
    headers: {
      'pins 40–21': ['VBUS', 'VSYS', 'G', '3V3EN', '3V3', 'VREF', '28', 'AGND', '27', '26', 'RUN', '22', 'G', '21', '20', '19', '18', 'G', '17', '16'],
      'pins 1–20': ['0', '1', 'G', '2', '3', '4', '5', 'G', '6', '7', '8', '9', 'G', '10', '11', '12', '13', 'G', '14', '15'],
    },
    pinInfo: picoPin,
    ties: ['G'],
    look: { pcb: '#1D6B3A', usb: 'start', chip: true },
    supply: {
      usb: [['VBUS', 5], ['3V3', 3.3]],
      feeds: { 'vsys-pin': { pin: 'VSYS', min: 1.8, max: 5.5, out: [['3V3', 3.3]] } },
      exclusive: 'The Pico datasheet says a second supply should go into VSYS through a Schottky diode or P-FET, so it can\'t back-feed USB.',
    },
    props: {
      power: { default: 'usb', options: ['usb', 'vsys-pin'], help: 'usb: powered from its USB port, so VBUS (5 V) and 3V3(OUT) are outputs. vsys-pin: fed from the breadboard through VSYS (1.8–5.5 V), with 3V3(OUT) as an output.' },
    },
    gpioNotes: () => [],
    i2c: (sda, scl) => {
      const a = rpI2c(sda), b = rpI2c(scl), problems = [];
      if (!a || a.sig !== 'SDA') problems.push(`GP${sda} can't be I²C SDA on the RP2040; SDA is on ${rpPins('I2C', 'SDA')}`);
      if (!b || b.sig !== 'SCL') problems.push(`GP${scl} can't be I²C SCL on the RP2040; SCL is on ${rpPins('I2C', 'SCL')}`);
      if (!problems.length && a.bus !== b.bus) problems.push(`GP${sda} is I2C${a.bus} SDA but GP${scl} is I2C${b.bus} SCL; SDA and SCL must be on the same controller`);
      const wire = a && a.bus ? 'Wire1' : 'Wire';
      return { problem: problems.join('. '), begin: `${wire}.setSDA(${sda}); ${wire}.setSCL(${scl}); ${wire}.begin(); (Arduino-Pico core)` };
    },
    uart: (rx, tx, baud) => {
      const a = rpUart(rx), b = tx === undefined ? null : rpUart(tx), problems = [];
      if (!a || a.sig !== 'RX') problems.push(`GP${rx} can't be UART RX on the RP2040; RX is on ${rpPins('UART', 'RX')}`);
      if (tx !== undefined && (!b || b.sig !== 'TX')) problems.push(`GP${tx} can't be UART TX on the RP2040; TX is on ${rpPins('UART', 'TX')}`);
      if (!problems.length && b && a.uart !== b.uart) problems.push(`GP${rx} is UART${a.uart} RX but GP${tx} is UART${b.uart} TX; both must be on the same UART`);
      const ser = a && a.uart ? 'Serial2' : 'Serial1';
      return { problem: problems.join('. '), begin: `${ser}.setRX(${rx});${tx === undefined ? '' : ` ${ser}.setTX(${tx});`} ${ser}.begin(${baud}); (Arduino-Pico core: Serial1 is UART0, Serial2 is UART1)` };
    },
  },
  'bme280-3v3': {
    name: 'BME280 breakout, 3.3 V only (6-pin, e.g. GY-BME280)',
    kind: 'single-header', prefix: 'U', short: 'BME280',
    description: 'Bare BME280 board with no regulator: VCC must be 3.3 V. Pins in one row: VCC, GND, SCL, SDA, CSB, SDO. `at` is the first pin\'s hole; pins run towards higher columns (rotation 0) or lower (180). Set props.order if your board differs. If unsure which BME280 board you have, assume this one.',
    pins: [
      { key: 'VCC', role: 'power-in', min: 1.71, max: 3.6 }, { key: 'GND', role: 'gnd-in' },
      { key: 'SCL', role: 'scl' }, { key: 'SDA', role: 'sda' }, { key: 'CSB', role: 'csb' }, { key: 'SDO', role: 'addr' },
    ],
    props: { order: { default: '', help: 'Comma-separated pin order if your board differs.' } },
    address: (L) => {
      const sdo = L.pins.find((p) => p.role === 'addr');
      if (sdo && sdo.net.ground) return { value: '0x76', note: 'SDO tied to ground' };
      if (sdo && sdo.net.sources.length) return { value: '0x77', note: 'SDO tied high' };
      return { value: '0x76 or 0x77', note: 'depends on the board; run an I²C scan' };
    },
  },
  'bme280-5v': {
    name: 'BME280 breakout with 3.3 V regulator (4-pin)',
    kind: 'single-header', prefix: 'U', short: 'BME280',
    description: 'BME280 board with an onboard regulator and I²C pull-ups; VIN accepts 3.3–5 V. Pins: VIN, GND, SCL, SDA. Only choose this if the seller confirms a regulator. Set props.order if your pin order differs.',
    pins: [{ key: 'VIN', role: 'power-in', min: 3.0, max: 5.5 }, { key: 'GND', role: 'gnd-in' }, { key: 'SCL', role: 'scl' }, { key: 'SDA', role: 'sda' }],
    props: { order: { default: '', help: 'Comma-separated pin order if your board differs.' } },
    address: () => ({ value: '0x76 or 0x77', note: 'depends on the board; run an I²C scan' }),
  },
  'ssd1306-oled': {
    name: 'SSD1306 0.96 in OLED, I²C (4-pin)',
    kind: 'single-header', prefix: 'U', short: 'OLED',
    description: '128×64 I²C OLED. Default pin order GND, VCC, SCL, SDA; many sellers swap GND and VCC, so check yours and set props.order. Most modules have a regulator and accept 3.3–5 V.',
    pins: [{ key: 'GND', role: 'gnd-in' }, { key: 'VCC', role: 'power-in', min: 3.0, max: 5.5 }, { key: 'SCL', role: 'scl' }, { key: 'SDA', role: 'sda' }],
    props: { order: { default: '', help: 'Comma-separated pin order, e.g. "VCC,GND,SCL,SDA".' } },
    address: () => ({ value: '0x3C', note: 'some modules use 0x3D' }),
  },
  'gps-neo6m': {
    name: 'u-blox NEO-6M GPS breakout, UART (4-pin, e.g. GY-NEO6MV2)',
    kind: 'single-header', prefix: 'U', short: 'GPS',
    description: 'NEO-6M GPS on a breakout board with a 3.3 V regulator, so VCC takes 3.3–5 V. Default pin order VCC, RX, TX, GND; sellers differ, so check yours and set props.order. ' +
      'Wire the module\'s TX to a microcontroller GPIO used as UART RX, and its RX to a GPIO used as UART TX. Only TX is needed to read positions; RX is for configuring the module. ' +
      'From the u-blox NEO-6 data sheet (GPS.G6-HW-09005): the NEO-6M module runs on 2.7–3.6 V with 3.3 V logic, and its UART defaults to 9600 baud, 8N1, NMEA output. ' +
      'Assumed, not from u-blox: the breakout\'s regulator, its 3.3–5 V input range and the pin order (seller listings). PPS is not brought out on the 4-pin board.',
    baud: 9600,
    pins: [{ key: 'VCC', role: 'power-in', min: 3.0, max: 5.5 }, { key: 'RX', role: 'uart-rx' }, { key: 'TX', role: 'uart-tx' }, { key: 'GND', role: 'gnd-in' }],
    props: { order: { default: '', help: 'Comma-separated pin order, e.g. "GND,TX,RX,VCC".' } },
  },
  dht22: {
    name: 'DHT22 / AM2302 temperature and humidity sensor, bare 4-pin',
    kind: 'single-header', prefix: 'U', short: 'DHT22',
    description: 'Aosong DHT22 (also sold as AM2302) on its own, pins 1–4 left to right from the front: VDD, DATA, NC, GND. VDD takes 3.3–5.5 V (AM2302 data sheet). ' +
      'DATA is a single-wire bus: wire it to one GPIO and add a pull-up resistor from DATA to the 3.3 V supply. The data sheet draws the pull-up but gives no value; 4.7–10 kΩ is the usual choice (assumed, not from Aosong). ' +
      'Read it at most once every 2 s (the data sheet\'s sensing period). Its body stands about 2 rows off the board, like the other breakouts.',
    pins: [{ key: 'VDD', role: 'power-in', min: 3.3, max: 5.5 }, { key: 'DATA', role: 'dht-data' }, { key: 'NC', role: 'nc' }, { key: 'GND', role: 'gnd-in' }],
    props: { order: { default: '', help: 'Comma-separated pin order if yours differs, e.g. "GND,NC,DATA,VDD" for a sensor turned round.' } },
  },
  'dht22-module': {
    name: 'DHT22 / AM2302 on a 3-pin breakout with pull-up',
    kind: 'single-header', prefix: 'U', short: 'DHT22',
    description: 'DHT22 on a small breakout that carries the DATA pull-up resistor. Default pin order VCC, DATA, GND (often marked +, out, −); sellers differ, so check yours and set props.order. ' +
      'Sensor figures are from the AM2302 data sheet (3.3–5.5 V, read at most every 2 s). The onboard pull-up goes to VCC, so with a 3.3 V microcontroller power the module from 3.3 V. The pull-up and pin order are from seller listings, not Aosong.',
    onboardPullup: true,
    pins: [{ key: 'VCC', role: 'power-in', min: 3.3, max: 5.5 }, { key: 'DATA', role: 'dht-data' }, { key: 'GND', role: 'gnd-in' }],
    props: { order: { default: '', help: 'Comma-separated pin order, e.g. "DATA,VCC,GND".' } },
  },
  'mb102-power': {
    name: 'Breadboard power supply module (MB102 style)',
    kind: 'rail-module', prefix: 'PS', short: 'PSU',
    description: 'Plugs into both rail pairs at one end of a board that has them. Each side has a jumper for 5V, 3V3 or off. `at` is a column at one end (1 or the last), with a board prefix for later boards (2:1). Its body overhangs about four columns of the main area at that end.',
    props: {
      top: { default: '5V', options: ['5V', '3V3', 'off'], help: 'Voltage on the top + rail.' },
      bottom: { default: '3V3', options: ['5V', '3V3', 'off'], help: 'Voltage on the bottom + rail.' },
    },
  },
  led: {
    name: 'LED (5 mm or 3 mm)',
    kind: 'two-lead', prefix: 'D', short: 'LED',
    description: '`at` is the anode (long leg, +) and `to` is the cathode (short leg, −). Needs a series resistor.',
    leads: [{ key: 'A', name: 'anode', role: 'led-a' }, { key: 'K', name: 'cathode', role: 'led-k' }],
    props: { color: { default: 'red', options: ['red', 'green', 'yellow', 'blue', 'white'], help: 'LED colour.' } },
  },
  resistor: {
    name: 'Resistor',
    kind: 'two-lead', prefix: 'R', short: 'R',
    description: 'Two leads: `at` and `to`. Use for pull-ups, pull-downs or LED current limiting.',
    leads: [{ key: '1', name: 'lead 1', role: 'passive' }, { key: '2', name: 'lead 2', role: 'passive' }],
    props: { ohms: { default: 10000, help: 'Resistance in ohms.' } },
  },
  button: {
    name: '6 mm tactile push button (4-pin)',
    kind: 'tactile', prefix: 'SW', short: 'Button',
    description: 'Straddles the centre gap. `at` is its top-left leg, which must be in row e; the legs land at e and f of that column and of the column two to the right. The two legs in one column are always connected; pressing joins the left column to the right one.',
    ties: ['1', '2'],
    props: {},
  },
};

// ---------- footprints ----------
export function footprint(part, design, layout = boardLayout(design)) {
  const lib = LIBRARY[part.type];
  if (!lib) fail(`Unknown part type "${part.type}". Call list_parts for the library.`);
  const dir = part.rotation === 180 ? -1 : 1;
  const pins = [], covered = [], overhang = [];
  let body = null;
  const mainAt = (what = 'at') => {
    const h = parseHole(part.at, design, layout);
    if (!h || h.rail) fail(`${part.id}: "${what}" must be a main-area hole like b5${design.boards.length > 1 ? ' or 2:b5' : ''} (got "${part.at}").`);
    return h;
  };
  const sameRow = (at, col, what) => {
    const h = hole(at.board, at.row, col, design, layout);
    if (!h) fail(`${part.id} doesn't fit: ${what} would land at column ${col}, off the board.`);
    return h;
  };

  if (lib.kind === 'dual-header') {
    const at = mainAt();
    const yB = at.y + dir * lib.rowSpacing;
    const [nameA, nameB] = headerNames(lib), count = lib.headers[nameA].length;
    for (let i = 0; i < count; i++) {
      const c = at.col + dir * i;
      const h1 = sameRow(at, c, `${nameA} pin ${i + 1}`);
      const h3 = holeAtY(c, yB, design, layout);
      if (!h3) {
        fail(`${part.id}: with ${nameA} in ${at.id} the ${nameB} header would land ${lib.rowSpacing} pitches ${dir > 0 ? 'below' : 'above'}, where there are no holes. ` +
          (design.boards.length > 1 ? `On two joined boards, put ${nameA} in row d or e of board 1 with rotation 0.` : `With rotation ${dir > 0 ? 0 : 180} on one board, put ${nameA} in row ${dir > 0 ? 'a or b' : 'i or j'}.`));
      }
      for (const [hdr, h] of [[nameA, h1], [nameB, h3]]) {
        const label = lib.headers[hdr][i];
        pins.push({ key: lib.pinKey ? lib.pinKey(hdr, i) : `${hdr}.${i + 1}`, label, hole: h.id, ...lib.pinInfo(label) });
      }
      const y0 = Math.min(at.y, yB), y1 = Math.max(at.y, yB);
      for (const h of holesInColumn(c, design, layout)) if (h.y > y0 + 0.01 && h.y < y1 - 0.01) covered.push(h.id);
    }
    const cA = at.col, cB = at.col + dir * (count - 1);
    body = { c0: Math.min(cA, cB) - 0.45, c1: Math.max(cA, cB) + 0.45, y0: Math.min(at.y, yB) - 0.6, y1: Math.max(at.y, yB) + 0.6, pin1End: dir > 0 ? 'left' : 'right' };
  } else if (lib.kind === 'single-header') {
    const at = mainAt();
    const keys = lib.pins.map((p) => p.key);
    let order = keys;
    if (part.props?.order) {
      order = String(part.props.order).split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
      if (!(order.length === keys.length && keys.every((k) => order.includes(k)))) fail(`${part.id}: props.order must list each of ${keys.join(', ')} exactly once.`);
    }
    order.forEach((k, i) => {
      const def = lib.pins.find((p) => p.key === k);
      pins.push({ ...def, key: k, label: k, name: k, hole: sameRow(at, at.col + dir * i, `pin ${k}`).id });
    });
    const cA = at.col, cB = at.col + dir * (order.length - 1), up = at.ly <= 4;
    body = { c0: Math.min(cA, cB) - 0.5, c1: Math.max(cA, cB) + 0.5, y0: up ? at.y - 2.5 : at.y + 0.45, y1: up ? at.y - 0.45 : at.y + 2.5, upright: true };
  } else if (lib.kind === 'rail-module') {
    const m = /^\s*(?:(\d)\s*:\s*)?(\d{1,2})\s*$/.exec(String(part.at));
    const k = m && m[1] ? +m[1] : 1, B = layout[k - 1], c = m ? +m[2] : NaN;
    if (!B || !(c >= 1 && c <= B.cols)) fail(`${part.id}: "at" must be a column number${design.boards.length > 1 ? ', optionally with a board prefix like 2:1' : ''} (got "${part.at}").`);
    if (B.rails.length < 4) fail(`${part.id}: a power module needs both rail pairs on one board, and board ${k} has ${B.rails.length ? 'only one pair' : 'none'}. Power the circuit another way (for example the dev board's USB), or add a separate board for the module.`);
    for (const rail of RAILS) pins.push({ key: rail, label: rail, name: rail.replace('-', '−'), hole: hole(k, rail, c, design, layout).id, role: rail.endsWith('+') ? 'supply' : 'gnd', side: rail[0] });
    const toward = c <= B.cols / 2 ? 1 : -1;
    for (let s = 0; s < 4; s++) {
      const cc = c + toward * s;
      if (cc < 1 || cc > B.cols) continue;
      for (const r of [...Object.keys(ROW_Y), ...(cc !== c ? RAILS : [])]) overhang.push(hole(k, r, cc, design, layout).id);
    }
    body = { c0: Math.min(c, c + toward * 3) - 0.5, c1: Math.max(c, c + toward * 3) + 0.5, y0: B.oy - 4.6, y1: B.oy + 15.6 };
  } else if (lib.kind === 'two-lead') {
    const a = parseHole(part.at, design, layout), b = parseHole(part.to, design, layout);
    if (!a || !b) fail(`${part.id}: set "at" and "to" to holes (got "${part.at}" and "${part.to}").`);
    if (a.id === b.id) fail(`${part.id}: both leads can't go in the same hole.`);
    pins.push({ ...lib.leads[0], label: lib.leads[0].key, hole: a.id });
    pins.push({ ...lib.leads[1], label: lib.leads[1].key, hole: b.id });
  } else if (lib.kind === 'tactile') {
    const at = mainAt();
    if (at.row !== 'e') fail(`${part.id}: a push button straddles the centre gap, so "at" must be in row e (got ${at.id}).`);
    for (const [c, side] of [[at.col, '1'], [at.col + 2, '2']]) {
      for (const row of ['e', 'f']) {
        const h = hole(at.board, row, c, design, layout);
        if (!h) fail(`${part.id} doesn't fit: it needs columns ${at.col} and ${at.col + 2}.`);
        pins.push({ key: `${side}${row === 'e' ? 'a' : 'b'}`, label: side, name: `side ${side}`, role: 'switch', hole: h.id });
      }
    }
    body = { c0: at.col - 0.5, c1: at.col + 2.5, y0: at.y - 0.6, y1: at.y + 3.6 };
  }
  return { pins, covered, overhang, body };
}

// ---------- design ----------
export function newDesign({ name = 'Untitled', size = 'full', boards = 1, joined = true, splitRails = false } = {}) {
  if (!SIZES[size]) fail(`Board size must be one of: ${Object.keys(SIZES).join(', ')}.`);
  if (![1, 2].includes(boards)) fail('boards must be 1 or 2.');
  const list = boards === 1
    ? [{ size, rails: 'both', splitRails }]
    : joined
      ? [{ size, rails: 'top', splitRails }, { size, rails: 'bottom', splitRails }]
      : [{ size, rails: 'both', splitRails }, { size, rails: 'both', splitRails }];
  return { version: 2, name, boards: list, parts: [], wires: [], nextWire: 1 };
}
export function normalizeDesign(d) {
  if (!d || typeof d !== 'object') fail('Design must be an object.');
  let boards;
  if (Array.isArray(d.boards) && d.boards.length) boards = d.boards.slice(0, 4).map((b) => ({ size: SIZES[b.size] ? b.size : 'full', rails: RAIL_SETS[b.rails] ? b.rails : 'both', splitRails: !!b.splitRails, ...(typeof b.offset === 'number' ? { offset: b.offset } : {}) }));
  else boards = [{ size: SIZES[d.board] ? d.board : 'full', rails: 'both', splitRails: !!d.splitRails }]; // v1 files
  const out = { version: 2, name: String(d.name || 'Untitled'), boards, parts: [], wires: [], nextWire: 1 };
  out.parts = Array.isArray(d.parts) ? d.parts.filter((p) => p && LIBRARY[p.type] && p.id).map((p) => ({ ...p, props: normalizeProps(LIBRARY[p.type], p.props || {}, true) })) : [];
  out.wires = Array.isArray(d.wires) ? d.wires.filter((w) => w && w.id && w.from && w.to).map((w) => ({ id: w.id, from: w.from, to: w.to, color: WIRE_COLORS.includes(w.color) ? w.color : 'green' })) : [];
  out.nextWire = Math.max(d.nextWire || 1, ...out.wires.map((w) => (+String(w.id).replace(/\D/g, '') || 0) + 1));
  return out;
}
// A saved design's file name (without .json): lowercase letters, digits, - and _ only, so a name can't point outside the folder.
export function designFileName(name) {
  const safe = String(name ?? '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
  if (!safe) fail('Give the design a name with at least one letter or digit.');
  return safe;
}
function normalizeProps(lib, props, lenient = false) {
  const out = {};
  for (const [k, spec] of Object.entries(lib.props || {})) {
    let v = props[k] ?? spec.default;
    if (spec.options && !spec.options.includes(v)) {
      if (lenient) v = spec.default;
      else fail(`Prop "${k}" must be one of: ${spec.options.join(', ')} (got "${v}").`);
    }
    if (k === 'ohms') { v = Number(v); if (!(v > 0)) fail('ohms must be a positive number.'); }
    out[k] = v;
  }
  if (!lenient) {
    const unknown = Object.keys(props).filter((k) => !(k in (lib.props || {})));
    if (unknown.length) fail(`Unknown prop(s) ${unknown.join(', ')}. Valid: ${Object.keys(lib.props || {}).join(', ') || 'none'}.`);
  }
  return out;
}

function describeOcc(o) {
  if (o.kind === 'pin') return `${o.by} pin ${o.pin} is there`;
  if (o.kind === 'wire') return `wire ${o.by} ends there`;
  if (o.kind === 'covered') return `it's under ${o.by}'s board`;
  return o.by;
}
export function occupancy(design, { exceptPart, exceptWire } = {}) {
  const layout = boardLayout(design), occ = new Map();
  for (const p of design.parts) {
    if (p.id === exceptPart) continue;
    let fp; try { fp = footprint(p, design, layout); } catch { continue; }
    for (const x of fp.pins) occ.set(x.hole, { by: p.id, kind: 'pin', pin: x.key });
    for (const h of fp.covered) if (!occ.has(h)) occ.set(h, { by: p.id, kind: 'covered' });
  }
  for (const w of design.wires) {
    if (w.id === exceptWire) continue;
    for (const h of [w.from, w.to]) if (!occ.has(h) || occ.get(h).kind === 'covered') occ.set(h, { by: w.id, kind: 'wire' });
  }
  return occ;
}
function validatePlacement(part, design) {
  const fp = footprint(part, design);
  const occ = occupancy(design, { exceptPart: part.id });
  const clash = fp.pins.filter((p) => occ.has(p.hole)).map((p) => `${p.key} → ${p.hole} (${describeOcc(occ.get(p.hole))})`);
  for (const h of fp.covered) { const o = occ.get(h); if (o && o.kind === 'pin') clash.push(`the board would sit on ${o.by}'s pin at ${h}`); }
  if (clash.length) fail(`${part.id} can't go there: ${clash.slice(0, 6).join('; ')}${clash.length > 6 ? `; and ${clash.length - 6} more` : ''}.`);
  return fp;
}
export function placePart(design, { type, id, at, rotation = 0, props = {}, to }) {
  const lib = LIBRARY[type];
  if (!lib) fail(`Unknown part type "${type}". Available: ${Object.keys(LIBRARY).join(', ')}.`);
  if (id && design.parts.some((p) => p.id === id)) fail(`There's already a part called ${id}.`);
  if (!id) { let k = 1; while (design.parts.some((p) => p.id === lib.prefix + k)) k++; id = lib.prefix + k; }
  if (!/^[A-Za-z][\w-]{0,15}$/.test(id)) fail('Part ids must start with a letter and use letters, digits, _ or - (max 16 chars).');
  const part = { id, type, at: String(at), rotation: rotation === 180 ? 180 : 0, props: normalizeProps(lib, props) };
  if (lib.kind === 'two-lead') part.to = String(to ?? '');
  validatePlacement(part, design);
  design.parts.push(part);
  return part;
}
export function movePart(design, { id, at, rotation, to }) {
  const i = design.parts.findIndex((p) => p.id === id);
  if (i < 0) fail(`No part called ${id}.`);
  const part = { ...design.parts[i] };
  if (at !== undefined) part.at = String(at);
  if (rotation !== undefined) part.rotation = rotation === 180 ? 180 : 0;
  if (to !== undefined) part.to = String(to);
  validatePlacement(part, design);
  design.parts[i] = part;
  return part;
}
export function setPartProps(design, { id, props }) {
  const part = design.parts.find((p) => p.id === id);
  if (!part) fail(`No part called ${id}.`);
  const next = { ...part, props: normalizeProps(LIBRARY[part.type], { ...part.props, ...props }) };
  validatePlacement(next, design);
  Object.assign(part, next);
  return part;
}
export function removePart(design, { id }) {
  const i = design.parts.findIndex((p) => p.id === id);
  if (i < 0) fail(`No part called ${id}.`);
  design.parts.splice(i, 1);
}

// ---------- wires ----------
function findPins(fp, partId, name) {
  const q = String(name).trim().toUpperCase().replace(/\s+/g, '');
  const num = q.replace(/^(GPIO|IO|GP)(\d+)$/, '$2');
  const aliases = {
    GND: 'G', '3.3V': '3V3', '3V': '3V3', '3V3(OUT)': '3V3', VBUS: '5V', '5V': 'VBUS', EN: 'RST', '3V3_EN': '3V3EN', ADC_VREF: 'VREF',
    ANODE: 'A', CATHODE: 'K', '+': 'A', '-': 'K', VCC: 'VDD', VDD: 'VCC', OUT: 'DATA', SIG: 'DATA', DAT: 'DATA',
  };
  for (const c of [q, num, aliases[q]].filter(Boolean)) {
    const byKey = fp.pins.filter((p) => p.key.toUpperCase() === c);
    if (byKey.length) return byKey;
    const byLabel = fp.pins.filter((p) => String(p.label).toUpperCase() === c);
    if (byLabel.length) return byLabel;
    const byGpio = fp.pins.filter((p) => p.role === 'gpio' && String(p.gpio) === c);
    if (byGpio.length) return byGpio;
  }
  if (q === 'GND') { const g = fp.pins.filter((p) => /gnd/.test(p.role)); if (g.length) return g; }
  fail(`${partId} has no pin "${name}". Its pins: ${[...new Set(fp.pins.map((p) => p.name))].join(', ')}.`);
}
function overhangSet(design, layout) {
  const s = new Set();
  for (const p of design.parts) { try { footprint(p, design, layout).overhang.forEach((h) => s.add(h)); } catch { /* skip */ } }
  return s;
}
function resolveEnd(ref, design, occ, near, towardRail) {
  const layout = boardLayout(design), avoid = overhangSet(design, layout);
  const s = String(ref ?? '').trim();
  const h = parseHole(s, design, layout);
  if (h) {
    if (occ.has(h.id)) fail(`Hole ${h.id} is taken: ${describeOcc(occ.get(h.id))}.`);
    return { hole: h.id, via: h.id };
  }
  const rail = /^(?:(\d)\s*:\s*)?(T\+|T-|B\+|B-)$/i.exec(s);
  if (rail) {
    const r = rail[2].toUpperCase();
    const n = near ? parseHole(near, design, layout) : null;
    const boards = rail[1] ? [layout[+rail[1] - 1]].filter(Boolean) : layout;
    const cands = [];
    for (const B of boards) {
      if (!B.rails.includes(r)) continue;
      for (let c = 1; c <= B.cols; c++) {
        const id = prefix(B.index) + r + c;
        if (occ.has(id) || avoid.has(id)) continue;
        const y = B.oy + RAIL_Y[r];
        cands.push({ id, d: n ? Math.abs(c - n.col) + Math.abs(y - n.y) * 0.5 : c });
      }
    }
    if (!cands.length) fail(`No free hole on a ${r} rail${rail[1] ? ` of board ${rail[1]}` : ''}. ${boards.some((B) => B.rails.includes(r)) ? '' : 'That board has no such rail.'}`.trim());
    cands.sort((x, y) => x.d - y.d);
    return { hole: cands[0].id, via: r };
  }
  const pm = /^([A-Za-z][\w-]*)\.(.+)$/.exec(s);
  if (pm) {
    const part = design.parts.find((p) => p.id.toUpperCase() === pm[1].toUpperCase());
    if (!part) fail(`No part called ${pm[1]}.`);
    const fp = footprint(part, design, layout);
    const matches = findPins(fp, part.id, pm[2]);
    if (towardRail && matches.length > 1) {
      // Prefer the pin nearest the rail the wire is heading for.
      const ys = layout.filter((B) => B.rails.includes(towardRail)).map((B) => B.oy + RAIL_Y[towardRail]);
      const dist = (pin) => Math.min(...ys.map((y) => Math.abs(parseHole(pin.hole, design, layout).y - y)));
      if (ys.length) matches.sort((a, b) => dist(a) - dist(b));
    }
    const tried = [];
    for (const pin of matches) {
      const ph = parseHole(pin.hole, design, layout), strip = stripOf(ph, design, layout);
      const free = stripHoles(strip, design, layout).filter((x) => !occ.has(x) && !avoid.has(x)).map((x) => parseHole(x, design, layout));
      if (!free.length) { tried.push(`${pin.key} (${describeStrip(strip, design)})`); continue; }
      free.sort((x, y) => (Math.abs(x.y - ph.y) + Math.abs(x.col - ph.col)) - (Math.abs(y.y - ph.y) + Math.abs(y.col - ph.col)));
      return { hole: free[0].id, via: `${part.id}.${pin.name}` };
    }
    fail(`No free hole left for ${part.id}.${matches[0].name}: every hole in the strip of ${tried.join(', ')} is taken or under a board. Move a part, or use two joined boards.`);
  }
  fail(`Couldn't read "${s}". Use a hole (a12, T+5, 2:b7), a rail (T+, B-, 2:B+) or a part pin (U1.GPIO8, U2.SDA).`);
}
function autoColor(design, holes) {
  const a = analyze(design), layout = boardLayout(design);
  const nets = holes.map((h) => a.netByStrip.get(stripOf(parseHole(h, design, layout), design, layout))).filter(Boolean);
  const pins = nets.flatMap((n) => n.pins);
  if (nets.some((n) => n.ground) || pins.some((p) => /gnd/.test(p.role))) return 'black';
  // The net's voltage: its sources and supply pins if it has any, else a guess from what the inputs on it accept.
  const known = nets.flatMap((n) => n.sources.map((s) => s.volts)).concat(pins.filter((p) => p.role === 'power' && p.volts).map((p) => p.volts));
  const inputs = pins.filter((p) => p.role === 'power-in');
  const v = known.length ? Math.max(...known) : inputs.length ? (inputs.every((p) => (p.min ?? 3.3) <= 3.3) ? 3.3 : 5) : null;
  if (v !== null) return v >= 5 ? 'red' : 'orange';
  if (pins.some((p) => p.role === 'sda')) return 'blue';
  if (pins.some((p) => p.role === 'scl')) return 'yellow';
  if (pins.some((p) => p.role === 'uart-tx')) return 'white';
  if (pins.some((p) => p.role === 'uart-rx')) return 'purple';
  return 'green';
}
export function addWire(design, { from, to, color }) {
  if (color && !WIRE_COLORS.includes(color)) fail(`Colour must be one of: ${WIRE_COLORS.join(', ')}.`);
  const occ = occupancy(design);
  const isRail = (r) => /^(?:\d\s*:\s*)?(T\+|T-|B\+|B-)$/i.test(String(r).trim());
  let A, B;
  const railName = (r) => String(r).trim().toUpperCase().replace(/^\d\s*:\s*/, '');
  if (isRail(from) && !isRail(to)) { B = resolveEnd(to, design, occ, null, railName(from)); occ.set(B.hole, { by: 'new', kind: 'wire' }); A = resolveEnd(from, design, occ, B.hole); }
  else { A = resolveEnd(from, design, occ, null, isRail(to) ? railName(to) : null); occ.set(A.hole, { by: 'new', kind: 'wire' }); B = resolveEnd(to, design, occ, A.hole); }
  const layout = boardLayout(design);
  const sa = stripOf(parseHole(A.hole, design, layout), design, layout), sb = stripOf(parseHole(B.hole, design, layout), design, layout);
  if (sa === sb) fail(`Both ends would be in the same strip (${describeStrip(sa, design)}), which is already connected. The wire isn't needed.`);
  const wire = { id: 'W' + design.nextWire++, from: A.hole, to: B.hole, color: color || autoColor(design, [A.hole, B.hole]) };
  design.wires.push(wire);
  return { ...wire, via: [A.via, B.via] };
}
export function moveWireEnd(design, { id, end, to }) {
  const w = design.wires.find((x) => x.id === id);
  if (!w) fail(`No wire called ${id}.`);
  if (!['from', 'to'].includes(end)) fail('end must be "from" or "to".');
  const h = parseHole(to, design);
  if (!h) fail(`"${to}" isn't a hole on this design.`);
  const occ = occupancy(design, { exceptWire: id });
  if (occ.has(h.id)) fail(`Hole ${h.id} is taken: ${describeOcc(occ.get(h.id))}.`);
  const other = end === 'from' ? w.to : w.from;
  if (h.id === other) fail('Both ends of a wire can\'t share a hole.');
  w[end] = h.id;
  return w;
}
export function setWireColor(design, { id, color }) {
  const w = design.wires.find((x) => x.id === id);
  if (!w) fail(`No wire called ${id}.`);
  if (!WIRE_COLORS.includes(color)) fail(`Colour must be one of: ${WIRE_COLORS.join(', ')}.`);
  w.color = color;
  return w;
}
export function removeWire(design, { id }) {
  const i = design.wires.findIndex((w) => w.id === id);
  if (i < 0) fail(`No wire called ${id}.`);
  design.wires.splice(i, 1);
}
export function removeWires(design, ids) {
  if (!Array.isArray(ids) || !ids.length) fail('Give at least one wire id to remove.');
  const seen = new Set();
  for (const id of ids) {
    if (!design.wires.some((w) => w.id === id)) fail(`No wire called ${id}.`);
    seen.add(id);
  }
  design.wires = design.wires.filter((w) => !seen.has(w.id));
  return [...seen];
}

// ---------- routing ----------
// Weights are in pitch units (0.1 in).
export const ROUTE_WEIGHTS = { overPart: 6, crossing: 2, straight: -1, partMargin: 0.6, endMargin: 0.5, candidates: 12 };

const segSide = (P, Q, R) => { const c = (Q.x - P.x) * (R.y - P.y) - (Q.y - P.y) * (R.x - P.x); return Math.abs(c) < 1e-9 ? 0 : Math.sign(c); };
const segmentsCross = (A, B, C, D) => segSide(A, B, C) * segSide(A, B, D) < 0 && segSide(C, D, A) * segSide(C, D, B) < 0;

// Liang-Barsky segment vs axis-aligned bounding box check (strict interior intersection).
function segmentHitsBox(A, B, box) {
  const dx = B.x - A.x, dy = B.y - A.y;
  let t0 = 0, t1 = 1;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-dx, A.x - box.c0) && clip(dx, box.c1 - A.x) && clip(-dy, A.y - box.y0) && clip(dy, box.y1 - A.y) && (t1 - t0 > 1e-6);
}

function underPartHoles(design, layout) {
  const under = new Set();
  for (const part of design.parts) {
    try { const fp = footprint(part, design, layout); for (const h of [...fp.covered, ...fp.overhang]) under.add(h); } catch { /* bad placement is reported by analyze */ }
  }
  return under;
}

function partBodyBoxes(design, layout, { onlyUncovered = false } = {}) {
  const boxes = [];
  for (const part of design.parts) {
    try {
      const fp = footprint(part, design, layout);
      if (!fp.body) continue;
      if (onlyUncovered && (fp.covered.length || fp.overhang.length)) continue;
      boxes.push(fp.body);
    } catch { /* bad placement is reported by analyze */ }
  }
  return boxes;
}

function holesCrossedOverPts(A, B, underPts) {
  const W = ROUTE_WEIGHTS, dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy);
  let hits = 0;
  if (len > 2 * W.endMargin) {
    for (const p of underPts) {
      const t = ((p.x - A.x) * dx + (p.y - A.y) * dy) / len; // distance along the wire
      if (t >= W.endMargin && t <= len - W.endMargin && Math.abs((p.x - A.x) * dy - (p.y - A.y) * dx) / len <= W.partMargin) hits++;
    }
  }
  return hits;
}

function buildScoreCtx(design, layout = boardLayout(design)) {
  const cache = new Map();
  const pt = (id) => {
    let p = cache.get(id);
    if (p === undefined) { const h = parseHole(id, design, layout); p = h ? { x: h.col, y: h.y } : null; cache.set(id, p); }
    return p;
  };
  const underPts = [...underPartHoles(design, layout)].map(pt).filter(Boolean);
  const boxes = partBodyBoxes(design, layout, { onlyUncovered: true });
  const wireSegs = design.wires.map((w) => [pt(w.from), pt(w.to)]).filter(([C, D]) => C && D);
  return { layout, pt, underPts, boxes, wireSegs };
}

// Neatness cost of a wire between two holes: lower is tidier. Length, a bonus for running straight along a
// row or column, a penalty per hole under a part that the wire passes over, a penalty for crossing upright/tactile
// part bodies, and one per wire it crosses.
export function scoreWire(design, fromHole, toHole, ctx = null) {
  const W = ROUTE_WEIGHTS, c = ctx || buildScoreCtx(design);
  const A = c.pt(fromHole), B = c.pt(toHole), dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy);
  let cost = len;
  if (A.x === B.x || A.y === B.y) cost += W.straight;

  cost += holesCrossedOverPts(A, B, c.underPts) * W.overPart;
  for (const box of c.boxes) {
    if (segmentHitsBox(A, B, box)) cost += 2 * W.overPart;
  }

  for (const [C, D] of c.wireSegs) {
    if (segmentsCross(A, B, C, D)) cost += W.crossing; // proper crossing only
  }
  return cost;
}

// Layout neatness metrics for agents and visual polish passes.
export function layoutMetrics(design, analysis = analyze(design)) {
  const layout = boardLayout(design);
  const pt = (id) => { const h = parseHole(id, design, layout); return h ? { x: h.col, y: h.y } : null; };
  const underPts = [...underPartHoles(design, layout)].map(pt).filter(Boolean);
  const boxes = partBodyBoxes(design, layout);
  const valid = design.wires.map((w) => ({ w, A: pt(w.from), B: pt(w.to) })).filter((x) => x.A && x.B);
  const crossingPairs = [];
  for (let i = 0; i < valid.length; i++) {
    for (let j = i + 1; j < valid.length; j++) {
      if (segmentsCross(valid[i].A, valid[i].B, valid[j].A, valid[j].B)) crossingPairs.push([valid[i].w.id, valid[j].w.id]);
    }
  }
  const wiresOverParts = [];
  let totalWireLength = 0, straightWires = 0, longestWire = null;
  const powerColorMismatches = [];
  for (const { w, A, B } of valid) {
    const len = Math.hypot(B.x - A.x, B.y - A.y);
    totalWireLength += len;
    if (A.x === B.x || A.y === B.y) straightWires++;
    if (!longestWire || len > longestWire.length) longestWire = { id: w.id, from: w.from, to: w.to, length: Math.round(len * 10) / 10 };
    if (holesCrossedOverPts(A, B, underPts) > 0 || boxes.some((b) => segmentHitsBox(A, B, b))) wiresOverParts.push(w.id);
    const net = analysis.netByStrip.get(stripOf(parseHole(w.from, design, layout), design, layout));
    if (net) {
      if (net.ground && w.color !== 'black') powerColorMismatches.push({ id: w.id, color: w.color, expected: 'black', net: net.name });
      else if (!net.ground && net.volts === 5 && w.color !== 'red') powerColorMismatches.push({ id: w.id, color: w.color, expected: 'red', net: net.name });
      else if (!net.ground && net.volts === 3.3 && w.color !== 'orange' && w.color !== 'red') powerColorMismatches.push({ id: w.id, color: w.color, expected: 'orange', net: net.name });
    }
  }
  return {
    parts: design.parts.length,
    wires: design.wires.length,
    wireCrossings: crossingPairs.length,
    crossingPairs,
    wiresOverParts,
    straightWires,
    totalWireLength: Math.round(totalWireLength * 10) / 10,
    avgWireLength: valid.length ? Math.round((totalWireLength / valid.length) * 10) / 10 : 0,
    longestWire,
    powerColorMismatches,
  };
}

// An endpoint is one exact hole, or a set of strips the router may pick a free hole from.
function endpointOf(ref, design, layout) {
  const s = String(ref ?? '').trim();
  const h = parseHole(s, design, layout);
  if (h) return { label: s, strips: [stripOf(h, design, layout)], hole: h.id };
  const rail = /^(?:(\d)\s*:\s*)?(T\+|T-|B\+|B-)$/i.exec(s);
  if (rail) {
    const name = rail[2].toUpperCase(), strips = new Set();
    for (const B of rail[1] ? layout.filter((x) => x.index === +rail[1]) : layout) {
      if (!B.rails.includes(name)) continue;
      for (let c = 1; c <= B.cols; c++) strips.add(stripOf(parseHole(prefix(B.index) + name + c, design, layout), design, layout));
    }
    if (!strips.size) fail(`There is no ${name} rail${rail[1] ? ` on board ${rail[1]}` : ''} in this design.`);
    return { label: s, strips: [...strips], hole: null, rail: true };
  }
  const pm = /^([A-Za-z][\w-]*)\.(.+)$/.exec(s);
  if (pm) {
    const part = design.parts.find((p) => p.id.toUpperCase() === pm[1].toUpperCase());
    if (!part) fail(`No part called ${pm[1]}.`);
    const pins = findPins(footprint(part, design, layout), part.id, pm[2]);
    return { label: s, strips: [...new Set(pins.map((p) => stripOf(parseHole(p.hole, design, layout), design, layout)))], hole: null };
  }
  fail(`Couldn't read "${s}". Use a hole (a12, T+5, 2:b7), a rail (T+, B-, 2:B+) or a part pin (U1.GPIO8, U2.SDA).`);
}

function resolveGroup(refs, n, design, layout, occ) {
  if (!Array.isArray(refs) || refs.length < 2) fail(`Net ${n} needs at least two endpoints.`);
  return refs.map((r) => {
    try {
      const ep = endpointOf(r, design, layout);
      if (ep.hole && occ.has(ep.hole)) fail(`Hole ${ep.hole} is taken: ${describeOcc(occ.get(ep.hole))}.`);
      return ep;
    } catch (e) {
      if (e instanceof ModelError) throw new ModelError(`Net ${n}: ${e.message}`);
      throw e;
    }
  });
}

// Endpoints are connected when any of their strips already share a net; returns the endpoint sets.
function routeComponents(eps, analysis) {
  const keyOf = (st) => analysis.netByStrip.get(st)?.root ?? st;
  const parent = eps.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i]; return i; };
  const owner = new Map();
  eps.forEach((ep, i) => {
    for (const k of new Set(ep.strips.map(keyOf))) {
      if (owner.has(k)) parent[find(i)] = find(owner.get(k)); else owner.set(k, i);
    }
  });
  const comps = new Map();
  eps.forEach((ep, i) => { const r = find(i); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(ep); });
  return [...comps.values()];
}

const railLabel = (strip) => { const [k, s] = strip.split(':'); return prefix(+k) + s.slice(0, 2); };

// Power mode: groups that wire every ground pin to a ground rail and every supply pin to a rail of a fitting voltage.
function powerJobs(design, layout, A, userJobs = []) {
  const holePt = (h) => { const p = parseHole(h, design, layout); return { x: p.col, y: p.y }; };
  const railEp = (strips) => ({ label: railLabel(strips[0]), strips, hole: null, rail: true });
  // The rail with the least total distance to the endpoints it will serve, so it sits by the parts rather than
  // by whichever endpoint happens to come first.
  const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const nearHoles = (strip) => stripHoles(strip, design, layout).map(holePt);
  const epDistToRail = (ep, r) => {
    const rp = nearHoles(r.strip), ps = ep.strips.flatMap(nearHoles);
    return Math.min(...ps.flatMap((p) => rp.map((q) => dist2(p, q))));
  };
  const closestTo = (list, eps) => {
    const cost = (r) => eps.reduce((s, ep) => s + epDistToRail(ep, r), 0);
    return list.map((r) => ({ r, c: cost(r) })).sort((a, b) => a.c - b.c || (a.r.strip < b.r.strip ? -1 : 1))[0].r;
  };
  const pickRails = (list, eps, forcedStrips = new Set(), maxRails = list.length) => {
    if (!list.length) return [];
    const chosen = new Map();
    for (const r of list) {
      if (chosen.size >= maxRails) break;
      if (forcedStrips.has(r.strip)) chosen.set(r.strip, r);
    }
    if (eps.length) {
      const counts = new Map();
      for (const ep of eps) {
        const best = list.map((r) => ({ r, d: epDistToRail(ep, r) }))
          .sort((a, b) => a.d - b.d || (a.r.strip < b.r.strip ? -1 : 1))[0].r;
        counts.set(best.strip, (counts.get(best.strip) || 0) + 1);
      }
      const byNeed = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      for (const [st] of byNeed) {
        if (chosen.size >= maxRails) break;
        if (!chosen.has(st)) chosen.set(st, list.find((r) => r.strip === st));
      }
    }
    return [...chosen.values()].sort((a, b) => (a.strip < b.strip ? -1 : 1));
  };
  const labels = (eps) => eps.map((e) => e.label);

  const userRailStrips = new Set();
  for (const j of userJobs) for (const ep of j.eps) if (ep.rail) for (const st of ep.strips) userRailStrips.add(st);

  const rails = [];
  for (const B of layout) for (const name of B.rails) {
    const strips = new Set();
    for (let c = 1; c <= B.cols; c++) strips.add(stripOf(parseHole(prefix(B.index) + name + c, design, layout), design, layout));
    for (const strip of strips) {
      const net = A.netByStrip.get(strip);
      rails.push({ strip, name, ground: !!net?.ground, volts: net && !net.ground && net.sources.length ? net.sources[0].volts : null });
    }
  }

  const gndEps = [], consumers = [], usb = [];
  for (const L of A.layout.filter((x) => x.lib.kind !== 'rail-module')) {
    const id = L.part.id;
    if (L.pins.some((p) => p.role === 'gnd' || p.role === 'gnd-in')) gndEps.push(endpointOf(`${id}.GND`, design, layout));
    for (const p of L.pins) if (p.role === 'power-in') consumers.push({ ref: `${id}.${p.name}`, min: p.min, max: p.max });
    if (L.lib.mcu) {
      const mode = L.part.props.power, sup = supplyOf(L.lib), feed = sup.feeds[mode];
      if (mode === 'usb') for (const [label, volts] of sup.usb) usb.push({ ref: `${id}.${label}`, volts });
      else if (feed) consumers.push({ ref: `${id}.${feed.pin}`, min: feed.min, max: feed.max });
    }
  }

  const jobs = [], notes = [];
  if (gndEps.length) {
    const minus = rails.filter((r) => r.name.endsWith('-'));
    const forcedMinus = new Set(minus.filter((r) => userRailStrips.has(r.strip)).map((r) => r.strip));
    let grounded = rails.filter((r) => r.ground);
    if (!grounded.length) {
      grounded = pickRails(minus, gndEps, forcedMinus);
    } else if (forcedMinus.size) {
      const have = new Set(grounded.map((r) => r.strip));
      for (const r of minus) if (forcedMinus.has(r.strip) && !have.has(r.strip)) grounded.push(r);
    }
    const eps = [...gndEps, ...grounded.map((r) => railEp([r.strip]))];
    if (eps.length > 1) jobs.push({ eps, tag: 'Power', given: labels(eps) });
  }

  if (consumers.length) {
    const avail = new Set([...rails.filter((r) => r.volts !== null).map((r) => r.volts), ...usb.map((u) => u.volts)]);
    if (!avail.size) fail('Nothing here supplies power. Place an MB102 or power the ESP32 over USB.');
    const byVolts = new Map();
    for (const c of consumers) {
      const v = [3.3, 5].find((x) => avail.has(x) && x >= c.min && x <= c.max);
      if (v === undefined) fail(`No supply fits ${c.ref} (${c.min === c.max ? c.min : `${c.min}-${c.max}`} V). Available: ${[...avail].sort((a, b) => a - b).map((x) => `${x} V`).join(', ')}. Use a source in that range or a different part.`);
      if (!byVolts.has(v)) byVolts.set(v, []);
      byVolts.get(v).push(endpointOf(c.ref, design, layout));
    }
    const used = new Set();
    const voltsList = [...byVolts.keys()].sort((a, b) => a - b);
    let remainingUnpowered = voltsList.filter((v) => !rails.some((r) => r.volts === v)).length;
    for (const v of voltsList) {
      const powered = rails.filter((r) => r.volts === v);
      if (powered.length) {
        const eps = [...byVolts.get(v), railEp(powered.map((r) => r.strip))];
        jobs.push({ eps, tag: 'Power', given: labels(eps) });
        continue;
      }
      const src = usb.find((u) => u.volts === v), srcEp = endpointOf(src.ref, design, layout);
      const spare = rails.filter((r) => r.name.endsWith('+') && r.volts === null && !r.ground && !used.has(r.strip));
      if (!spare.length) fail(`No spare + rail to carry ${v} V from ${src.ref}. Use a board with more rails, or wire it by hand.`);
      const maxRails = Math.max(1, spare.length - (remainingUnpowered - 1));
      remainingUnpowered--;
      const forcedPlus = voltsList.length === 1
        ? new Set(spare.filter((r) => userRailStrips.has(r.strip)).map((r) => r.strip))
        : new Set();
      const cons = byVolts.get(v);
      let chosen = pickRails(spare, cons, forcedPlus, maxRails);
      if (chosen.length === 1 && !forcedPlus.size) {
        const srcRail = closestTo(spare, [srcEp]);
        if (chosen[0].strip !== srcRail.strip && cons.length >= 2 && maxRails >= 2) {
          chosen = [srcRail, chosen[0]].sort((a, b) => (a.strip < b.strip ? -1 : 1));
        } else {
          chosen = [closestTo(spare, [srcEp, ...cons])];
        }
      }
      for (const r of chosen) used.add(r.strip);
      notes.push(`fed ${chosen.map((r) => railLabel(r.strip)).join(', ')} from ${src.ref}`);
      const eps = [srcEp, ...chosen.map((r) => railEp([r.strip])), ...cons];
      jobs.push({ eps, tag: 'Power', given: labels(eps) });
    }
  }
  if (!jobs.length) notes.push('No ground or supply pins to wire.');
  return { jobs, notes };
}

// Mutates `design` as it goes, so a failure part-way leaves it half-routed. Call it only through
// mutate() in server.js, which works on a copy and commits on success.
export function routeNets(design, { nets = [], power = false } = {}) {
  if (!nets.length && !power) fail('Give at least one net, or set power to true.');
  const layout = boardLayout(design);
  const userJobs = nets.map((refs, i) => ({ eps: resolveGroup(refs, i + 1, design, layout, occupancy(design)), tag: `Net ${i + 1}`, given: refs }));
  const wires = [], satisfied = [], notes = [];
  const jobs = [];
  if (power) { const pj = powerJobs(design, layout, analyze(design), userJobs); jobs.push(...pj.jobs); notes.push(...pj.notes); }
  jobs.push(...userJobs);
  const at = (h) => parseHole(h, design, layout);
  const centre = (holes) => ({ col: holes.reduce((s, h) => s + at(h).col, 0) / holes.length, y: holes.reduce((s, h) => s + at(h).y, 0) / holes.length });
  const scoreCtx = buildScoreCtx(design, layout);
  const avoid = overhangSet(design, layout);

  jobs.forEach(({ eps, tag, given }) => {
    let added = 0;
    const mine = new Set(); // holes this job's own wires already use
    for (;;) {
      const comps = routeComponents(eps, analyze(design));
      if (comps.length === 1) { if (!added) satisfied.push(given); break; }
      const occ = occupancy(design);
      const free = (strip) => stripHoles(strip, design, layout).filter((h) => !occ.has(h) && !avoid.has(h));
      // Every candidate hole of a component, optionally pruning long strips towards a point.
      // mode: 'all' | 'rail' (rail endpoints only) | 'railOrTied' (rail endpoints or pins internally tied across boards).
      const candidates = (comp, toward, mode = 'all') => {
        const out = [];
        for (const ep of comp) {
          if (mode === 'rail' && !ep.rail) continue;
          if (mode === 'railOrTied' && !ep.rail && new Set(ep.strips.map((s) => s.split(':')[0])).size <= 1) continue;
          if (ep.hole && mine.has(ep.hole)) { out.push(...free(ep.strips[0])); continue; } // already wired: any free hole of its strip is the same net
          if (ep.hole) { if (occ.has(ep.hole)) fail(`${tag}: Hole ${ep.hole} is taken: ${describeOcc(occ.get(ep.hole))}.`); out.push(ep.hole); continue; }
          for (const st of ep.strips) {
            let hs = free(st);
            if (toward && hs.length > ROUTE_WEIGHTS.candidates) {
              const d = (h) => Math.hypot(at(h).col - toward.col, at(h).y - toward.y);
              const edges = ep.rail ? [...hs.slice(0, 2), ...hs.slice(-2)] : [];
              const near = [...hs].sort((a, b) => d(a) - d(b) || (a < b ? -1 : 1)).slice(0, ROUTE_WEIGHTS.candidates);
              hs = [...near, ...edges];
            }
            out.push(...hs);
          }
        }
        return [...new Set(out)];
      };
      const all = comps.map((c) => candidates(c, null));
      comps.forEach((c, i) => { if (!all[i].length) fail(`${tag}: No free hole left for ${c[0].label}. Move a part, or use two joined boards.`); });
      // With a rail in the group, wire each piece to the rail (as on a real board) instead of chaining pin to
      // pin. When joining two rail-bearing components, allow rail-to-rail or internally-tied-pin-to-rail links.
      const hasRail = comps.map((c) => c.some((ep) => ep.rail));
      const search = (railFirst) => {
        let best = null;
        const tryPairs = (xs, ys) => {
          for (const hx of xs) for (const hy of ys) {
            if (hx === hy) continue;
            const score = scoreWire(design, hx, hy, scoreCtx), key = `${hx}|${hy}`;
            if (!best || score < best.score || (score === best.score && key < best.key)) best = { score, key, from: hx, to: hy };
          }
        };
        for (let i = 0; i < comps.length; i++) for (let j = i + 1; j < comps.length; j++) {
          if (railFirst && !hasRail[i] && !hasRail[j]) continue;
          const ci = centre(all[i]), cj = centre(all[j]);
          if (railFirst && hasRail[i] && hasRail[j]) {
            tryPairs(candidates(comps[i], cj, 'rail'), candidates(comps[j], ci, 'railOrTied'));
            tryPairs(candidates(comps[i], cj, 'railOrTied'), candidates(comps[j], ci, 'rail'));
          } else {
            const xs = candidates(comps[i], cj, railFirst && hasRail[i] ? 'rail' : 'all');
            const ys = candidates(comps[j], ci, railFirst && hasRail[j] ? 'rail' : 'all');
            tryPairs(xs, ys);
          }
        }
        return best;
      };
      const best = (hasRail.some(Boolean) && search(true)) || search(false);
      if (!best) fail(`${tag}: Couldn't find two free holes to join ${comps.map((c) => c[0].label).join(' and ')}. Move a part, or use two joined boards.`);
      try { const w = addWire(design, { from: best.from, to: best.to }); wires.push(w); mine.add(w.from).add(w.to); scoreCtx.wireSegs.push([scoreCtx.pt(w.from), scoreCtx.pt(w.to)]); }
      catch (e) { if (e instanceof ModelError) throw new ModelError(`${tag}: ${e.message}`); throw e; }
      added++;
    }
  });
  return { wires, satisfied, notes };
}

// ---------- analysis ----------
class UF {
  constructor() { this.p = new Map(); }
  find(a) { while (this.p.has(a)) a = this.p.get(a); return a; }
  union(a, b) { a = this.find(a); b = this.find(b); if (a !== b) this.p.set(b, a); }
}

export function analyze(design) {
  const layoutB = boardLayout(design);
  const H = (id) => parseHole(id, design, layoutB);
  const S = (id) => stripOf(H(id), design, layoutB);
  const checks = [];
  const add = (level, code, message, holes = []) => checks.push({ level, code, message, holes });
  const layout = [];
  for (const part of design.parts) {
    try { layout.push({ part, lib: LIBRARY[part.type], ...footprint(part, design, layoutB) }); }
    catch (e) { add('error', 'bad-placement', e.message); }
  }

  const uf = new UF();
  for (const w of design.wires) if (H(w.from) && H(w.to)) uf.union(S(w.from), S(w.to));
  for (const L of layout) for (const tie of L.lib.ties || []) {
    const ps = L.pins.filter((p) => p.label === tie);
    for (let i = 1; i < ps.length; i++) uf.union(S(ps[0].hole), S(ps[i].hole));
  }
  const nets = new Map();
  const netFor = (strip) => {
    const r = uf.find(strip);
    if (!nets.has(r)) nets.set(r, { root: r, strips: new Set(), pins: [], wires: [], sources: [], ground: false });
    const n = nets.get(r); n.strips.add(strip); return n;
  };
  for (const L of layout) for (const pin of L.pins) { pin.part = L.part.id; pin.net = netFor(S(pin.hole)); pin.net.pins.push(pin); }
  for (const w of design.wires) {
    if (!H(w.from) || !H(w.to)) { add('error', 'bad-wire', `Wire ${w.id} has an end that isn't a hole on this design (${w.from} → ${w.to}).`); continue; }
    const n = netFor(S(w.from)); netFor(S(w.to)); n.wires.push(w.id);
  }

  // supplies
  const mcus = layout.filter((L) => L.lib.mcu);
  for (const L of layout) {
    if (L.lib.kind === 'rail-module') for (const pin of L.pins) {
      if (pin.role === 'gnd') pin.net.ground = true;
      else { const v = L.part.props[pin.side === 'T' ? 'top' : 'bottom']; if (v !== 'off') pin.net.sources.push({ volts: v === '5V' ? 5 : 3.3, by: `${L.part.id}.${pin.key}` }); }
    }
    if (L.lib.mcu) for (const pin of L.pins) if (pin.role === 'gnd') pin.net.ground = true;
  }
  const pinOf = (L, label) => L.pins.find((p) => p.label === label);
  const powered = new Map();
  const outputs = (L, list) => { for (const [label, volts] of list) pinOf(L, label).net.sources.push({ volts, by: `${L.part.id}.${label}` }); };
  for (const L of mcus) if (L.part.props.power === 'usb') { powered.set(L.part.id, true); outputs(L, supplyOf(L.lib).usb); }
  for (const L of mcus) {
    const feed = supplyOf(L.lib).feeds[L.part.props.power];
    if (!feed) continue;
    const ok = pinOf(L, feed.pin).net.sources.some((s) => s.volts >= feed.min && s.volts <= feed.max);
    powered.set(L.part.id, ok);
    if (ok) outputs(L, feed.out);
  }

  const netList = [...nets.values()].filter((n) => n.pins.length || n.wires.length);
  const netByStrip = new Map();
  for (const n of netList) for (const s of n.strips) netByStrip.set(s, n);
  let gnd = 0;
  netList.forEach((n, i) => {
    n.index = i;
    if (n.ground) n.name = ++gnd === 1 ? 'GND' : `GND ${gnd}`;
    else if (n.sources.length) n.name = n.sources[0].volts === 5 ? '5V' : '3V3';
    else if (n.pins.some((p) => p.role === 'sda')) n.name = 'SDA';
    else if (n.pins.some((p) => p.role === 'scl')) n.name = 'SCL';
    else { const g = n.pins.find((p) => p.role === 'gpio'); n.name = g ? g.name : `N${i + 1}`; }
    n.volts = n.ground ? 0 : n.sources.length ? n.sources[0].volts : null;
    n.driven = n.ground || n.sources.length > 0 || n.pins.some((p) => p.role === 'gpio');
  });
  const ref = (p) => `${p.part}.${p.name}`;
  const holesOf = (n, pred = () => true) => n.pins.filter(pred).map((p) => p.hole);

  // physical
  const holeOwner = new Map(), coveredBy = new Map(), overhangBy = new Map();
  for (const L of layout) { for (const h of L.covered) coveredBy.set(h, L.part.id); for (const h of L.overhang) overhangBy.set(h, L.part.id); }
  for (const L of layout) for (const p of L.pins) {
    if (holeOwner.has(p.hole)) add('error', 'hole-clash', `${ref(p)} and ${holeOwner.get(p.hole)} are in the same hole ${p.hole}.`, [p.hole]);
    else holeOwner.set(p.hole, ref(p));
    const c = coveredBy.get(p.hole);
    if (c && c !== L.part.id) add('error', 'under-board', `${ref(p)} is in ${p.hole}, which is under ${c}'s board.`, [p.hole]);
    const o = overhangBy.get(p.hole);
    if (o && o !== L.part.id) add('warning', 'under-psu', `${ref(p)} at ${p.hole} is probably under the power module ${o}. Move it a few columns away.`, [p.hole]);
  }
  const wireEnds = new Map();
  const stripPinCount = new Map(), stripWireCount = new Map();
  for (const L of layout) for (const p of L.pins) { const st = S(p.hole); stripPinCount.set(st, (stripPinCount.get(st) || 0) + 1); }
  for (const w of design.wires) {
    if (!H(w.from) || !H(w.to)) continue;
    for (const h of [w.from, w.to]) { const st = S(h); stripWireCount.set(st, (stripWireCount.get(st) || 0) + 1); }
  }
  for (const w of design.wires) {
    for (const h of [w.from, w.to]) {
      if (holeOwner.has(h)) add('error', 'hole-clash', `Wire ${w.id} ends in ${h}, where ${holeOwner.get(h)} already is.`, [h]);
      if (wireEnds.has(h)) add('error', 'hole-clash', `Wires ${wireEnds.get(h)} and ${w.id} both end in ${h}.`, [h]);
      wireEnds.set(h, w.id);
      if (coveredBy.has(h)) add('warning', 'wire-under-board', `Wire ${w.id} ends in ${h}, under ${coveredBy.get(h)}'s board. Only a flat jumper fitted first would work.`, [h]);
      if (overhangBy.has(h)) add('warning', 'under-psu', `Wire ${w.id} ends in ${h}, probably under the power module ${overhangBy.get(h)}.`, [h]);
    }
    if (H(w.from) && H(w.to)) {
      const dangling = [w.from, w.to].filter((h) => { const st = S(h); return !stripPinCount.get(st) && (stripWireCount.get(st) || 0) <= 1; });
      if (dangling.length) add('warning', 'dangling-wire', `Wire ${w.id} (${w.from} → ${w.to}) has an unconnected end at ${dangling.join(' and ')} (nothing else in that strip). Move or remove it.`, dangling);
    }
  }
  // Check for physically overlapping component bodies (excluding rail modules, which use overhang checks).
  const bodies = layout.filter((L) => L.body && L.lib.kind !== 'rail-module');
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i].body, b = bodies[j].body;
      if (a.c0 < b.c1 && a.c1 > b.c0 && a.y0 < b.y1 && a.y1 > b.y0) {
        add('warning', 'body-overlap', `${bodies[i].part.id} and ${bodies[j].part.id} physically overlap on the board. Move one so their bodies clear each other.`, [...bodies[i].pins.map((p) => p.hole), ...bodies[j].pins.map((p) => p.hole)]);
      }
    }
  }
  for (const L of layout) {
    const byStrip = new Map();
    for (const p of L.pins) { if (p.role === 'nc') continue; const s = S(p.hole); (byStrip.get(s) || byStrip.set(s, []).get(s)).push(p); }
    for (const [s, ps] of byStrip) if (new Set(ps.map((p) => p.label)).size > 1) {
      const isButton = L.lib.kind === 'tactile';
      add('error', 'strip-short', isButton
        ? `${L.part.id}'s two sides share ${describeStrip(s, design)}, so the button is always closed.`
        : `${L.part.id}'s ${ps.map((p) => p.name).join(' and ')} share ${describeStrip(s, design)}, which shorts them together.`, ps.map((p) => p.hole));
    }
  }
  for (const L of mcus) {
    const nc = L.pins.filter((p) => p.role === 'nc' && p.net.pins.length + p.net.wires.length > 1);
    for (const p of nc) add('info', 'nc-pin', `${L.part.id} ${p.key} is a no-connect pin; anything wired to its strip isn't connected to the board.`, [p.hole]);
  }

  // supplies and shorts
  for (const n of netList) {
    if (n.ground && n.sources.length) add('error', 'short', `Short circuit: ${n.sources.map((s) => s.by).join(', ')} is connected straight to ground.`, holesOf(n));
    const volts = [...new Set(n.sources.map((s) => s.volts))];
    if (volts.length > 1) add('error', 'supply-clash', `${n.sources.map((s) => `${s.by} (${s.volts} V)`).join(' and ')} are tied together. Two supply voltages on one net will damage something.`, holesOf(n));
    else if (n.sources.length > 1 && !n.ground) add('warning', 'double-supply', `${n.sources.map((s) => s.by).join(' and ')} both drive the same ${volts[0]} V net. Supplies fighting each other can back-feed; power it from one source.`, holesOf(n));
  }
  for (const L of mcus) {
    const id = L.part.id, mode = L.part.props.power, sup = supplyOf(L.lib), feed = sup.feeds[mode];
    const ext = (pin) => pin.net.sources.filter((s) => !s.by.startsWith(id + '.'));
    const powerPins = [...new Set([...sup.usb.map(([label]) => label), ...Object.values(sup.feeds).map((f) => f.pin)])].map((label) => pinOf(L, label));
    if (mode === 'usb') {
      for (const pin of powerPins) if (ext(pin).length) add('warning', 'mcu-backfeed', `${id} is powered from USB, but ${ext(pin).map((s) => s.by).join(', ')} also feeds its ${pin.label} pin. ${sup.exclusive}`, [pin.hole]);
      continue;
    }
    const fed = pinOf(L, feed.pin), range = feed.min === feed.max ? `${feed.min}` : `${feed.min}–${feed.max}`;
    if (!powered.get(id)) add('error', 'mcu-unpowered', `${id} is set to be powered through its ${feed.pin} pin, but nothing supplies ${range} V to it.`, [fed.hole]);
    for (const pin of powerPins) if (pin !== fed && ext(pin).length) add('warning', 'mcu-backfeed', `${id} is fed through ${feed.pin} and also has ${ext(pin).map((s) => s.by).join(', ')} on its ${pin.label} pin. Use one power input only.`, [pin.hole]);
  }
  for (const L of layout) for (const p of L.pins) {
    if (p.role !== 'power-in' || p.net.ground) continue;
    if (!p.net.sources.length) add('error', 'unpowered', `${ref(p)} isn't connected to a supply.`, [p.hole]);
    else {
      // A net with clashing supplies (reported as supply-clash) is checked against each end, not just the first source.
      const vs = p.net.sources.map((s) => s.volts), hi = Math.max(...vs), lo = Math.min(...vs);
      if (hi > p.max) add('error', 'overvoltage', `${ref(p)} gets ${hi} V but takes at most ${p.max} V.${L.part.type === 'bme280-3v3' ? ' This BME280 board has no regulator: feed it from 3.3 V.' : ''}`, [p.hole]);
      if (lo < p.min) add('error', 'undervoltage', `${ref(p)} gets ${lo} V but needs at least ${p.min} V.`, [p.hole]);
    }
  }

  // grounds
  const gndPins = layout.flatMap((L) => L.pins.filter((p) => p.role === 'gnd' || p.role === 'gnd-in'));
  for (const p of gndPins) if (p.role === 'gnd-in' && !p.net.ground) add('error', 'no-ground', `${ref(p)} isn't connected to ground.`, [p.hole]);
  const gndNets = [...new Set(gndPins.filter((p) => p.net.ground).map((p) => p.net))];
  if (gndNets.length > 1) add('error', 'split-ground', `The grounds aren't joined: ${gndNets.map((n) => `${n.name} (${[...new Set(n.pins.filter((p) => /gnd/.test(p.role)).map((p) => p.part))].join(', ')})`).join(' and ')}. Everything needs a common ground.`, gndNets.flatMap((n) => holesOf(n, (p) => /gnd/.test(p.role))));

  // GPIO use
  const usedGpio = new Map();
  const noteGpio = (gpioPin, purpose) => {
    const L = layout.find((x) => x.part.id === gpioPin.part);
    const key = `${gpioPin.part}.${gpioPin.gpio}`;
    if (usedGpio.has(key)) return; usedGpio.set(key, true);
    for (const note of L.lib.gpioNotes(L.part.props)) if (note.gpios.includes(gpioPin.gpio)) add(note.level, 'gpio-' + note.level, `${L.part.id} GPIO${gpioPin.gpio} (${purpose}) ${note.text}.`, [gpioPin.hole]);
  };
  for (const n of netList) {
    const gpios = n.pins.filter((p) => p.role === 'gpio');
    if (gpios.length > 1) add('error', 'gpio-short', `${gpios.map(ref).join(' and ')} are connected together.`, gpios.map((p) => p.hole));
    if (gpios.length && (n.ground || n.sources.length)) add('error', 'gpio-power', `${gpios.map(ref).join(', ')} is connected straight to ${n.name}.`, gpios.map((p) => p.hole));
  }

  // I2C
  const buses = new Map();
  const firmware = [];
  for (const L of layout.filter((x) => x.pins.some((p) => p.role === 'sda'))) {
    const sda = L.pins.find((p) => p.role === 'sda'), scl = L.pins.find((p) => p.role === 'scl');
    const g = {};
    for (const p of [sda, scl]) {
      const gp = p.net.pins.filter((x) => x.role === 'gpio');
      if (!gp.length) add('error', 'i2c-unconnected', `${ref(p)} isn't connected to a microcontroller GPIO.`, [p.hole]);
      else if (gp.length === 1) { g[p.role] = gp[0]; noteGpio(gp[0], `I²C ${p.role.toUpperCase()}`); }
    }
    if (sda.net === scl.net) add('error', 'i2c-short', `${L.part.id}'s SDA and SCL are connected together.`, [sda.hole, scl.hole]);
    const csb = L.pins.find((p) => p.role === 'csb');
    if (csb) {
      if (csb.net.ground) add('error', 'csb-low', `${ref(csb)} is tied to ground, which puts the BME280 in SPI mode. Leave it unconnected or tie it to 3.3 V for I²C.`, [csb.hole]);
      else if (!csb.net.sources.length && csb.net.pins.length === 1 && !csb.net.wires.length) add('info', 'csb-float', `${ref(csb)} is unconnected. Many boards pull it up for I²C; if the sensor isn't found, tie CSB to 3.3 V.`, [csb.hole]);
    }
    const addr = L.lib.address ? L.lib.address(L) : null;
    if (g.sda && g.scl) {
      const key = `${g.sda.part}:${g.sda.gpio}:${g.scl.gpio}`;
      if (!buses.has(key)) {
        const M = layout.find((x) => x.part.id === g.sda.part), hook = M.lib.i2c?.(g.sda.gpio, g.scl.gpio);
        if (hook?.problem) add('error', 'i2c-pins', `The I²C pins don't work on ${M.part.id}: ${hook.problem}.`, [g.sda.hole, g.scl.hole]);
        buses.set(key, { mcu: g.sda.part, sda: g.sda.gpio, scl: g.scl.gpio, devices: [], begin: hook ? hook.begin : `Wire.begin(${g.sda.gpio}, ${g.scl.gpio});` });
      }
      buses.get(key).devices.push({ part: L.part.id, kind: L.lib.short, address: addr?.value, note: addr?.note, holes: [sda.hole, scl.hole] });
    }
  }
  for (const b of buses.values()) {
    const fixed = b.devices.filter((d) => /^0x[0-9A-F]+$/i.test(d.address || ''));
    const seen = new Map();
    for (const d of fixed) { if (seen.has(d.address)) add('warning', 'i2c-address', `${seen.get(d.address)} and ${d.part} both use I²C address ${d.address} on the same bus.`, d.holes); seen.set(d.address, d.part); }
    const { begin, ...bus } = b;
    firmware.push(bus);
    add('info', 'firmware', `${b.mcu} I²C bus: ${begin} ${b.devices.map((d) => `${d.part} ${d.kind} at ${d.address}${d.note ? ` (${d.note})` : ''}`).join('; ')}.`, b.devices.flatMap((d) => d.holes));
  }

  // UART (module TX/RX)
  for (const L of layout.filter((x) => x.pins.some((p) => p.role === 'uart-tx'))) {
    const tx = L.pins.find((p) => p.role === 'uart-tx'), rx = L.pins.find((p) => p.role === 'uart-rx');
    if (rx && tx.net === rx.net) { add('error', 'uart-short', `${L.part.id}'s TX and RX are connected together.`, [tx.hole, rx.hole]); continue; }
    const g = {};
    for (const p of [tx, rx].filter(Boolean)) {
      if (p.net.ground || p.net.sources.length) { add('error', 'uart-power', `${ref(p)} is connected straight to ${p.net.name}. It's a 3.3 V logic pin: wire it to a GPIO.`, [p.hole]); continue; }
      const gp = p.net.pins.filter((x) => x.role === 'gpio');
      if (!gp.length) {
        if (p === tx) add('error', 'uart-unconnected', `${ref(p)} isn't connected to a microcontroller GPIO, so no data reaches the board. Wire it to a GPIO used as UART RX.`, [p.hole]);
        else add('info', 'uart-rx-open', `${ref(p)} is unconnected. That's fine for reading data; wire it to a GPIO used as UART TX only if you need to configure the module.`, [p.hole]);
        continue;
      }
      if (gp.length > 1) continue; // gpio-short already reports this
      if (gp[0].label === p.label) {
        add('error', 'uart-crossed', `${ref(p)} goes to ${ref(gp[0])}, which is also a ${p.label === 'TX' ? 'transmit' : 'receive'} pin. Cross them: module TX to the board's RX side, module RX to its TX side.`, [p.hole, gp[0].hole]);
        continue;
      }
      g[p.role] = gp[0];
      noteGpio(gp[0], p === tx ? `UART RX from ${L.part.id} TX` : `UART TX to ${L.part.id} RX`);
    }
    const mcuRx = g['uart-tx'], mcuTx = g['uart-rx'];
    if (mcuRx && (!mcuTx || mcuTx.part === mcuRx.part)) {
      const M = layout.find((x) => x.part.id === mcuRx.part), baud = L.lib.baud || 9600;
      const hook = M.lib.uart?.(mcuRx.gpio, mcuTx?.gpio, baud), holes = [tx.hole, ...(rx && mcuTx ? [rx.hole] : [])];
      if (hook?.problem) add('error', 'uart-pins', `${L.part.id}'s UART pins don't work on ${M.part.id}: ${hook.problem}.`, [mcuRx.hole, ...(mcuTx ? [mcuTx.hole] : [])]);
      add('info', 'firmware', `${mcuRx.part} UART for ${L.part.id} ${L.lib.short}: ${hook ? hook.begin : `Serial1.begin(${baud}, SERIAL_8N1, ${mcuRx.gpio}, ${mcuTx ? mcuTx.gpio : -1}); (RX pin, then TX pin).`}`, holes);
    }
  }

  // LEDs, resistors and buttons
  const seriesResistor = (ledPin) => {
    const others = ledPin.net.pins.filter((p) => p !== ledPin);
    if (others.length !== 1 || others[0].role !== 'passive') return null;
    const R = layout.find((x) => x.part.id === others[0].part && x.part.type === 'resistor');
    if (!R) return null;
    const far = R.pins.find((p) => p !== others[0]);
    return { R, farNet: far.net };
  };
  for (const L of layout.filter((x) => x.part.type === 'led')) {
    const A = L.pins.find((p) => p.role === 'led-a'), K = L.pins.find((p) => p.role === 'led-k');
    const aRes = seriesResistor(A), kRes = seriesResistor(K);
    const aEff = aRes ? aRes.farNet : A.net, kEff = kRes ? kRes.farNet : K.net;
    for (const gp of [...aEff.pins, ...kEff.pins].filter((p) => p.role === 'gpio')) noteGpio(gp, `LED ${L.part.id}`);
    if (A.net === K.net) add('error', 'led-shorted', `${L.part.id}'s legs are on the same net, so it can never light.`, [A.hole, K.hole]);
    else if (kEff.driven && !kEff.ground && aEff.ground) add('error', 'led-backwards', `${L.part.id} is in backwards: its anode (long leg) is on ground. Swap at and to.`, [A.hole, K.hole]);
    else if (A.net.driven && K.net.ground) add('warning', 'led-no-resistor', `${L.part.id} goes straight from ${A.net.name} to ground with no series resistor, which will burn it out or overload the pin. Add a resistor (220–1k Ω).`, [A.hole, K.hole]);
    else if (!A.net.driven && A.net.pins.length + A.net.wires.length <= 1 || !K.net.driven && K.net.pins.length + K.net.wires.length <= 1) add('info', 'led-open', `${L.part.id} isn't in a complete circuit yet.`, [A.hole, K.hole]);
    for (const sr of [aRes, kRes].filter(Boolean)) {
      const ohms = sr.R.part.props.ohms;
      if (ohms < 68) add('warning', 'led-resistor-low', `${L.part.id}'s series resistor ${sr.R.part.id} is only ${ohms} Ω, which may draw excessive current. Use 220–1000 Ω.`, [A.hole, K.hole, ...sr.R.pins.map((p) => p.hole)]);
      else if (ohms > 10000) add('warning', 'led-resistor-high', `${L.part.id}'s series resistor ${sr.R.part.id} is ${ohms} Ω, which will make the LED very dim. 220–1000 Ω is typical.`, [A.hole, K.hole, ...sr.R.pins.map((p) => p.hole)]);
    }
  }
  for (const L of layout.filter((x) => x.part.type === 'resistor')) {
    const open = L.pins.filter((p) => p.net.pins.length === 1 && p.net.wires.length === 0);
    if (open.length) add('warning', 'resistor-open', `${L.part.id} (${L.part.props.ohms} Ω) has an unconnected lead at ${open.map((p) => p.hole).join(' and ')}.`, open.map((p) => p.hole));
  }
  for (const L of layout.filter((x) => x.lib.kind === 'tactile')) {
    const n1 = L.pins.find((p) => p.label === '1').net, n2 = L.pins.find((p) => p.label === '2').net;
    const gp = [...n1.pins, ...n2.pins].find((p) => p.role === 'gpio');
    const other = gp ? (gp.net === n1 ? n2 : n1) : null;
    if ((n1.ground && n2.sources.length) || (n2.ground && n1.sources.length)) add('error', 'button-short', `${L.part.id} connects a supply straight to ground when pressed.`, L.pins.map((p) => p.hole));
    else if (gp && other?.ground) { add('info', 'button', `${L.part.id} pulls ${gp.part} GPIO${gp.gpio} to ground when pressed: use pinMode(${gp.gpio}, INPUT_PULLUP) and read LOW as pressed.`, L.pins.map((p) => p.hole)); noteGpio(gp, 'button'); }
    else if (gp && other?.sources.length) { add('info', 'button', `${L.part.id} pulls ${gp.part} GPIO${gp.gpio} high when pressed: use INPUT_PULLDOWN or add a pull-down resistor.`, L.pins.map((p) => p.hole)); noteGpio(gp, 'button'); }
    const openSides = [['side 1', n1], ['side 2', n2]].filter(([, n]) => n.pins.every((p) => p.part === L.part.id) && n.wires.length === 0);
    if (openSides.length) add('warning', 'button-open', `${L.part.id} has an unconnected side (${openSides.map(([name]) => name).join(' and ')}).`, L.pins.map((p) => p.hole));
  }

  // DHT22 single-wire data
  for (const L of layout.filter((x) => x.pins.some((p) => p.role === 'dht-data'))) {
    const d = L.pins.find((p) => p.role === 'dht-data'), vdd = L.pins.find((p) => p.role === 'power-in');
    if (d.net.ground || d.net.sources.length) { add('error', 'dht-data-power', `${ref(d)} is connected straight to ${d.net.name}. Wire it to a GPIO, with a pull-up resistor to 3.3 V.`, [d.hole]); continue; }
    const gp = d.net.pins.filter((p) => p.role === 'gpio');
    if (!gp.length) { add('error', 'dht-unconnected', `${ref(d)} isn't connected to a microcontroller GPIO, so no readings reach the board.`, [d.hole]); continue; }
    if (gp.length > 1) continue; // gpio-short already reports this
    noteGpio(gp[0], `DHT22 ${L.part.id} data`);
    const pullups = layout.filter((x) => x.part.type === 'resistor').map((R) => {
      const near = R.pins.find((p) => p.net === d.net), far = R.pins.find((p) => p !== near);
      return near && far && far.net.sources.length ? { R, volts: Math.max(...far.net.sources.map((x) => x.volts)) } : null;
    }).filter(Boolean);
    const pullVolts = L.lib.onboardPullup ? (vdd.net.sources.length ? Math.max(...vdd.net.sources.map((x) => x.volts)) : null) : pullups.length ? Math.max(...pullups.map((x) => x.volts)) : null;
    if (pullVolts > 3.6) {
      add('error', 'dht-5v-data', `${L.part.id}'s DATA is pulled up to ${pullVolts} V ${L.lib.onboardPullup ? 'by the module\'s onboard pull-up, which goes to its VCC' : `through ${pullups.find((x) => x.volts === pullVolts).R.part.id}`}, but ${gp[0].part} ${gp[0].name} takes 3.3 V at most. ${L.lib.onboardPullup ? 'Power the module from 3.3 V.' : 'Take the pull-up to 3.3 V instead.'}`, [d.hole, gp[0].hole]);
    } else if (!L.lib.onboardPullup && !pullups.length) {
      add('warning', 'dht-no-pullup', `${ref(d)} has no pull-up resistor. Add one (4.7–10 kΩ) from DATA to 3.3 V; the microcontroller's internal pull-up is too weak for this bus.`, [d.hole]);
    } else for (const { R } of pullups) {
      const ohms = R.part.props.ohms;
      if (ohms < 1000 || ohms > 20000) add('warning', 'dht-pullup-value', `${L.part.id}'s pull-up ${R.part.id} is ${ohms} Ω; 4.7–10 kΩ is usual.`, [d.hole, ...R.pins.map((p) => p.hole)]);
    }
    add('info', 'firmware', `${gp[0].part} reads ${L.part.id} DHT22 on GPIO${gp[0].gpio}: DHT dht(${gp[0].gpio}, DHT22); dht.begin(); (Adafruit DHT library). Read it at most every 2 s.`, [d.hole, gp[0].hole]);
  }

  // Catch risky/reserved GPIOs even when wired to passives or general circuits (not just I²C/UART/direct buttons).
  for (const L of mcus) for (const p of L.pins) {
    if (p.role === 'gpio' && (p.net.pins.length > 1 || p.net.wires.length > 0)) noteGpio(p, 'wired net');
  }

  // Power wire color-coding advisory (GND=black, 5V=red, 3.3V=orange/red).
  const colorMismatches = [];
  for (const w of design.wires) {
    if (!H(w.from) || !H(w.to)) continue;
    const n = netByStrip.get(S(w.from));
    if (!n) continue;
    if (n.ground && w.color !== 'black') colorMismatches.push({ w, expected: 'black', net: n.name });
    else if (!n.ground && n.volts === 5 && w.color !== 'red') colorMismatches.push({ w, expected: 'red', net: n.name });
    else if (!n.ground && n.volts === 3.3 && w.color !== 'orange' && w.color !== 'red') colorMismatches.push({ w, expected: 'orange', net: n.name });
  }
  if (colorMismatches.length) {
    add('info', 'wire-color', `Power wire color-coding: ${colorMismatches.map((m) => `${m.w.id} on ${m.net} is ${m.w.color} (use ${m.expected})`).join('; ')}. Use set_wire_color to standardize.`, colorMismatches.flatMap((m) => [m.w.from, m.w.to]));
  }

  const notes = new Set();
  for (const L of mcus) if (L.lib.spacingNote && !notes.has(L.part.type)) { notes.add(L.part.type); add('info', 'assumption', `${L.lib.short}: ${L.lib.spacingNote}`); }
  if (design.boards.length > 1 && design.boards.some((b) => typeof b.offset !== 'number')) add('info', 'assumption', 'Joined boards are assumed to put board 2\'s row a 1.3 in below board 1\'s row a (facing rails removed, boards pushed together). Measure your pair and set the offset if a module doesn\'t line up.');

  const order = { error: 0, warning: 1, info: 2 };
  checks.sort((a, b) => order[a.level] - order[b.level]);
  return { layout, nets: netList, netByStrip, checks, firmware };
}

// ---------- summaries ----------
export function summarizeChecks(a) {
  const c = { error: 0, warning: 0, info: 0 };
  for (const x of a.checks) c[x.level]++;
  return `${c.error} error${c.error === 1 ? '' : 's'}, ${c.warning} warning${c.warning === 1 ? '' : 's'}, ${c.info} note${c.info === 1 ? '' : 's'}`;
}
export function describeBoards(design) {
  return boardLayout(design).map((B) => `Board ${B.index}: ${SIZES[B.size].label}, rails ${B.rails.length ? B.rails.join(' ') : 'none'}${B.splitRails ? ' (split)' : ''}${B.index > 1 ? `, holes written ${B.index}:a12` : ''}`);
}
export function describeBody(L, design, layout = boardLayout(design)) {
  if (!L?.body) return null;
  if (L.lib.kind === 'single-header') {
    const at = parseHole(L.part.at, design, layout);
    const cols = L.pins.map((p) => parseHole(p.hole, design, layout).col);
    const cMin = Math.min(...cols), cMax = Math.max(...cols);
    const up = at.ly <= 4;
    const B = layout[at.board - 1];
    const rows = Object.entries(ROW_Y)
      .filter(([, ly]) => { const y = B.oy + ly; return y >= L.body.y0 && y <= L.body.y1; })
      .map(([r]) => prefix(at.board) + r);
    const clearRows = Object.entries(ROW_Y)
      .filter(([r, ly]) => (up ? ly <= 4 : ly >= 7) && r !== at.row && (B.oy + ly < L.body.y0 || B.oy + ly > L.body.y1))
      .map(([r]) => prefix(at.board) + r);
    const overStr = rows.length > 1 ? `over rows ${rows[0]}–${rows[rows.length - 1]}` : rows.length === 1 ? `over row ${rows[0]}` : `past ${prefix(at.board)}${up ? 'a' : 'j'}`;
    const clearStr = clearRows.length ? `; rows ${clearRows.join(', ')} stay clear in its pin strips` : '; no clear rows remain on that half';
    return `PCB body extends ${up ? 'upward' : 'downward'} ${overStr} (cols ${cMin}–${cMax})${clearStr}`;
  }
  if (L.lib.kind === 'tactile') {
    const at = parseHole(L.part.at, design, layout);
    return `Body spans ${prefix(at.board)}e–${prefix(at.board)}f, cols ${at.col}–${at.col + 2} (straddles center gap)`;
  }
  if (L.lib.kind === 'rail-module') {
    return L.overhang.length ? `Overhangs ${L.overhang.length} holes near the power module` : null;
  }
  return null;
}
export function describeDesign(design) {
  const a = analyze(design);
  return {
    name: design.name,
    boards: describeBoards(design),
    parts: a.layout.map((L) => ({
      id: L.part.id, type: L.part.type, at: L.part.at, rotation: L.part.rotation, ...(L.part.to ? { to: L.part.to } : {}), props: L.part.props,
      pins: L.pins.map((p) => `${p.key} ${p.name} @ ${p.hole} [${p.net.name}]`),
      ...(L.covered.length ? { covers: `${L.covered.length} holes between its headers` } : {}),
    })),
    wires: design.wires.map((w) => `${w.id} ${w.from} → ${w.to} (${w.color})`),
    status: summarizeChecks(a),
  };
}
export function describeNets(design, { connectedOnly = false } = {}) {
  const a = analyze(design);
  const list = connectedOnly
    ? a.nets.filter((n) => n.wires.length > 0 || new Set(n.pins.map((p) => p.part)).size > 1)
    : a.nets;
  return list.map((n) => ({
    name: n.name, ...(n.volts !== null ? { volts: n.volts } : {}),
    pins: n.pins.map((p) => `${p.part}.${p.name} (${p.hole})`),
    strips: [...n.strips].map((s) => describeStrip(s, design)), wires: n.wires,
  }));
}
export function boardInfo(design) {
  return {
    units: 'One pitch = 0.1 in. Columns are numbered from 1.',
    current: describeBoards(design),
    holes: 'Main holes are a1–j63: rows a–e are the top half, f–j the bottom half, with the centre gap between. Rails: T- (outer top), T+ (inner top), B+ (inner bottom), B- (outer bottom), numbered by column, e.g. T+5. Holes on board 2 take a prefix: 2:a12, 2:B-5.',
    connections: 'In each column, holes a–e connect, and f–j connect. Each rail is one connection along its length (split rails break in the middle). Separate boards are not connected unless wired.',
    wiring: 'add_wires ends can be a hole, a rail (T+, or 2:B- to pick a board; nearest free hole) or a part pin (U1.GPIO8, U2.SDA; a free hole in that pin\'s strip). Each hole holds one lead.',
    layouts: 'ESP32 DevKitC boards cover the holes between their headers. On one board only one header stays reachable. new_design with boards: 2 gives two boards pushed together with the facing rails removed: put the first header (J1, or J2 on the classic ESP32) in row d or e of board 1 (rotation 0) and J3 lands in row a or b of board 2, leaving free holes on both sides. A power module needs a board with both rail pairs, so a joined pair is usually powered over USB. A Raspberry Pi Pico is narrower (rows 0.7 in apart) and fits one board: pin 40 (VBUS) in row c, pins 1–20 land in row h, with rows a–b and i–j free.',
  };
}
export function listParts() {
  return Object.entries(LIBRARY).map(([type, l]) => ({
    type, name: l.name, kind: l.kind, description: l.description,
    ...(l.kind === 'single-header' ? {
      placement: 'Upright single-header breakout: pins run horizontally from `at` (rightward at rotation 0, leftward at 180). Its PCB body extends ~2 rows upward when placed in rows a–e (anchor in row e to keep rows a–b clear above), or ~2 rows downward when placed in rows f–j (anchor in row f to keep rows i–j clear below).',
    } : {}),
    pins: l.kind === 'dual-header' ? Object.fromEntries(headerNames(l).map((h) => [h, l.headers[h].join(' ')]))
      : l.kind === 'rail-module' ? RAILS.join(' ')
        : l.kind === 'two-lead' ? l.leads.map((x) => `${x.key} (${x.name})`).join(', ')
          : l.kind === 'tactile' ? '1a 1b (left, always joined), 2a 2b (right, always joined)'
            : l.pins.map((p) => p.key).join(' '),
    props: Object.fromEntries(Object.entries(l.props || {}).map(([k, s]) => [k, { default: s.default, ...(s.options ? { options: s.options } : {}), help: s.help }])),
  }));
}

// ---------- view model for the browser ----------
export function buildView(design, extra = {}) {
  const a = analyze(design), layout = boardLayout(design);
  const holeNet = {};
  for (const n of a.nets) for (const s of n.strips) for (const h of stripHoles(s, design, layout)) holeNet[h] = n.index;
  return {
    ...extra,
    name: design.name,
    boards: layout.map((B) => ({ index: B.index, cols: B.cols, rails: B.rails, oy: B.oy, top: B.top, bottom: B.bottom, splitRails: B.splitRails })),
    holes: allHoles(design, layout).map((h) => [h.id, h.col, h.y]),
    parts: a.layout.map((L) => ({
      id: L.part.id, type: L.part.type, kind: L.lib.kind, short: L.lib.short, ...(L.lib.look ? { look: L.lib.look } : {}), at: L.part.at, to: L.part.to, rotation: L.part.rotation,
      props: L.part.props, propSpec: Object.fromEntries(Object.entries(L.lib.props || {}).filter(([, s]) => s.options).map(([k, s]) => [k, s.options])),
      body: L.body, overhang: L.overhang,
      pins: L.pins.map((p) => ({ key: p.key, label: p.label, name: p.name, role: p.role, hole: p.hole, net: p.net.index })),
    })),
    wires: design.wires.map((w) => ({ id: w.id, from: w.from, to: w.to, color: w.color, net: holeNet[w.from] })),
    holeNet,
    nets: a.nets.map((n) => ({ index: n.index, name: n.name, volts: n.volts, pins: n.pins.map((p) => `${p.part}.${p.name}`) })),
    checks: a.checks.map(({ level, code, message, holes }) => ({ level, code, message, holes })),
    summary: summarizeChecks(a),
    colors: WIRE_COLORS,
  };
}
