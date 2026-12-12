# OBS Retro-BH

A local-first OBS scene studio: warm monochrome ink stippling, celestial motion, live-configurable typography, timers and restrained sound reactions.

## Scene demos

Looping recordings of the OBS Browser Source outputs with their default artwork and titles. The GIFs are silent.

| Starting · Solar system | BRB · Black hole | Goodbye · Earth and Moon |
| --- | --- | --- |
| ![Solar-system planets orbiting a stippled Sun above the Starting soon title](docs/demo/starting.gif) | ![Ink-stipple particles circulating around a black hole above the Be right back title](docs/demo/brb.gif) | ![The Moon orbiting a stippled Earth above the Until next orbit title](docs/demo/goodbye.gif) |

## Portable candidates

Unsigned Windows x64, macOS Intel/Apple Silicon and glibc Linux x64/ARM64 candidates bundle Node and keep settings outside the archive. See [portable quick start](docs/PORTABLE.md) and the [release gates](docs/RELEASE-CHECKLIST.md). These are candidates, not claims of real OBS support on every target.

Build on the matching OS/architecture with current Node and a ZIP-capable `tar` (Windows includes `tar.exe`): `node scripts/build-portable.mjs --target windows-x64` (replace the target for other platforms). Outputs and SHA-256 checksums are in `dist/`. Verify your own built archive with `node scripts/build-portable.mjs --verify <archive> --target <target>`; verification runs the bundled executable. The `prod` workflow builds and verifies Windows x64 and Linux x64. A `v<version>` tag matching `package.json` and pointing to the current `prod` tip triggers the draft GitHub Release workflow. See the [production release runbook](docs/PRODUCTION-RELEASE.md).

## Run from source

From the repository root, use Node.js **22 or newer**. No dependency install or build step is required:

```sh
npm start
```

Open **http://127.0.0.1:8090/config**. The server binds to loopback only. Keep it running while using the Browser Sources.

### Clean OBS outputs

Set each Browser Source to **1920 × 1080**, preferably 30 FPS:

- Starting: http://127.0.0.1:8090/scene/starting
- BRB: http://127.0.0.1:8090/scene/brb
- Goodbye: http://127.0.0.1:8090/scene/goodbye

These contain only artwork and enabled user elements—no navigation, branding, telemetry, footers, audio dialogs or diagnostics. Enable OBS “Shutdown source when not visible” to avoid spending CPU on inactive scenes. Smaller browser windows letterbox/scale the Full HD composition.

The original POC remains in `scratch/poc/`, independently runnable on port 8088. The production app does not use that folder at runtime.

## Configure

1. Choose a scene in the studio.
2. Edit title/subtitle, countdown or elapsed break timer, clock/date, announcements, social text or a next-stream message. Everything is individually optional.
3. Draft changes appear **only in the preview**.
4. **Load defaults** in the left sidebar restores all scenes and shared settings (including custom CSS and audio) in the preview after confirmation. It does not change live OBS until you Save. The Layout tab also has a per-scene reset.
5. **Save to OBS** broadcasts the saved configuration to all open outputs without replacing their artwork canvas. Text, layout, timer and CSS changes leave the OBS audio connection in place. Changing the audio endpoint or turning OBS audio on or off can reopen or close that connection.

Typography defaults to **Meridian / Jost**, with **Plate / Spectral** as an editorial alternative. Transit adds a thin orbital mark, Ephemeris a serif title with a measuring rule, and Contact Sheet bold type with film marks. **Type → React to OBS audio** lets a scene's title and design marks respond to the selected OBS input. It's off by default and respects reduced motion and preview pause. Both fonts and their SIL OFL licenses are bundled locally. Layout presets, size, width, offsets and text colors are configurable. Long text wraps; warnings do not automatically hide or shrink content.

The timer buttons use **saved settings**. Start/restart, pause, resume and reset are shared across outputs. Absolute deadlines persist across page refreshes and server restarts. Editing visual styles preserves active timers; changing a timer's duration/mode resets that timer on Save. Countdown completion changes its displayed message; it does not switch OBS scenes.

Clock/date support configurable IANA time zones and locales. For the Philippines use **Asia/Manila**. Friendly entries such as **Manila**, **Philippines Manila**, and **UTC+8** are also accepted and saved as standard identifiers. Whole-hour UTC/GMT offsets are supported; use an IANA zone for fractional offsets. Next-stream/announcement/social fields are text, not an automatic scheduling service.

## Celestial studio

- **Preset library** → Meridian, Atlas or Observatory applies a coordinated print, palette and typographic treatment to all three scenes. Text, CSS, timers and OBS connection settings stay intact. You can also name a full draft snapshot, rename it, or load and save it under another name. **Preview previous save** restores the configuration from before the last successful studio save in this browser. Snapshots and this backup live in local browser storage for the current origin, not the portable data folder. They include text, audio source names and CSS, but not passwords, tokens or running timer state. Clear site data to remove them. Export JSON for durable backups.
- **Artwork** → choose a shared ink and paper palette, then customize the scene's subject, print, grain, texture, lighting and motion. The three original subjects plus Lunar eclipse, Saturn, Binary stars, Deep space, Solar eclipse and Voyager are available on any of the three existing URLs. Changing a palette resets the two shared text inks; adjust them afterwards under **Type**. Saved projects without design settings retain the original composition and visible meter labels.
- **Type** → choose from nine type treatments. **Layout** → dock the timer below the caption or right-align it, move the caption block with the mouse (Alt bypasses snapping to the original offsets), or focus its dashed outline and nudge with arrow keys (Shift for ten pixels). Copy type and layout across scenes if desired. Custom CSS can override these controls.
- **Audio** → choose a waveform treatment, placement, gain, perspective, size, labels and density. Enable a wave or type reaction and use **Simulate sound in preview** to audition without OBS. Simulation is never sent to live outputs. **Artwork → Audio response** controls the illustration independently.
- **Compare** switches between your draft and saved scene. Undo/Redo stores up to 50 draft steps in memory. Zoom, fullscreen, guides, drag outlines, demo audio and preview pause are studio-only. **Stream readiness** summarizes the current preview, connection and timer, not actual OBS rendering or encoding performance.
- Motion profiles target 15, 30 or 60 fps or hold the illustration still. Actual frame rate depends on hardware and browser source settings. Entrances play on source load, not every save; **Replay** auditions them in the studio. Formation stages the solar system; Homecoming eases the artwork and audio to stillness over twelve seconds. These are in-source effects, not OBS stingers or scene switches. Reduced motion suppresses entrances. Live timers continue while artwork is still.

Older builds do not understand the new design fields. Back up state before downgrading.

### Black hole motion

The disk and its lensed images share one rotation law. The lower crescent now moves **left to right** for the default camera, as predicted by tracing the same orbit through the underside image. Grains fade at image boundaries instead of transferring between images.

With Black hole selected (including Intermission's original subject), **Artwork → Scientific display** removes the extra horizontal stretch, decorative highlights, added density pattern and audio modulation from the illustration. The speed slider remains a playback control. Text and audio meters are independent. This is a non-spinning, thin-disk illustration, not a gas simulation. See [model, limits and verification](docs/BLACK-HOLE.md).

## Custom CSS / AI styling

The CSS tab supports a global stylesheet plus a per-scene stylesheet loaded last. **Copy AI brief** supplies the selectors, dimensions, fonts and constraints. CSS runs inside an independent text-overlay document, separate from the artwork and studio controls. User strings are text, not executable HTML or JavaScript. External resources/imports are blocked; fonts work offline.

See [CSS styling guide](docs/CSS-STYLING.md) for selectors, variables and examples. Export/import settings as JSON; exports include your draft CSS but never OBS passwords or session tokens. Reload saved settings or reset a scene if a stylesheet hides/misplaces its content.

## OBS audio

The server maintains **one read-only OBS WebSocket connection** for all outputs. Default: `ws://127.0.0.1:4455`. Configure endpoint, source name/UUID and intensity in the Audio tab, then Save. Blank source uses the strongest active input, not the master/program mix. Reconnect/authenticate after saving if needed.

Passwords entered there remain in server memory, not state files, exports, URLs or browser scene pages. They must be re-entered after server restart; alternatively provide the server's `OBS_PASSWORD` environment variable. Local `.env` files are ignored by Git but are not loaded automatically; Node's `--env-file` option may be used explicitly. Never expose an unauthenticated OBS socket or this studio to the LAN/internet.

**Audio → Show mic wave / Show desktop audio wave** adds either or both ink-dot waterfalls to the selected scene. Pick the microphone and desktop audio inputs by their OBS mixer names or UUIDs, then click **Save to OBS**. The desktop input defaults to `Desktop Audio`; the mic selector also drives the existing artwork reactions. Both waves share the same OBS connection. New samples appear at the front; the older rows recede over about two seconds. Fast RMS, peak and transient envelopes drive each ridge; stereo balance (when present) shifts its center. The ridges soften and fade as they travel. This is not a frequency display. Preview pause clears the meter; reduced motion shows only the current raised ridge. Use `#audio-waterfalls` in custom CSS to reposition the pair, or `#mic-waterfall` and `#desktop-waterfall` to style each one.

Sound responses use smoothed input loudness/peaks, **not FFT/frequency bands or BPM detection**. Rings breathe subtly, Jupiter's storm responds, the Sun/sunspots and oceans shimmer, and accretion particles brighten/speed up gently. Asteroid dust, aurora, stars and Moon details add restrained responses. No geometric solar flare loops. Reduced-motion preferences freeze artwork motion/reactions.

## Persistence & security

- Saved settings and timers: `.local/state.json` (Git-ignored) for a source checkout. Portable builds use a separate [user data directory](docs/PORTABLE.md#where-your-data-lives). Back up `state.json` before deleting it.
- Concurrent edits are revision-checked, not silently overwritten.
- Save/auth/timer actions require an ephemeral local write token; Host/Origin checks, request limits and a local-resource CSP apply.
- Public files are restricted by resolved filesystem path. No credentials in the public configuration schema.
- Configuration errors or missing assets are reported in the studio, not as technical labels over the live scenes.

This is a local desktop tool—not an internet-hosted multi-user service. `PORT` overrides 8090.

## Tests

```sh
npm test             # production unit and integration tests
npm run test:poc     # retained POC regression suite
npm run test:browser # real headless Chrome end-to-end checks
npm run test:browser -- --benchmark-brb # 10 s at 1920×1080, default 30 fps, no GPU
```

Set `CHROME_BIN` if Chrome is not in a standard installation path. The browser suite uses temporary settings and a simulated loopback OBS server, never a real OBS instance. It verifies draft isolation, live updates, renderer preservation, CSS isolation, both bundled fonts, settings export/import, conflicting edits, synchronized timer pause/resume/reload, clock/date validation, overflow warnings, scene/asset rendering and the server-side audio bridge. It saves an ignored diagnostic screenshot under `.local/browser-results/`.

The BRB benchmark measures the black hole's steady-state draw cadence and median/95th-percentile render cost after the ray map loads. Compare runs on the same machine with other workloads closed. At 30 fps a frame has 33.3 ms for rendering **and** other work. This is not a measurement of OBS encoder performance.

Real OBS/CEF, encoding-time performance, perceptual audio intensity and longer streaming sessions still need review on the target machine.

## Structure

- `public/celestial/`: extracted renderer, physics, grain, maps and read-only audio client.
- `public/js/`: configuration editor, clean output/overlay controllers, schema, timers and live client.
- `public/css/`: separate studio, artwork viewport and text-overlay styles.
- `server/`: persistence, HTTP/SSE API and OBS audio bridge.
- `tests/`, `scripts/`: production tests and browser runner.
- `scratch/`: retained POC and its documentation; research/browser caches excluded.

See [design decision](docs/DESIGN.md), [production notes](docs/PRODUCTION.md), and [renderer provenance](public/celestial/NOTICE.md).

## Development provenance

According to the project maintainer, OBS Retro-BH was created using **T3 Code** with the **Pi** provider and the **GPT 6.2 Sol** model. The maintainer also credits T3 Code orchestration for council reviews with free **OpenCode** models. See the [design decision record](docs/DESIGN.md) for the original design consultation.

## License

Project code is licensed under the [MIT License](LICENSE). The bundled Node runtime, maps and fonts retain their own licenses and notices.
