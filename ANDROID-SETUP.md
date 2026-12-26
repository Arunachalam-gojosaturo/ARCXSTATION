# ARCXSTATION Android App Setup & APK Build Guide

**Application Name:** ARCXSTATION  
**Package ID:** `com.arcxstation.app`  
**Minimum SDK:** API 26 (Android 8.0)  
**Target SDK:** API 34 (Android 14)  
**Stack:** Capacitor 6 + Kotlin `BridgeActivity` + Hardware-Accelerated WebView  

> **Environment Note:** This development environment does not have JDK (`javac`), Gradle, or the Android SDK installed, so a compiled `.apk` binary was not generated here. The complete Capacitor configuration, Android manifest, Gradle project, Kotlin host activity, launcher icons, splash screen, and web bundle scripts are ready to compile directly on your Arch Linux workstation or in Android Studio.

> **Performance Honesty Note:** Wrapping the web app in Capacitor does **not** automatically increase FPS over Chrome — it runs inside Android System WebView. Real performance gains come from Stage 2's adaptive resolution, frame deduplication, inference Hz throttling, and reduced overdraw. If profiling on the vivo T1 Pro 5G later shows WebView ceiling limits, follow the native migration roadmap in Section 5.

---

## 1. Install Prerequisites on Arch Linux

```bash
# Java 17 + Android tools
sudo pacman -S jdk17-openjdk android-tools

# Install Android Studio (AUR) or Android command-line tools for SDK 34
yay -S android-studio
```

Open Android Studio once and install:
- **Android SDK Platform 34**
- **Android SDK Build-Tools 34.x**
- **Android SDK Platform-Tools**

Export environment variables (add to `~/.bashrc` or `~/.zshrc`):
```bash
export JAVA_HOME=/usr/lib/jvm/java-17-openjdk
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin"
```

---

## 2. Install Capacitor Dependencies & Sync Project

```bash
cd /home/arunachalam/SK-Vision
npm install
npm run check
npm run build:www
npx cap sync android
```

> `npx cap sync android` generates `android/capacitor.settings.gradle` and `android/app/capacitor.build.gradle`, and copies `./www` into `android/app/src/main/assets/public`.

---

## 3. Build the Debug APK

### Option A — Command Line (Gradle)
```bash
cd android
./gradlew assembleDebug
```
Output APK:
```text
android/app/build/outputs/apk/debug/app-debug.apk
```

### Option B — Android Studio
```bash
npm run cap:open
```
Wait for Gradle sync → **Build → Build Bundle(s) / APK(s) → Build APK(s)**.

---

## 4. Install & Test on vivo T1 Pro 5G

Enable **USB Debugging** on the vivo T1 Pro 5G, connect via USB, then run:
```bash
adb devices
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

### Checklist on Device
- [ ] App name displays as **ARCXSTATION** with custom ARC Reactor launcher icon
- [ ] Splash screen matches deep charcoal `#02050A` + ARC Reactor icon
- [ ] Runtime **Camera** & **Microphone** permissions prompt properly
- [ ] Immersive fullscreen hides status & navigation bars
- [ ] System Monitor shows real **CAM / AI / UI** FPS + Battery %
- [ ] Switching apps triggers `onPause` (pauses camera & render loop) and returning triggers `onResume`
- [ ] YouTube, Spotify, GitHub popup, LUNA panel, Remote Desktop, and VR Mode work cleanly

---

## 5. Permissions Summary (`AndroidManifest.xml`)

| Permission | Reason |
|---|---|
| `INTERNET` / `ACCESS_NETWORK_STATE` | MediaPipe model, GitHub API, Spotify, YouTube, Weather, LUNA backend, WebRTC |
| `CAMERA` | AR passthrough & MediaPipe hand tracking |
| `RECORD_AUDIO` / `MODIFY_AUDIO_SETTINGS` | LUNA voice input & optional mic-reactive visualizer |
| `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` | Local Open-Meteo weather (optional) |
| `BLUETOOTH_CONNECT` | Commented out — enable only if adding direct wireless accessory controls |

---

## 6. Future Native Performance Migration Roadmap (Only If Profiling Justifies It)

If WebView profiling on vivo T1 Pro 5G falls short of your stretch target (>30 FPS with dual hands):

1. **CameraX Native Plugin**: Replace `getUserMedia` with a Kotlin CameraX `ImageAnalysis` pipeline delivering `YUV_420_888` frames directly to a background thread.
2. **MediaPipe Tasks Vision Android SDK**: Run `HandLandmarker` on native GPU/NNAPI off the UI thread and stream only the compact 21-landmark float array to the HUD.
3. **OpenGL ES 3.0 Renderer**: Migrate 3D scene/objects/VR sphere rendering from WebGL to native GLES 3.0 or Filament only if WebGL fill-rate becomes the measured bottleneck.
