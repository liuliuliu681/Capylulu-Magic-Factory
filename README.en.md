# Capylulu Magic Factory

[简体中文](README.md) · [Test report](docs/TEST_REPORT.md) · [Asset rights](ASSET_LICENSE.md)

A playable Three.js miniature workshop. Drop a coin, follow a mechanical track through a staged magic sequence, then turn a layered holographic card under the light. This is an unofficial, non-commercial fan project and a personal engineering portfolio.

![The workshop in daylight, captured from the running production build](docs/showcase/cover.png)

[Single draw and foil inspection GIF](docs/showcase/single-draw.gif) · [Triple draw and particle effects GIF](docs/showcase/triple-draw.gif) · [Collection album GIF](docs/showcase/collection-album.gif)

[Card inspection](docs/showcase/holo-card.png) · [Three-card reveal](docs/showcase/triple-reveal.png) · [Album](docs/showcase/collection.png) · [Night](docs/showcase/workshop-night.png) · [Snow](docs/showcase/workshop-snow.png) · [Mobile viewport](docs/showcase/mobile-card.png)

## Run locally

Use Node.js 22 or later and a WebGL 2 browser. Runtime card layers, models, and audio are included.

```bash
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`. The development effects lab is available at `/vfx-lab.html`.

```bash
npm run build
npm run preview:dist
```

The wrapper directs temporary build files into the project. Run `npm run build -- --release` to produce the allowlisted, fingerprinted site under `.tmp/portable-build/site/`. Save data is scoped to the browser origin. Use the album's JSON export and import when moving between origins. [Deployment guide](docs/DEPLOYMENT.md)

## What the project does

- Runs a single or triple draw through a state-driven machine ceremony, camera transitions, and rarity-themed effects. In a triple draw, each card can be revealed and inspected individually before collecting all three.
- Renders 56 distinct cards with GLSL parallax, moving foil, sparkles and rounded card edges. The 14-page album supports filters, reopening collected cards, and progress export.
- Supports day and night, clear and snowy weather, synthesized audio and recorded score stems, quality presets, reduced motion and reduced flashes. Recorded score stems are rendered offline from the project composition script.
- Samples each slot independently. Pool weights are 60% R (32 cards), 28% XR (16 cards), and 12% UR (8 cards).

## Architecture

```mermaid
flowchart LR
    UI["DOM / touch input"] --> App["Application controller"]
    App --> FSM["Machine state machine"]
    FSM --> World["Three.js scene, camera and particles"]
    FSM --> Reveal["Reveal overlay"]
    Catalog["Layer catalogs and textures"] --> Worker["Worker normalization / LRU"]
    Worker --> Card["Shared native WebGL card canvas"]
    Reveal --> Card
    App --> Draw["Weighted picker / pending rewards"]
    Draw --> Save["LocalStorage / Web Locks"]
    Save --> Album["WebP album / JSON import and export"]
    Album --> Reveal
    Reveal -. "pause while modal is open" .-> World
```

**Stack** — TypeScript, Vite, Three.js, three.quarks, GSAP, GLSL, Web Audio, and Playwright.

| Constraint | Implementation |
| --- | --- |
| Seamless handoff between scene and overlay | The state machine drives camera and VFX cues. The app opens the overlay after its card textures are ready and coordinates background rendering with modal pause reasons. |
| Layered art at bounded rendering cost | The card normalizer aligns the layers and deduplicates in-flight jobs. It uses a worker with a main-thread fallback and retains four normalized card bundles. A single card canvas renders up to three cards, while album tiles use WebP. |
| Reliable collection through refreshes | A persisted pending reward holds the drawn card IDs. Slot-level claims and Web Locks where supported avoid double-counting when resuming. |
| Load and deploy under a repository path | Startup waits for required scene assets and the first rendered frame. Full-resolution layers load on demand. A production allowlist fingerprints assets and the app uses relative URLs. |

```text
src/core/        Application, state machine, quality
src/scene/       Scene, lighting, camera, weather
src/machine/     Interactive machine parts
src/cards/       Catalog, normalization and shaders
src/vfx/         Particle systems and reveal choreography
src/collection/  Weighted draws, reward claims and storage
src/ui/          HUD, card inspector, album and settings
public/          Runtime artwork, models, audio and workbenches
scripts/         Build and preview
tests/           Browser and pixel regression
```

The test report identifies browser, GPU, viewport, draw coverage, and the limits of mobile emulation and frame-callback measurements. The showcase records the running production build with reproducible draw inputs. [Test report](docs/TEST_REPORT.md)

Original program source is available under the [MIT License](LICENSE). Characters, brand, art, models, sound, and showcase media are covered by the separate [asset notice](ASSET_LICENSE.md). Contact the maintainer through [GitHub Issues](https://github.com/liuliuliu681/Capylulu-Magic-Factory/issues) for copyright or attribution corrections.
