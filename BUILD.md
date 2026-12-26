# ARCXSTATION Build Guide

## Prerequisites

- **Node.js** 18+ (tested with Node 26)
- **npm** 9+
- Optional for Android APK builds: JDK 17, Android Studio / Android SDK 34 (see [ANDROID-SETUP.md](ANDROID-SETUP.md))

---

## 1. Verify Code & Assets

```bash
# Regenerate PNG launcher icons & splash image (pure Node.js + zlib)
npm run assets

# Run syntax checks, JSON validation, required URL/brand assertions, and secret scan
npm run check
```

## 2. Build the Production Web Bundle (`./www`)

```bash
npm run build:www
```

This creates a clean `./www` directory containing only:
- `index.html`
- `cast.html`
- `css/`
- `js/`
- `assets/`

Excludes `backup/`, `android/`, `scripts/`, markdown documentation, and `node_modules/`.

## 3. Serve Locally for Web Testing

Camera (`getUserMedia`) and microphone APIs require **localhost** or **HTTPS**:

```bash
npm run serve
```

Open `http://localhost:4173`.  
To test on a phone over Wi-Fi, host behind HTTPS (for example GitHub Pages, Cloudflare Pages, Netlify, or a local HTTPS proxy with a trusted cert).

## 4. Using Arch Linux / Hyprland Remote Desktop Host (`cast.html`)

1. Open `cast.html` on your Arch Linux machine in Chromium/Brave (ensure `pipewire` + `xdg-desktop-portal-hyprland` are running).
2. Click **Start casting** and select your Hyprland screen/window.
3. On ARCXSTATION mobile, open **Remote Desktop** → enter the 4-digit pairing code → **Connect**.
4. For ultra-low-latency 60+ FPS with native wireless keyboard & mouse input, install **Sunshine** on Arch Linux and **Moonlight** on Android, and enter your private LAN / Tailscale IP inside the Remote Desktop panel.

> **Security:** Never forward remote desktop ports to the public internet. Always use private LAN, Tailscale, or WireGuard.

## 5. Preserved Original Backup

The untouched original SK Vision files are stored at `backup/sk-vision-original/` for reference and baseline comparison.
