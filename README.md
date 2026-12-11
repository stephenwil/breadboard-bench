# Breadboard Bench

[![Test](https://github.com/stephenwil/breadboard-bench/actions/workflows/test.yml/badge.svg)](https://github.com/stephenwil/breadboard-bench/actions/workflows/test.yml)

An MCP server that lets Claude lay out, wire and check breadboard circuits, with a live viewer you can also edit in.

Ask something like *"ESP32-S3 with a BME280, an OLED, a status LED and a button"*. Claude then:

1. Places the parts.
2. Runs the jumper wires.
3. Runs the design checks and fixes what they flag.

You watch it happen in your browser. If you move something by hand, Claude can see what you changed.

## Setup

Requires Node 18 or newer.

```sh
cd breadboard-bench
npm install
```

**Claude Code**

```sh
claude mcp add breadboard-bench -- node /absolute/path/to/breadboard-bench/src/server.js
```

**Claude Desktop**: add this to `claude_desktop_config.json` and restart Claude Desktop:

```json
{ "mcpServers": { "breadboard-bench": { "command": "node", "args": ["/absolute/path/to/breadboard-bench/src/server.js"] } } }
```

Then open the viewer at <http://127.0.0.1:5178/>. If you're not sure of the address, ask Claude for the viewer link.

**As a long-running HTTP server** (for example on another machine on your Tailscale network): run it yourself with `BREADBOARD_TRANSPORT=http`, and point any number of Claude Code sessions, on any machine, at its `/mcp` URL. They all edit the same design, and the viewer is on the same port.

```sh
BREADBOARD_TRANSPORT=http BREADBOARD_HOST=100.x.y.z BREADBOARD_PORT=5190 BREADBOARD_TOKEN=change-me node src/server.js
claude mcp add --transport http breadboard-bench http://100.x.y.z:5190/mcp --header "Authorization: Bearer change-me"
```

| Variable | Default | What it does |
| --- | --- | --- |
| `BREADBOARD_PORT` | `5178` | Viewer port. If it's busy, the server tries the next 10 |
| `BREADBOARD_HOST` | `127.0.0.1` | Set to `0.0.0.0` to reach the viewer from your LAN. Anyone who can reach it can edit the board, so only do this on a trusted network |
| `BREADBOARD_DESIGN` | `~/.breadboard-bench/sessions/<session id>.json` in Claude Code, `~/.breadboard-bench/design.json` otherwise | Where the design is saved. Each Claude Code session gets its own file and starts with an empty design, so sessions don't overwrite each other; use `open_design` to bring in older work. Claude Desktop has no session id and keeps using `design.json` (a design at the old `~/.breadboard-mcp/design.json` is loaded if that file doesn't exist yet). Setting this variable overrides all of that, and two servers pointed at one file share it. If another process changes the file under a running server, the next edit is refused with "Another session changed this design" after the server reloads it, so nothing is overwritten. Check it with `get_design` and repeat the edit. If the file was unreadable, a copy is kept next to it as `<file>.bad-<time>` before the repeat overwrites it |
| `BREADBOARD_DESIGNS_DIR` | `~/.breadboard-bench/designs` | Folder for named designs saved with `save_design`. Point it at a folder in a repo to commit them |
| `BREADBOARD_TRANSPORT` | `stdio` | `http` serves MCP (Streamable HTTP) at `/mcp` on the viewer's port instead of over stdin/stdout. The port is then fixed: if it's busy the server exits rather than moving to the next one. Without a session id it uses `design.json` unless `BREADBOARD_DESIGN` is set |
| `BREADBOARD_TOKEN` | unset | In http mode, require `Authorization: Bearer <token>` on `/mcp`. The viewer itself stays open to anyone who can reach the port |
| `BREADBOARD_ALLOWED_HOSTS` | unset | In http mode, extra hostnames `/mcp` answers to, comma-separated (for example a Tailscale MagicDNS name). IP addresses, `localhost` and the machine's own name are always allowed; other names are refused to block DNS-rebinding attacks from web pages |

## Boards

- **One board** (default): full size (63 columns) or half size (30).
- **Two joined boards** (`new_design` with `boards: 2`): two boards pushed together with the facing rail strips removed. This is the usual way to fit an ESP32 DevKitC with both headers reachable. Put the first header (J1, or J2 on the classic ESP32) in row d or e of board 1, and J3 lands in row a or b of board 2. Holes on board 2 are written with a prefix, like `2:a12` or `2:B-5`.
- **Two separate boards** (`boards: 2, joined: false`): each keeps all four rails.

A power module needs both rail pairs on one board, so it doesn't fit a joined pair. Power that setup over USB instead. The checks explain this if you try.

## Viewer

- **Hover** a hole, pin or wire to see its net. Hover a check to see where it applies.
- **Select mode**
  - Drag a part to move it.
  - Click a wire, then drag either end.
  - Change props, rotate or delete from the Selection panel.
  - Shortcuts: `R` rotates, `Del` removes.
- **Wire mode** (`W` toggles it): click two holes to add a wire, after picking a colour.
- **Net mode** (`N` toggles it): click pins, rails or holes that belong on one net, then Route net (`Enter`). A pin or rail lets the server pick the hole; a free hole is used exactly. Click a pick again to drop it, `Esc` clears. One undo reverts the route.
- **Board colour**: pick cream, white, green, blue, red or black from the swatches after Tidy wires. Labels, holes and rail marks adjust so they stay readable, and black wires get a light edge on the black board. It is a viewer setting, saved in your browser, not part of the design.
- **Tidy wires** draws every wire with a 90° bend instead of a curve. Wires whose runs would overlap are moved a few pixels apart. It changes only how wires are drawn, not the design, and the viewer remembers your choice.
- **Route power** wires every ground and supply pin to a rail of a fitting voltage (the same as `route_nets` with `power: true`). One undo reverts it.
- **Undo and redo** cover both your edits and Claude's. Shortcuts: `Ctrl/Cmd+Z`, `Shift+Ctrl/Cmd+Z`.
- **Designs & picture carts**: switch between saved designs from the header dropdown, **Save** the active design, **Load cart…** or drag and drop a `.json` / `.bb.json` / `.bb.png` file onto the window to load it, or export the current layout as a **JSON** file or a **PNG cart** (`.bb.png`, a normal PNG image that embeds the full design JSON in an `iTXt` chunk).

Every edit goes through the same validation as Claude's tools. A move into a taken hole is refused, with the reason.

Your edits are logged. The next tool call Claude makes tells it there are edits to look at, and `get_user_edits` lists them.

## Browser bench and showcase

GitHub Pages publishes the viewer at `/bench/` next to the project page, running standalone: the page runs the model itself, so edits, checks, undo, net tracing and Route power all work without a server. Nothing is saved, but you can export a PNG cart or JSON, or copy a share link that contains the whole circuit. Drop a `.bb.png` or `.bb.json` onto it to open it.

The finished circuits live in a separate repo, [breadboard-showcase](https://github.com/stephenwil/breadboard-showcase), which holds the gallery, its `carts.json` and the designs. Its "Open in bench" links point here, with `?catalog=<its carts.json>&cart=<a design>`. The bench then shows a picker for the showcase circuits and a link back to the gallery. Both sites are on `stephenwil.github.io`, so the bench can fetch the carts.

The bench loads, in order: a `#cart=<base64url>` share link, a cart handed over by the gallery (`?dropped=1`), a blank board (`?blank=1`), the `?cart=<url>` design, then the catalog's first circuit.

The viewer and model exist once, in `public/index.html` and `src/`. `scripts/build-site.mjs` assembles the Pages site in `_site/`, copying the viewer to `bench/index.html` and `src/model.js` and `src/cart.js` to `bench/lib/`. When the MCP server serves the viewer it marks the page with `<body data-server>`; without that mark, or with `?standalone=1`, the viewer runs standalone. `npm run site` builds `_site/` and serves it on port 8765, bound to all interfaces.

## Tools

| Tool | Purpose |
| --- | --- |
| `board_info` | Hole naming, rails, how strips connect, layout tips for wide dev boards |
| `list_parts` | Part library, with pins, placement rules and props |
| `new_design` | Fresh board(s): size, 1 or 2 boards, joined or separate, split rails |
| `place_part`, `move_part`, `set_part_props`, `remove_part` | Parts (returns pin holes and body clearance for breakouts and switches) |
| `add_wires`, `move_wire_end`, `set_wire_color`, `remove_wire`, `remove_wires` | Wires. Each end can be a hole (`a12`, `2:b7`), a rail (`T+`, `2:B-`), or a part pin (`U1.GPIO8`, `U2.SDA`, `D1.A`), and the server picks a free hole for you. `remove_wires` deletes multiple wires in one undoable step |
| `route_nets` | Let the server choose the wires. Give groups of pins, rails or holes that must be one net; it adds the fewest wires, skips what is already connected, and prefers short, straight wires that avoid crossing parts and other wires. In a group with a rail, each pin is wired to the rail rather than chained to another pin. A hole is used exactly; a pin or bare rail lets it pick a free hole. `power: true` also wires every ground and supply pin to the nearest fitting rail, energizing and bridging multiple rail pairs on 2-board layouts when parts span both boards (or when rails are referenced in `nets`), feeding from a USB-powered ESP32 if none is powered. One undo reverts the whole route |
| `undo`, `redo` | Step through the shared history |
| `get_user_edits` | What you changed by hand in the viewer |
| `get_design`, `get_nets` | Read back pins, holes, nets and wires (`get_nets` accepts `connected_only: true` to hide single-part unconnected pins) |
| `check_design` | All checks (with affected holes), layout neatness metrics (crossings, wires over parts including breakout PCBs and switches, wire lengths, power color mismatches), plus a summary of the I²C buses (UART hints are among the checks) |
| `render_preview` | Headless SVG/PNG preview of the current breadboard layout. Returns a native MCP PNG image (or SVG) with part labels, resistor color bands, optional wire IDs, tidy orthogonal mode, check highlights, and optional `output_path` export. Rendered PNGs automatically embed the full design JSON in a PNG `iTXt` chunk so any `.bb.png` image can be dragged straight back into the viewer |
| `save_design`, `list_designs`, `open_design` | Keep several designs. Each is saved as `<name>.json` in the designs folder; opening one replaces the current design (undo restores it), so save first if you want to keep it |
| `get_viewer_url`, `load_design` | Get the viewer link, or replace the design with a design object |

## MCP Prompts

The server also exposes guided MCP prompts for agents:

- `design-circuit`: Step-by-step workflow to plan, place, wire, verify, visually inspect, polish, and save a breadboard circuit.
- `layout-polish-pass`: Visual and routing cleanup pass using `render_preview`, layout metrics, `move_part`, `set_wire_color`, and routing tools.
- `debug-circuit`: Systematic electrical and physical troubleshooting workflow using `check_design`, `get_nets`, and `render_preview`.

## Parts

| Type | Notes |
| --- | --- |
| `esp32-s3-devkitc-1` | Pin tables from Espressif's v1.1 guide. Props: power (usb, 5v-pin or 3v3-pin), module variant (octal variants reserve GPIO35–37), and revision (which GPIO drives the RGB LED) |
| `esp32-c5-devkitc-1` | v1.2 header table (boards from PW-2025-04-0446 on; v1.1 boards differ). Props: power, and psram (which takes GPIO15) |
| `esp32-devkitc-v4` | Classic ESP32 (WROOM/WROVER). Header tables from Espressif's DevKitC V4 guide; strapping and input-only pins from the ESP32 datasheet. Props: power, and module (WROVER reserves GPIO16 and 17). GPIO6–11 are the internal flash |
| `rpi-pico` | Raspberry Pi Pico (Pico W, Pico 2 and 2 W share the header). Straddles the centre gap of one board: `at` is pin 40 (VBUS) in row c. Props: power (usb or vsys-pin). Checks that I²C and UART use pins the RP2040 can route there, and gives Arduino-Pico setup lines |
| `bme280-3v3` | 6-pin breakout with no regulator, so 3.3 V only |
| `bme280-5v` | 4-pin breakout with a regulator, taking 3.3–5 V |
| `ssd1306-oled` | 0.96 in I²C OLED, address 0x3C. Pin order varies between sellers, so set `order` to match yours |
| `gps-neo6m` | u-blox NEO-6M GPS breakout (GY-NEO6MV2 style) on UART at 9600 baud. VCC takes 3.3–5 V through the board's regulator. Pin order varies between sellers, so set `order` to match yours |
| `dht22` | Bare DHT22 / AM2302, pins VDD, DATA, NC, GND, 3.3–5.5 V. Checks for a pull-up from DATA to 3.3 V (not 5 V) |
| `dht22-module` | DHT22 on a 3-pin breakout with its own pull-up to VCC, so it needs 3.3 V with a 3.3 V board. Pin order varies, so set `order` to match yours |
| `mb102-power` | Breadboard power module. Each side's rail can be 5V, 3V3 or off |
| `led` | `at` is the anode, `to` is the cathode |
| `resistor` | Two leads, `at` and `to` |
| `button` | 6 mm tactile switch straddling the centre gap. `at` is in row e |

## What the checks catch

- **Fit & clutter:** pins that land in taken holes, under a module, or under the power module's overhang; physically overlapping part bodies; dangling wire ends; floating resistor leads or button sides; and wire-crossing / wire-over-part neatness metrics.
- **Strip shorts:** two pins of one part in the same strip, for example a button wired so it's always closed.
- **Supply problems:**
  - Short circuits.
  - Two supply voltages tied together.
  - A supply back-feeding a USB-powered dev board.
  - Undervoltage, or overvoltage (such as a 3.3 V-only BME280 on 5 V).
  - Power/ground wire color-coding advisories.
- **Grounds:** grounds that aren't joined.
- **I²C:**
  - SDA or SCL not reaching a GPIO.
  - SDA and SCL shorted together.
  - The BME280's CSB pin tied low.
  - Two devices on one bus with the same address.
- **UART (GPS):**
  - The module's TX not reaching a GPIO.
  - TX wired to the board's TX pin (or RX to RX) instead of crossed.
  - TX and RX shorted together, or tied to a supply or ground.
  - A `Serial1.begin(...)` line with the pins you used.
- **Risky GPIOs:** strapping pins, USB data pins, UART0, the RGB LED pin, and pins reserved by flash or PSRAM — across all wired nets, not just I²C/UART.
- **LEDs:** no series resistor, series resistor too low (< 68 Ω) or too high (> 10 kΩ), wired backwards (directly or through a series resistor), or shorted.
- **Buttons:** supply-to-ground shorts, unconnected sides, and wiring hints such as using `INPUT_PULLUP`.

## Assumptions to verify

- **Dev board header spacing:** modelled as 1.0 in. Change `rowSpacing` in `src/model.js` if yours differs.
- **Joined pair spacing:** board 2's row a is assumed to sit 1.3 in below board 1's row a. Set `offset` on board 2 in the design file if your pair measures differently.
- **Rails:** modelled with a hole in every column. Real rails skip one every five.
