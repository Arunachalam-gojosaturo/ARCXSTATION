<div align="center">

<img src="./assets/icons/arcx-icon.svg" width="112" height="112" alt="ARCXSTATION ARC Reactor Logo" />

# ARCXSTATION

### **IMMERSIVE PERSONAL COMPUTING ENVIRONMENT**

*Turn your smartphone into a futuristic, hand-tracked mixed-reality workstation — built for **vivo T1 Pro 5G**, Web & Android.*

[![Platform](https://img.shields.io/badge/Platform-Web%20%7C%20Android%20(Capacitor%206)-00e5ff?style=for-the-badge&logo=android&logoColor=02050a)](./ANDROID-SETUP.md)
[![Tracking](https://img.shields.io/badge/Hand%20Tracking-MediaPipe%20Vision-2979ff?style=for-the-badge)](./js/tracking/handTracker.js)
[![Engine](https://img.shields.io/badge/3D%20Engine-Three.js%20%2B%20CSS3D-7c4dff?style=for-the-badge&logo=three.js&logoColor=white)](./js/engine/scene.js)
[![Package](https://img.shields.io/badge/Package-com.arcxstation.app-0b1220?style=for-the-badge)](./capacitor.config.json)
[![License](https://img.shields.io/badge/License-MIT-2efca6?style=for-the-badge)](./LICENSE)

**Owner:** [Arunachalam M. (`@Arunachalam-gojosaturo`)](https://github.com/Arunachalam-gojosaturo) &nbsp;•&nbsp; **Inspiration:** [SK-Vision](https://github.com/Sudhakaran7/SK-Vision)

</div>

---

## Credits & Inspiration

> This project is inspired by **[SK-Vision](https://github.com/Sudhakaran7/SK-Vision.git)**.  
> Full inspiration and original concept credits go to **[@Sudhakaran7](https://github.com/Sudhakaran7)** — thank you for creating the original browser mixed-reality foundation that sparked **ARCXSTATION**!

---

## Vision

**ARCXSTATION** transforms a regular Android phone into an **immersive personal computing workstation** inspired by futuristic HUD interfaces — combining deep charcoal glassmorphism, electric cyan/blue/violet accents, real camera passthrough, MediaPipe hand tracking, floating 3D windows, virtual workspaces, live GitHub & media panels, Arch Linux / Hyprland remote desktop streaming, and optional mobile VR mode.

No fake dashboards. No fabricated FPS numbers. Every button executes a real action, and every telemetry metric is measured directly from the device and browser APIs.

---

## Key Features

| Module | What It Does |
|---|---|
| **Performance Engine** | Separate real **Camera FPS**, **AI Inference FPS (+ ms)**, and **Render FPS (+ ms)** with a 60-second sparkline and **Adaptive Performance Governor** (`Auto`, `Eco 480p`, `Balanced 540p`, `High 720p`) |
| **Hand Tracking & Gestures** | MediaPipe `HandLandmarker` with video-frame deduplication, configurable Hz cap, pointing cursor + dwell click, pinch select/drag with hysteresis, two-hand pinch scale, open palm launcher/pause, fist close/minimize, and horizontal swipe workspace navigation |
| **Futuristic HUD & Workspaces** | Animated ARC Reactor startup sequence, black/charcoal glass panels, workspace switcher (**Command**, **Dev**, **Media**, **AR / Lab**), floating move/resize/minimize/restore windows, and flat touch mode for embedded iframes |
| **Live GitHub Integration** | Fetches real profile, avatar, bio, followers, and recently updated repositories for [`Arunachalam-gojosaturo`](https://github.com/Arunachalam-gojosaturo) via the official GitHub REST API (with loading, error, rate-limit, and cached offline states) |
| **YouTube Music Player** | Official embedded player featuring **SIENNA SPIRO — The End Of The World (From "Avengers: Doomsday")** ([watch](https://www.youtube.com/watch?v=_e2zsZGYQ_g)), thumbnail artwork, audio-reactive visualizer, no forced audio autoplay, and restriction fallback |
| **Spotify Playlist Panel** | Official Spotify Embed/IFrame API loaded with the personal playlist ([listen](https://open.spotify.com/playlist/6ubwzk54oWADPq1er4kg4W?si=-kRXtFEkScGewAuE2jp0Cw)), with loading, retry, and offline fallback |
| **Virtual Workstation** | Client-side workstation **Terminal**, **Code Editor** (live sandboxed HTML/JS runner + save + download), **File Manager** (local file picker / File System Access API), Browser, Virtual Keyboard, Markets (TradingView), Weather (Open-Meteo), Clock, Air Draw, and Pop Lab 3D game |
| **Arch Linux / Hyprland Remote** | Upgraded `cast.html` WebRTC LAN sender with live RTT/FPS stats and Sunshine + Moonlight deep-link launcher (strictly private LAN / Tailscale — never expose ports publicly) |
| **Mobile VR Mode** | Opt-in Side-by-Side (SBS) stereo cinema view with adjustable IPD/focal/scale plus Three.js 180°/360° local video playback |
| **Android App (Capacitor 6)** | Full Gradle + Kotlin project (`com.arcxstation.app`), custom ARC Reactor launcher icons (`mdpi`–`xxxhdpi`), splash screen, runtime camera/mic permissions, immersive sticky fullscreen, and Android lifecycle pause/resume hooks |

---

## Performance Engineering (vivo T1 Pro 5G)

Original SK Vision baseline was **~16–20 FPS** on vivo T1 Pro 5G (Snapdragon 778G / Adreno 642L). ARCXSTATION fixes the real bottlenecks:

- Independent **Camera**, **AI Inference**, and **Render** FPS counters (fixing the original counter that only counted inference ticks).
- Video-frame deduplication so MediaPipe never processes the same camera frame twice.
- Adaptive camera capture (`640×480` → `960×540` → `1280×720`) and inference Hz capping to keep the UI thread responsive.
- Independent 2D canvas and WebGL pixel ratio scaling to drastically cut mobile fill-rate overdraw.
- Offscreen-cached Space Mode nebula backdrop (eliminates per-frame fullscreen radial gradients).
- Zero-DOM-thrash radial launcher animation, pre-allocated scratch vectors, GPU geometry/material disposal, dirty-checked layout saves, and background lifecycle suspension.

See full audit & benchmarking details in [AUDIT.md](./AUDIT.md) and [PERFORMANCE.md](./PERFORMANCE.md).

---

## Project Structure

```text
ARCXSTATION/
├── index.html                  # App shell & ARC Reactor boot sequence
├── cast.html                   # WebRTC host page for Arch Linux / Hyprland
├── css/                        # Design tokens, HUD, and floating panels
├── js/
│   ├── config.js               # Brand constants, verified URLs, defaults
│   ├── main.js                 # App orchestrator & adaptive render loop
│   ├── core/                   # perf.js, system.js, storage.js, audio.js
│   ├── engine/                 # scene.js, motion.js, camera.js, env.js, objects3d.js, fx.js, vr.js
│   ├── tracking/               # handTracker.js, gestures.js
│   ├── ui/                     # panels.js, launcher.js, githubModal.js
│   └── integrations/           # youtube.js, spotify.js, remoteDesktop.js, weather.js, stocks.js, workspace.js
├── assets/                     # Vector & PNG launcher icons + splash screen
├── android/                    # Ready-to-build Capacitor 6 Android project
├── scripts/                    # generate-assets.mjs, build-www.mjs, check-code.mjs
├── backup/sk-vision-original/  # Preserved original SK Vision backup
├── AUDIT.md                    # Stage 1 technical audit
├── PERFORMANCE.md              # Optimization report & benchmark guide
├── BUILD.md                    # Web build & run instructions
└── ANDROID-SETUP.md            # Android Studio & APK build guide
```

---

## Quick Start

### Web
```bash
npm run check       # Syntax, JSON, URL, and security verification
npm run build:www   # Package production web bundle into ./www
npm run serve       # Serve locally on http://localhost:4173
```

### Android Debug APK
```bash
npm install
npm run cap:sync
cd android && ./gradlew assembleDebug
```
Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`

Install directly over USB debugging:
```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

See [ANDROID-SETUP.md](./ANDROID-SETUP.md) for JDK 17 / SDK 34 setup notes.

---

## Documentation

- [AUDIT.md](./AUDIT.md) — Complete Stage 1 audit of the original SK Vision architecture
- [PERFORMANCE.md](./PERFORMANCE.md) — Optimization breakdown & on-device benchmark protocol
- [BUILD.md](./BUILD.md) — Web build, local serving, and Arch Linux / Hyprland cast guide
- [ANDROID-SETUP.md](./ANDROID-SETUP.md) — Capacitor Android setup, permissions, APK build, and native migration roadmap

---

## License & Acknowledgments

- Licensed under the [MIT License](./LICENSE).
- **Inspired by:** [https://github.com/Sudhakaran7/SK-Vision.git](https://github.com/Sudhakaran7/SK-Vision.git)
- **Credits:** [https://github.com/Sudhakaran7](https://github.com/Sudhakaran7)
- **Rebuilt & Engineered by:** [Arunachalam M. (`@Arunachalam-gojosaturo`)](https://github.com/Arunachalam-gojosaturo)
