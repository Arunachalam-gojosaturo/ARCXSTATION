/**
 * ARCXSTATION YouTube Player Integration.
 * Default video: SIENNA SPIRO - The End Of The World (From "Avengers: Doomsday")
 * URL: https://www.youtube.com/watch?v=_e2zsZGYQ_g
 * - Uses official YouTube embedded player (no audio extraction or redistribution).
 * - Does NOT autoplay sound without user interaction.
 * - Strict postMessage origin validation.
 * - Handles embed restrictions/unavailable videos cleanly with direct YouTube fallback.
 * - Lightweight audio-reactive animation (playback pulse or optional user-enabled mic analyser).
 */
import { MEDIA } from '../config.js';
import { MicLevelMeter } from '../core/audio.js';

const ALLOWED_ORIGINS = new Set([
  'https://www.youtube.com',
  'https://youtube.com',
  'https://www.youtube-nocookie.com'
]);

export function parseYouTubeId(input) {
  const s = (input || '').trim();
  const m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/);
  return m ? m[1] : (/^[\w-]{11}$/.test(s) ? s : null);
}

export class YouTubePlayer {
  constructor(panelEl, onToast) {
    this.panelEl = panelEl;
    this.toast = onToast || (() => {});
    this.iframe = panelEl.querySelector('.yt');
    this.playBtn = panelEl.querySelector('.playB');
    this.muteBtn = panelEl.querySelector('.muteB');
    this.titleEl = panelEl.querySelector('.ytTitle');
    this.subEl = panelEl.querySelector('.ytSub');
    this.artImg = panelEl.querySelector('.ytArt');
    this.errEl = panelEl.querySelector('.ytErr');
    this.extLink = panelEl.querySelector('.ytExt');
    this.vizCanvas = panelEl.querySelector('.ytViz');
    this.vizCtx = this.vizCanvas ? this.vizCanvas.getContext('2d') : null;

    this.videoId = MEDIA.youtube.videoId;
    this.state = -1; // -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
    this.currentTime = 0;
    this.muted = false;
    this.mic = new MicLevelMeter();
    this.micMode = false;
    this._phase = 0;
    this._vizGrad = null;
    this._vizTimer = 0;
    this._onMessage = this._handleMessage.bind(this);
    window.addEventListener('message', this._onMessage);
  }

  _handleMessage(e) {
    if (!ALLOWED_ORIGINS.has(e.origin)) return;
    let d;
    try {
      d = JSON.parse(e.data);
    } catch {
      return;
    }
    if (!d) return;

    if (d.event === 'onError') {
      this._showError(d.info);
      return;
    }

    const info = d.info;
    if (!info || typeof info !== 'object') return;
    if ('playerState' in info) {
      this.state = info.playerState;
      if (this.state === 1 && this.errEl) this.errEl.hidden = true;
    }
    if ('currentTime' in info) this.currentTime = Number(info.currentTime) || 0;
    if ('muted' in info) this.muted = !!info.muted;
    this.syncButtons();
  }

  _showError(code) {
    const reasons = {
      2: 'Invalid video ID parameter.',
      5: 'HTML5 player error on this device.',
      100: 'Video not found or removed.',
      101: 'Video owner restricted embedded playback.',
      150: 'Video owner restricted embedded playback.'
    };
    const msg = reasons[code] || `Playback restricted (code ${code}).`;
    if (this.errEl) {
      this.errEl.hidden = false;
      this.errEl.querySelector('.ytErrTxt').textContent = `${msg} Open directly in YouTube instead.`;
    }
    this.toast(msg);
  }

  load(videoId = MEDIA.youtube.videoId, meta = null) {
    const id = parseYouTubeId(videoId) || MEDIA.youtube.videoId;
    this.videoId = id;
    this.state = -1;
    this.currentTime = 0;
    this.muted = false;

    const isDefault = id === MEDIA.youtube.videoId;
    const title = meta?.title || (isDefault ? MEDIA.youtube.title : `YouTube · ${id}`);
    const subtitle = meta?.subtitle || (isDefault ? MEDIA.youtube.subtitle : 'Official Embedded Player');
    const thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

    if (this.titleEl) this.titleEl.textContent = title;
    if (this.subEl) this.subEl.textContent = subtitle;
    if (this.artImg) {
      this.artImg.src = thumb;
      this.artImg.alt = title;
    }
    if (this.extLink) this.extLink.href = `https://www.youtube.com/watch?v=${id}`;
    if (this.errEl) this.errEl.hidden = true;

    const origin =
      location.origin && location.origin !== 'null'
        ? `&origin=${encodeURIComponent(location.origin)}`
        : '';

    // Never autoplay audio without explicit user interaction
    this.iframe.onload = () => {
      try {
        this.iframe.contentWindow?.postMessage(
          JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
          '*'
        );
      } catch {}
    };
    this.iframe.src = `https://www.youtube.com/embed/${id}?enablejsapi=1&playsinline=1&rel=0&modestbranding=1&autoplay=0${origin}`;
    this.syncButtons();
  }

  cmd(func, args = []) {
    try {
      this.iframe.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    } catch {}
  }

  togglePlay() {
    this.cmd(this.state === 1 ? 'pauseVideo' : 'playVideo');
  }

  seekBy(sec) {
    this.cmd('seekTo', [Math.max(0, this.currentTime + sec), true]);
  }

  toggleMute() {
    this.cmd(this.muted ? 'unMute' : 'mute');
    this.muted = !this.muted;
    this.syncButtons();
  }

  async toggleMicReactive() {
    if (this.micMode) {
      this.mic.stop();
      this.micMode = false;
      this.toast('Visualizer switched to playback pulse');
      return false;
    }
    const ok = await this.mic.start();
    if (ok) {
      this.micMode = true;
      this.toast('Mic-reactive visualizer active (local mic only)');
    } else {
      this.toast('Microphone permission denied — using playback pulse');
    }
    return ok;
  }

  syncButtons() {
    if (this.playBtn) this.playBtn.textContent = this.state === 1 ? '❚❚ Pause' : '▶ Play';
    if (this.muteBtn) this.muteBtn.textContent = this.muted ? '🔇 Unmute' : '🔊 Mute';
  }

  renderVisualizer(dt, visible) {
    if (!visible || !this.vizCtx || !this.vizCanvas) return;
    // Throttle visualizer redraw to ~20 Hz to save mobile Canvas2D bandwidth
    this._vizTimer += dt;
    if (this._vizTimer < 0.05) return;
    const stepDt = this._vizTimer;
    this._vizTimer = 0;

    const ctx = this.vizCtx;
    const w = this.vizCanvas.width;
    const h = this.vizCanvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!this._vizGrad) {
      this._vizGrad = ctx.createLinearGradient(0, 0, 0, h);
      this._vizGrad.addColorStop(0, '#00e5ff');
      this._vizGrad.addColorStop(0.65, '#2979ff');
      this._vizGrad.addColorStop(1, 'rgba(124,77,255,0.35)');
    }
    ctx.fillStyle = this._vizGrad;

    const bars = 22;
    const gap = 3;
    const bw = (w - gap * (bars - 1)) / bars;
    const bins = this.micMode ? this.mic.getBins() : null;
    const playing = this.state === 1;
    this._phase += stepDt * (playing ? 5.2 : 1.2);

    for (let i = 0; i < bars; i++) {
      let amp;
      if (bins) {
        amp = (bins[i % bins.length] || 0) / 255;
      } else if (playing) {
        amp = 0.22 + 0.58 * Math.abs(Math.sin(this._phase + i * 0.42)) * Math.abs(Math.cos(this._phase * 0.55 - i * 0.21));
      } else {
        amp = 0.08 + 0.08 * Math.abs(Math.sin(this._phase + i * 0.35));
      }
      const bh = Math.max(3, amp * (h - 4));
      ctx.fillRect(i * (bw + gap), h - bh, bw, bh);
    }
  }

  destroy() {
    window.removeEventListener('message', this._onMessage);
    this.mic.stop();
  }
}
