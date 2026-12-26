# STAGE 1 — SK Vision Technical Audit

**Project:** SK Vision → ARCXSTATION  
**Baseline Commit:** `6497e94`  
**Backup Location:** `backup/sk-vision-original/`  
**Target Device Baseline:** vivo T1 Pro 5G (Snapdragon 778G, Adreno 642L, 1080×2400 AMOLED, DPR ≈ 2.6–2.75)  
**Reported Baseline Performance:** ~16–20 FPS  

---

## 1. Repository Inventory

| File | Lines | Purpose |
|---|---:|---|
| `index.html` | 1,073 | Complete single-file monolith (CSS, HTML, ES module JS) |
| `cast.html` | 104 | Standalone WebRTC screen-share sender (PeerJS) |
| `README.md` | 3 | Brief description |
| `LICENSE` | 21 | License file |
| `.nojekyll` | 0 | GitHub Pages static marker |

There was no build system, no `package.json`, no modular structure, no Capacitor/Android configuration, and no automated checks.

---

## 2. Runtime Dependencies

All dependencies were loaded directly from public CDNs at runtime:
- `three@0.160.0` + `CSS3DRenderer` (`cdn.jsdelivr.net`)
- `@mediapipe/tasks-vision@0.10.14` (`HandLandmarker`, WASM runtime, ~8 MB float16 model)
- `peerjs@1.5.4` (`unpkg.com`, lazy-loaded for WebRTC cast)
- YouTube IFrame Embed API (`postMessage`)
- Spotify Embed IFrame API (`open.spotify.com/embed/iframe-api/v1`)
- TradingView Widget Embeds (`s.tradingview.com`)
- Open-Meteo Forecast API & BigDataCloud Reverse Geocoding (keyless)

---

## 3. Existing Functionality Inventory (Preserved)

- Rear-camera passthrough (`getUserMedia` `facingMode: 'environment'`)
- Gyroscope/orientation camera control (`deviceorientation` + `slerp`)
- Hybrid `CSS3DRenderer` (floating DOM/iframe windows) + `WebGLRenderer` (3D objects & mini-game)
- MediaPipe `HandLandmarker` (2 hands, GPU delegate with CPU fallback)
- Hand gestures: pointing cursor, pinch click, pinch-hold drag/spin, two-hand pinch scale, double-pinch focus toggle, point-and-hold dwell click, fist close, open-palm radial app ring
- Panels: YouTube player, Hand controls info, Web browser (with history & bookmarks), Virtual keyboard, Spotify player, PS5 WebRTC cast (canvas-painted video workaround for 3D compositing), Stocks (TradingView), Clock, Weather
- World modes: `room` (camera passthrough) and `space` (starfield & nebula canvas)
- Air drawing (3D strokes attached to world or panel, free/line modes, color swatches, undo, clear, optional persistence)
- Pop balloon mini-game (60 s round, particles, high score in `localStorage`)
- 3D objects: Planet, Rocket, Torus Knot, Crystal, Donut
- Flat touch mode (`flatOn`/`flatOff`) for clicking inside embedded iframes
- Composite snapshot capture & share
- Yaw-relative layout persistence in `localStorage` (`skv-layout-v1`)
- Game mode toggle (pauses hand tracking during low-latency streaming)

---

## 4. Identified Performance Bottlenecks

### Critical Bottlenecks (Directly Causing 16–20 FPS)
1. **Conflated FPS counter (`index.html:780, 1045`)**: `frames++` incremented inside `track(now)` only when `hl.detectForVideo()` executed. It reported inference ticks as "fps" while hiding actual render FPS, camera FPS, and frame time spikes.
2. **Synchronous MediaPipe inference on the main thread every video frame (`index.html:776–781`)**: `detectForVideo(cam, now)` ran synchronously inside `requestAnimationFrame` on every camera frame with no frame-budget throttle, blocking UI/WebGL/CSS3D rendering on Snapdragon 778G.
3. **Oversized default camera resolution (`1280×720`)**: Higher upload and preprocessing cost per inference cycle than necessary for hand landmark tracking on a mobile screen.
4. **Triple fullscreen 2D canvases at `DPR = min(devicePixelRatio, 2)`**: `#hands`, `#env`, and `#fx` each allocated up to `2×` backing resolution (4× pixel count), creating extreme fill-rate pressure on mobile GPUs alongside WebGL and CSS3D compositing.
5. **Uncached Space nebula rendering (`index.html:409–426`)**: `drawEnv()` created 4 fullscreen `createRadialGradient` fills and projected/drew 1,400 stars every frame.
6. **DOM destruction/recreation on radial menu open (`index.html:526`)**: `ringEl.innerHTML = ringEl.innerHTML;` tore down and rebuilt all 18 buttons on every palm trigger, causing layout thrash and GC spikes.
7. **Three-pass air drawing with per-vertex allocations (`index.html:495–508`)**: `drawFx()` called `strokeWorld()` (cloning a `THREE.Vector3` every vertex) and re-stroked every path 3 times per frame even when idle.

### High-Impact Bottlenecks & Leaks
8. **Zero per-frame caching / vector reuse**: `rayDir()`, `fwd()`, `flatFwd()`, `panelAt()`, `onPanel()`, `objAt()`, and `toScr()` created new `Vector3`/`Vector2`/array instances inside every animation frame.
9. **Continuous rendering when idle or backgrounded**: `loop()` never paused on `document.hidden`; `gl.render()`, `css.render()`, `fx.clearRect()`, and `hx.clearRect()` executed unconditionally every frame even when no objects, strokes, hands, or camera deltas existed.
10. **Unconditional `localStorage` serialization every 3 seconds (`index.html:1068`)**: `setInterval(saveLayout, 3000)` serialized the full workspace state repeatedly even when nothing moved.
11. **WebGL geometry & material leaks**: `clearObj()` and balloon removal removed meshes from `glScene` without calling `.geometry.dispose()` or `.material.dispose()`.
12. **High-poly default primitives**: `SphereGeometry(100, 48, 32)`, `TorusKnotGeometry(85, 26, 180, 24)`, `TorusGeometry(90, 47, 32, 64)` with `antialias: true` and fixed DPR on mobile.
13. **Infinite `paintCast` loop (`index.html:284–291`)**: Once started, `paintCast` kept polling frames even after the cast panel was hidden or disconnected.

### Bugs, Security & UX Findings
14. **Unused/dead state**: `palmLock` was declared and reset but never read.
15. **Hardcoded external links**: `cast.html` URL pointed to `raw.githack.com/Sudhakaran7/SK-Vision/main/cast.html`, PeerJS IDs used `skvision-cast-`, and YouTube/Spotify defaulted to demo content (`aqz-KE-bpKQ` / generic playlists).
16. **Permissive origin check (`index.html:386`)**: `/youtube/.test(e.origin)` matched any domain containing `"youtube"` instead of validating exact origins.
17. **Interval cleanup missing**: `tickClock`, `loadWeather`, and `saveLayout` intervals were never cleared on teardown/background.
18. **Missing `castPeer` cleanup**: Closing or resetting cast did not gracefully release PeerJS connections/tracks.
19. **Missing mobile/Android lifecycle & hardware APIs**: No Capacitor wrapper, no `visibilitychange` camera/render suspension, no VR mode, no real system monitor metrics.

---

## 5. Optimization Strategy (Stage 2)

1. Instrument **three independent metrics**: Camera FPS, Hand-Tracking Inference FPS (plus ms/frame), and Render FPS (plus ms/frame).
2. Add **Adaptive Performance Governor** (Low / Balanced / High / Auto) controlling camera resolution (`640×480` → `960×540` → `1280×720`), inference rate cap (12–30 Hz), WebGL pixel ratio (`0.75–1.5`), and 2D canvas DPR (`1.0–1.5`).
3. Keep `detectForVideo()` strictly deduplicated per video frame and skipped when rendering is behind frame budget.
4. Pre-allocate scratch vectors/matrices across `scene.js`, `motion.js`, `fx.js`, and `gestures.js`.
5. Pre-render nebula background onto an offscreen canvas; only regenerate on resize/theme change.
6. Skip unnecessary `gl.render`, `fx.clearRect`, and `hx.clearRect` passes when clean.
7. Properly dispose Three.js geometries/materials on mesh removal.
8. Dirty-check layout saves and pause expensive loops when hidden/backgrounded.
9. Replace `ringEl.innerHTML = ringEl.innerHTML` with CSS animation class restart.

---

## 6. Next Stage

Proceeding to **Stage 2 (Optimization)**, **Stage 3 (ARCXSTATION Transformation)**, **Stage 4 (Integrations)**, **Stage 5 (Virtual Workstation & VR)**, **Stage 6 (Android Capacitor Port)**, and **Stage 7 (Verification & Documentation)**.
