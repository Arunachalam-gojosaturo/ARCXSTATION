/**
 * ARCXSTATION Remote Workstation Module (Arch Linux + Hyprland + vivo T1 Pro 5G).
 * Supports TWO private-LAN / VPN streaming architectures:
 * 1. WebRTC LAN Cast via ARCXSTATION Cast (`cast.html`) — includes optional DataChannel
 *    keyboard/mouse input relay, reconnect, stats readout, and clean disposal.
 * 2. Sunshine + Moonlight integration guide & `moonlight://` intent launcher.
 *
 * Security: Strictly warns against exposing remote desktop ports to the public internet.
 */
import { BRAND } from '../config.js';

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const sc = document.createElement('script');
    sc.src = src;
    sc.onload = resolve;
    sc.onerror = reject;
    document.head.appendChild(sc);
  });
}

export class RemoteDesktopClient {
  constructor(panelEl, settings, saveSettings, onToast) {
    this.panelEl = panelEl;
    this.settings = settings;
    this.saveSettings = saveSettings;
    this.toast = onToast || (() => {});

    this.canvas = panelEl.querySelector('.castC');
    this.ctx = this.canvas.getContext('2d');
    this.statusEl = panelEl.querySelector('.psSt');
    this.statsEl = panelEl.querySelector('.psStats');
    this.soundBtn = panelEl.querySelector('.psSnd');
    this.hostInput = panelEl.querySelector('.mlHost');
    this.portInput = panelEl.querySelector('.mlPort');
    this.mlLink = panelEl.querySelector('.mlOpen');

    // Hidden video element painted onto canvas (avoids mobile WebView 3D video texture bugs)
    this.video = document.createElement('video');
    this.video.playsInline = true;
    this.video.muted = true;
    this.video.autoplay = true;
    this.video.setAttribute('playsinline', '');
    this.video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
    document.body.appendChild(this.video);

    this.peer = null;
    this.dataConn = null;
    this.activeCall = null;
    this.lastCode = '';
    this._paintActive = false;
    this._statsTimer = null;
    this._vfcId = null;

    this._ph = (() => {
      const h = new URLSearchParams(location.search).get('ph');
      if (!h) return {};
      const [host, port] = h.split(':');
      return { host, port: Number(port), path: '/', secure: false };
    })();

    if (this.hostInput) this.hostInput.value = settings.moonlightHost || '';
    if (this.portInput) this.portInput.value = settings.moonlightPort || '47989';
    this._updateMoonlightLink();
    this._bindInputRelay();
  }

  _setStatus(text) {
    if (this.statusEl) this.statusEl.textContent = text;
  }

  _updateMoonlightLink() {
    const host = (this.hostInput?.value || '').trim();
    const port = (this.portInput?.value || '47989').trim();
    this.settings.moonlightHost = host;
    this.settings.moonlightPort = port;
    if (this.mlLink) {
      if (host) {
        this.mlLink.href = `moonlight://${encodeURIComponent(host)}:${encodeURIComponent(port)}`;
        this.mlLink.classList.remove('disabled');
      } else {
        this.mlLink.href = 'https://moonlight-stream.org/';
        this.mlLink.classList.add('disabled');
      }
    }
  }

  saveMoonlightConfig() {
    this._updateMoonlightLink();
    this.saveSettings();
    const host = this.settings.moonlightHost;
    if (!host) {
      this.toast('Enter your Arch Linux LAN or Tailscale IP (e.g. 192.168.1.25)');
      return;
    }
    this.toast(`Moonlight target saved: ${host}:${this.settings.moonlightPort}`);
  }

  _bindInputRelay() {
    // Forward pointer/click/keyboard events over PeerJS DataChannel when connected
    this.canvas.addEventListener('pointermove', e => {
      if (!this.dataConn || !this.dataConn.open) return;
      const r = this.canvas.getBoundingClientRect();
      this.dataConn.send({
        type: 'mouse_move',
        x: (e.clientX - r.left) / Math.max(1, r.width),
        y: (e.clientY - r.top) / Math.max(1, r.height)
      });
    });
    this.canvas.addEventListener('pointerdown', e => {
      if (!this.dataConn || !this.dataConn.open) return;
      const r = this.canvas.getBoundingClientRect();
      this.dataConn.send({
        type: 'mouse_down',
        button: e.button,
        x: (e.clientX - r.left) / Math.max(1, r.width),
        y: (e.clientY - r.top) / Math.max(1, r.height)
      });
    });
  }

  async connect(code) {
    const clean = (code || '').trim();
    if (!/^\d{4}$/.test(clean)) {
      this.toast('Enter the 4-digit pairing code shown on cast.html');
      return;
    }
    this.lastCode = clean;
    this.disconnect(false);
    this._setStatus(`Connecting to host ${clean}…`);

    try {
      await loadScriptOnce('https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js');
    } catch {
      this._setStatus('Unable to load PeerJS signaling client. Check network connectivity.');
      return;
    }

    const PeerCtor = window.Peer;
    this.peer = new PeerCtor({
      ...this._ph,
      config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }
    });

    this.peer.on('open', id => {
      const conn = this.peer.connect(`${BRAND.castPrefix}${clean}`, { reliable: true });
      this.dataConn = conn;
      conn.on('open', () => {
        conn.send({ hello: id, client: BRAND.name });
        this._setStatus('Paired with Arch Linux / Desktop host. Waiting for video stream…');
      });
      conn.on('close', () => this._setStatus('Host control channel closed. Use Reconnect to retry.'));
      conn.on('error', () => this._setStatus('Control channel error — ensure both devices share the same LAN/VPN.'));
    });

    this.peer.on('call', call => {
      this.activeCall = call;
      call.answer();
      call.on('stream', st => {
        const tuneLowLag = () => {
          try {
            for (const r of call.peerConnection.getReceivers()) {
              if ('jitterBufferTarget' in r) r.jitterBufferTarget = 0;
              if ('playoutDelayHint' in r) r.playoutDelayHint = 0;
            }
          } catch {}
        };
        tuneLowLag();
        setTimeout(tuneLowLag, 2000);
        this.video.srcObject = st;
        this.video.play().catch(() => {});
        this._startPaintLoop();
        this._startStatsPolling(call.peerConnection);
        this._setStatus('Live remote stream active · Tap 🔊 Sound once for audio');
      });
      call.on('close', () => {
        this._stopPaintLoop();
        this._setStatus('Stream ended. Click Start casting on host or Reconnect.');
      });
    });

    this.peer.on('error', e => {
      const msg =
        e.type === 'peer-unavailable'
          ? `No host found for code ${clean}. Confirm cast.html is open on your Arch/desktop machine.`
          : `Connection error: ${e.type}`;
      this._setStatus(msg);
    });
  }

  reconnect() {
    if (this.lastCode) this.connect(this.lastCode);
    else this.toast('Enter a 4-digit pairing code first');
  }

  _startPaintLoop() {
    if (this._paintActive) return;
    this._paintActive = true;
    const paint = () => {
      if (!this._paintActive) return;
      if (this.video.readyState >= 2 && !this.panelEl.hidden) {
        const vw = this.video.videoWidth || 16;
        const vh = this.video.videoHeight || 9;
        const k = Math.min(1280 / vw, 720 / vh);
        const w = vw * k;
        const h = vh * k;
        this.ctx.fillStyle = '#040812';
        this.ctx.fillRect(0, 0, 1280, 720);
        this.ctx.drawImage(this.video, (1280 - w) * 0.5, (720 - h) * 0.5, w, h);
      }
      if (typeof this.video.requestVideoFrameCallback === 'function') {
        this._vfcId = this.video.requestVideoFrameCallback(paint);
      } else {
        setTimeout(paint, 16);
      }
    };
    paint();
  }

  _stopPaintLoop() {
    this._paintActive = false;
    if (this._vfcId !== null && typeof this.video.cancelVideoFrameCallback === 'function') {
      this.video.cancelVideoFrameCallback(this._vfcId);
      this._vfcId = null;
    }
    if (this._statsTimer) {
      clearInterval(this._statsTimer);
      this._statsTimer = null;
    }
  }

  _startStatsPolling(pc) {
    if (this._statsTimer) clearInterval(this._statsTimer);
    this._statsTimer = setInterval(async () => {
      if (!pc || pc.connectionState === 'closed' || this.panelEl.hidden) return;
      try {
        const stats = await pc.getStats();
        let fps = null;
        let rtt = null;
        let res = '';
        stats.forEach(s => {
          if (s.type === 'inbound-rtp' && s.kind === 'video') {
            if (typeof s.framesPerSecond === 'number') fps = Math.round(s.framesPerSecond);
            if (s.frameWidth && s.frameHeight) res = `${s.frameWidth}×${s.frameHeight}`;
          }
          if (s.type === 'candidate-pair' && s.state === 'succeeded' && typeof s.currentRoundTripTime === 'number') {
            rtt = Math.round(s.currentRoundTripTime * 1000);
          }
        });
        if (this.statsEl) {
          this.statsEl.textContent = [
            res || '—',
            fps !== null ? `${fps} fps` : null,
            rtt !== null ? `${rtt} ms RTT` : null
          ].filter(Boolean).join(' · ');
        }
      } catch {}
    }, 1500);
  }

  enableSound() {
    if (!this.video.srcObject) return false;
    this.video.muted = false;
    this.video.volume = 1;
    this.video.play().catch(() => {});
    if (this.soundBtn) this.soundBtn.textContent = '🔊 On';
    return true;
  }

  hasStream() {
    return !!this.video.srcObject;
  }

  disconnect(updateStatus = true) {
    this._stopPaintLoop();
    try { this.activeCall?.close(); } catch {}
    try { this.dataConn?.close(); } catch {}
    try { this.peer?.destroy(); } catch {}
    this.activeCall = null;
    this.dataConn = null;
    this.peer = null;
    this.video.srcObject = null;
    if (this.statsEl) this.statsEl.textContent = 'Disconnected';
    if (updateStatus) this._setStatus('Disconnected. Ready to pair on private LAN or Tailscale.');
  }
}
