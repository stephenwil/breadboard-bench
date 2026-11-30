# Breadboard Bench: context for Claude

## What this is
An MCP server that lets Claude design breadboard layouts and wiring. The user asks for something like "ESP32-S3 with a BME280 and a breadboard power supply", and Claude does the rest through the MCP tools. A live browser viewer at http://127.0.0.1:5178 shows the board and lets the user edit it by hand.

The goal is realistic layouts. Physical fit matters as much as electrical correctness: holes under modules are unusable, strips connect five holes, and rails can be split.

This repo is set up as an MCP server for this project in `.mcp.json`, so the `breadboard-bench` tools are available while you work here. Approve the server when Claude Code asks.

## Scope of sessions in this repo
Sessions here are for developing the server, model and viewer. Circuit design requests (laying out a board, placing parts, wiring) belong in a separate design session. If one turns up here, say so instead of editing the live design. Use test designs or temp files (`BREADBOARD_DESIGN`, `BREADBOARD_DESIGNS_DIR`) when trying the tools, so the user's designs under `~/.breadboard-bench/` stay untouched.

## Layout
- `src/model.js`: all domain logic, written as pure functions over a plain design object.
  - Board geometry and hole parsing (`a12`, `T+5`, `2:b7` for board 2).
  - The part library (`LIBRARY`) and footprints.
  - Edit operations, which throw `ModelError` with messages written for the user.
  - `routeNets()` and `scoreWire()`: auto-routing behind the `route_nets` tool. It joins groups of endpoints with the fewest wires, adding each through `addWire`. In a group with a rail endpoint, each wire must land on the rail (pins are never chained), falling back to any pair if no rail hole is reachable. `scoreWire` is the neatness cost (length, straight bonus, penalty per hole under a part or crossing upright/tactile bodies, penalty per crossing), with the weights in `ROUTE_WEIGHTS`. `power: true` builds ground and supply groups from the parts' pin roles, energizing/bridging multiple rail pairs on 2-board layouts when parts span both boards or rails are referenced in `nets`. Spec and plan: `docs/superpowers/`.
  - `analyze()`: builds the netlist and runs every check.
  - `layoutMetrics()`: computes wire crossings, wires over parts (covered holes and part body AABBs), wire lengths, and power-rail color mismatches.
  - `buildView()`: the JSON the browser renders.
- `src/cart.js`: zero-dependency pure-ESM PNG picture-cart codec (runs in both Node and browsers). Encodes/decodes design JSON inside an uncompressed UTF-8 PNG `iTXt` chunk (`keyword: "breadboard-bench"`), so `.bb.png` previews are also self-contained loadable cartridges.
- `src/render.js`: headless SVG and PNG renderer (via `@resvg/resvg-js`) matching `public/index.html`'s geometry and palettes, with resistor color bands, part labels, optional wire ID badges, check highlights, and header/footer bars. `renderPng()` embeds the normalized design JSON via `src/cart.js` by default. Backs `render_preview` and `/api/preview.{svg,png}`.
- `src/server.js`: the MCP server (stdio) plus an HTTP server for the viewer.
  - The HTTP side serves `/` (marked `<body data-server>`), `/lib/model.js`, `/lib/cart.js`, `/api/state`, `/api/designs`, `/api/design.json`, `/api/preview.svg`, `/api/preview.png`, SSE on `/api/events`, and `POST /api/op` for browser edits (including `open_design`, `save_design`, `load_design`). That endpoint requires the `x-breadboard: 1` header.
  - Registers MCP tools (including `render_preview`, `set_wire_color`, `remove_wires`, and `get_nets({ connected_only })`), server instructions, and guided MCP prompts (`design-circuit`, `layout-polish-pass`, `debug-circuit`).
  - Holds the undo and redo history and the log of user edits.
  - Saves each Claude Code session's design to `~/.breadboard-bench/sessions/<CLAUDE_CODE_SESSION_ID>.json`, created on the first edit. With no session id (Claude Desktop) it uses `~/.breadboard-bench/design.json`. `BREADBOARD_DESIGN` overrides both. The choice is `designPathFor()` in `designs.js`. For the shared file only: if it is missing and the pre-rename `~/.breadboard-mcp/design.json` exists, the old one is loaded (and saved to the new path on the next change).
  - `guardExternal()` runs before every edit, undo and redo. If another process changed the file since this server last read or wrote it (`seen`, a hash of the file's content), the server reloads it, clears the history and refuses the edit with a `ModelError`; nothing is overwritten.
- `src/designs.js`: named designs, one `<name>.json` per design in `~/.breadboard-bench/designs` (override with `BREADBOARD_DESIGNS_DIR`). Backs the `save_design`, `list_designs` and `open_design` tools. It also holds `designPathFor()` and `designLabel()`, which choose the live design file and its short name (shown in the viewer header and by `get_viewer_url`). File names go through `designFileName()` in `model.js` so a name can't escape the folder. The live working copy is a separate file per session, as above.
- `public/index.html`: the viewer, in a single file with no build step. It draws the board from `buildView()` output, sends edits to `/api/op`, and includes a saved-design switcher, Save, Load cart / drag-and-drop (`.json` / `.bb.json` / `.bb.png`), and PNG cart / JSON exports. Without `<body data-server>` (or with `?standalone=1`) it runs standalone: it imports `./lib/model.js` and `./lib/cart.js` and applies edits, undo and checks in the page, with a showcase circuit picker (from `?catalog=<carts.json url>`; `cartFile` paths resolve against it), New board, share links (`#cart=<base64url>`), `?cart=`, `?blank=1`, `?dropped=1`, and PNG cart / JSON export done in the browser. Keep both modes working when changing it.
- `scripts/build-site.mjs`: assembles `_site/` for Pages from `site/`, adding `public/index.html` as `bench/index.html` and `src/model.js` / `src/cart.js` under `bench/lib/`. Nothing is copied into the repo. `npm run site` builds and serves it on port 8765. It also exports `buildSite()` and `serve(mounts, port)`, which the breadboard-showcase repo uses to build carts and preview locally, so keep both stable.
- The finished-circuit gallery lives in the separate `breadboard-showcase` repo (gallery, `carts.json`, designs, PNG carts). It links to the Pages bench with `?catalog=` and `?cart=`, and its CI checks its designs against this repo's `main`.
- `site/index.html`: the marketing page, a single static file deployed to GitHub Pages by `.github/workflows/pages.yml` (which runs `build-site.mjs`). It is separate from `public/`, which the server serves. Keep its part list, checks, install commands and limitations in step with the model and README, and update it when a feature ships or a roadmap item lands. It is excluded from the npm package via `files` in `package.json`.
- `test/pico-dht.test.js`: Raspberry Pi Pico and DHT22 footprints and checks.
- `test/model.test.js`, `test/designs.test.js`, `test/route.test.js`, `test/render-and-agent.test.js`: model, saved-design, routing, rendering, and agent MCP tests, run with `npm test`.
- `test/site.test.js`: checks the site build.
- `test/session.test.js`, `test/helpers/mcp.js`: start the real server over MCP against a temp `HOME` to test the file choice and the conflict guard. `npm test` runs them with the rest, about a minute in all.
- `.github/workflows/test.yml`: runs `npm ci && npm test` on Node 18 and 22 for every pull request and push to `main`.

## Conventions
- stdout belongs to the MCP protocol. Log only to stderr (`console.error`).
- Every design change goes through `mutate()` in `server.js`. It works on a copy and commits only on success, so a failed multi-step edit leaves the design untouched. It also records undo history and logs user edits.
- Browser edits and MCP tools must apply the same validation. Add new edits to `model.js` first, then expose them in both places.
- `ModelError` messages reach the user verbatim. They should say what went wrong and how to fix it.
- Checks return `{ level: 'error' | 'warning' | 'info', code, message, holes }`. `holes` drives the highlight in the viewer.
- Pin data must come from a primary source (manufacturer docs). Cite the source in the part's description, and flag anything assumed.
- After changing the model, run `npm test`. After changing the viewer, open it and check it by eye.

## Sources and assumptions
- ESP32-S3-DevKitC-1 pins: Espressif's user guide, v1.1 header tables.
- Classic ESP32-DevKitC V4 pins: Espressif ESP32-DevKitC V4 user guide (esp-dev-kits), J2 and J3 header tables. Strapping pins (0, 2, 5, 12, 15) and input-only pins (34–39) are from the ESP32 datasheet, not the guide.
- ESP32-C5-DevKitC-1 pins: Espressif's user guide, v1.2 header tables. Boards from PW-2025-04-0446 on use these; v1.1 differs.
- Raspberry Pi Pico pins, power pins and 0.7 in row spacing: Raspberry Pi Pico datasheet (RP-008307-DS), figure 2 and section 2.1. I²C/UART pin options: RP2040 datasheet, table 280.
- DHT22 pins and 3.3–5.5 V supply: Aosong AM2302 data sheet. The 4.7–10 kΩ pull-up value and the 3-pin module's pin order and onboard pull-up are assumed (seller listings).
- Assumed, not verified:
  - DevKitC header spacing of 1.0 in (`rowSpacing: 10`).
  - Joined boards: board 2's row a sits 1.3 in below board 1's.
  - The MB102 overhangs about four columns of the main area.
  - Rails have a hole in every column. Real rails skip one every five.

## Known gaps
Deferred from reviews; none loses data today. Fix when touching the area.
- Tests: temp `HOME` folders and design dirs made by `test/helpers/mcp.js` and `test/session.test.js` are never removed. The viewer's toast for a refused browser edit was not checked by eye.
- Routing (`model.js`):
  - `analyze()` runs once per added wire during `routeNets()` (geometry context is cached once per route). Fine at current sizes.
  - The split-rails routing test only checks column <= 32, not which rail is fed.
- `CLAUDE_CODE_SESSION_ID` is assumed to stay the same when a session is resumed. It did across a restart; not seen on `--resume`.

## Ideas not done yet
- Rails that skip a hole every five, to match real boards.
- More parts: relay, potentiometer.
- An auto-layout helper that suggests where to place parts.
- Cleaning up old session design files.
- Exporting a wiring list or schematic.
- An ammeter or LED simulation in the viewer. The earlier claude.ai prototype had these.
