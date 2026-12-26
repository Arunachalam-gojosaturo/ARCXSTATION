# ARCXSTATION Performance Optimization & Testing Report

**Target Hardware:** vivo T1 Pro 5G (Snapdragon 778G, Adreno 642L, 1080×2400 AMOLED)  
**Reported Baseline (SK Vision):** ~16–20 FPS  
**Target:** Stable 25–30 FPS (stretch: 30+ FPS where hardware permits)  

> **Honesty Note:** Real device FPS depends on live camera ISP throughput, thermal throttling, ambient lighting, and WebView GPU delegate behavior. Because this build environment has no physical vivo T1 Pro 5G attached, **no synthetic or fabricated FPS numbers are claimed here.** Use the built-in System Monitor panel (`CAM`, `AI`, `UI fps`, `avgFrameMs`, `avgInferMs`) on the real phone to record before/after measurements using the test protocol below.

---

## 1. Root Causes Fixed From Original SK Vision

| Bottleneck in SK Vision | Optimization Implemented in ARCXSTATION | Expected Impact |
|---|---|---|
| Single conflated `fps` counter only counted `detectForVideo` ticks | `PerformanceMonitor` tracks **Camera FPS**, **Inference FPS (+ ms)**, and **Render FPS (+ ms)** independently with a 60s sparkline | Accurate bottleneck diagnosis (camera vs AI vs render) |
| Synchronous MediaPipe inference on every camera frame inside `rAF` | `HandTracker.step()` enforces frame deduplication (`currentTime`) + configurable `inferMaxHz` cap + automatic slowdown when `avgFrameMs > 40ms` | Frees main thread for smooth 25–30+ FPS UI/rendering |
| Fixed `1280×720` camera capture | Adaptive profiles: `Eco 640×480` / `Balanced 960×540` / `High 1280×720` | Significantly cuts texture upload & MediaPipe preprocessing cost |
| 3 stacked fullscreen 2D canvases at `DPR = min(dpr, 2)` | Independent capped `canvasRatio` (1.0 on Eco/Balanced, 1.25 on High) and `glRatio` (0.75–1.5) | Up to 4× lower pixel fill-rate on FHD+ mobile displays |
| `drawEnv()` recomputed 4 fullscreen radial gradients + 1,400 stars every frame | `SpaceEnvironment` caches gradients onto an offscreen canvas (rebuilt only on resize) and scales star count by tier | Eliminates major Space Mode GPU stalls |
| `ringEl.innerHTML = ringEl.innerHTML` destroyed/recreated 18 DOM buttons on palm open | `RadialLauncher` restarts `.ring-open` CSS animation without touching DOM nodes | Removes reflow/GC hitch on launcher open |
| Three-pass air drawing with per-vertex `Vector3.clone()` | Two-pass neon draw, zero-alloc scratch vectors, skip `clearRect` when clean | Lower GC pressure and faster FX frames |
| Unconditional `gl.render()` / `css.render()` / `hx.clearRect()` | Dirty-flag gating + idle canvas skip | Less GPU work when scene/hands are idle |
| No WebGL geometry/material disposal | `disposeObjectTree()` called on `clearObj` and balloon pop/expiry | Prevents VRAM leaks over long sessions |
| Unconditional `localStorage` JSON dump every 3s | Dirty-checked `saveLayout()` every 5s + on `pagehide`/background | Eliminates periodic main-thread JSON stutter |
| Loops continued in background | Full pause/resume on `visibilitychange`, `pagehide`, and Android `onPause`/`onResume` | Stops battery drain & thermal throttling |
| High-segment 3D geometries & forced antialiasing | Mobile-friendly segment counts + profile-gated `antialias` | Reduced vertex/MSAA load on Adreno 642L |

---

## 2. Recommended vivo T1 Pro 5G Settings

- **Default:** `Auto` profile (starts at `Balanced 960×540`, `glRatio 1.0`, `canvasRatio 1.0`, `inferMaxHz 22 Hz`).
- If thermals rise or FPS dips below 23 for 3 consecutive seconds, `Auto` automatically steps down to `Eco 640×480` (`15 Hz` inference cap, `glRatio 0.75`).
- During **Remote Desktop / Game Mode**, tap **⚡ Game Mode** to pause hand tracking completely and dedicate maximum GPU/decoder bandwidth to the video stream.
- Use good ambient lighting so MediaPipe tracks cleanly at lower resolution without re-running palm detection.

---

## 3. On-Device Benchmark Protocol

Run on the vivo T1 Pro 5G (Chrome / Android WebView) in steady lighting:

1. **Baseline (`backup/sk-vision-original/index.html`)** — measure FPS after 30s warm-up:
   - Camera only (no hand in view)
   - 1 hand moving continuously
   - 2 hands moving continuously
   - Space mode + 2 floating panels
2. **Optimized ARCXSTATION (`index.html`)** — open **System Monitor** panel and record:
   - `CAM FPS`, `AI Infer FPS`, `avgInferMs`, `Render FPS`, `avgFrameMs`, active tier (`low`/`balanced`/`high`).
   - Repeat under `Eco`, `Balanced`, and `High` profiles.
   - Confirm backgrounding the app drops CPU/camera usage (`paused`), and resuming restores tracking cleanly.

| Scenario | SK Vision Baseline | ARCXSTATION (`Auto`) | Notes |
|---|---:|---:|---|
| 1 hand tracking | ~16–20 FPS (reported) | _Measure on device_ | Record `CAM / AI / UI` |
| 2 hands tracking | — | _Measure on device_ | Record `avgInferMs` |
| Space mode + panels | — | _Measure on device_ | Confirm cached nebula |
| Game Mode (tracking off) | — | _Measure on device_ | Max stream smoothness |
