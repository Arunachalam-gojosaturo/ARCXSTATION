/**
 * ARCXSTATION Spotify Playlist Integration.
 * Uses the user's exact personal playlist:
 * https://open.spotify.com/playlist/6ubwzk54oWADPq1er4kg4W?si=-kRXtFEkScGewAuE2jp0Cw
 * Official Spotify Embed IFrame API + graceful loading/error/offline fallback.
 */
import { MEDIA } from '../config.js';

export class SpotifyPlayer {
  constructor(panelEl, onToast) {
    this.panelEl = panelEl;
    this.toast = onToast || (() => {});
    this.hostEl = panelEl.querySelector('.spHost');
    this.playBtn = panelEl.querySelector('.spPlay');
    this.statusEl = panelEl.querySelector('.spStatus');
    this.loadingEl = panelEl.querySelector('.spLoading');
    this.errEl = panelEl.querySelector('.spError');

    this.controller = null;
    this.paused = true;
    this.position = 0;
    this._loading = false;
    this._ready = false;
  }

  init() {
    if (this._ready || this._loading) return;
    if (!navigator.onLine) {
      this._showError('Offline — Spotify requires an internet connection.');
      return;
    }

    this._loading = true;
    this._setStatus('Loading Spotify player…');
    if (this.loadingEl) this.loadingEl.hidden = false;
    if (this.errEl) this.errEl.hidden = true;

    const apiTimeout = setTimeout(() => {
      if (!this._ready) {
        // Fallback to direct official Spotify iframe embed if script API is slow/blocked
        this._mountDirectEmbed();
      }
    }, 6500);

    window.onSpotifyIframeApiReady = api => {
      clearTimeout(apiTimeout);
      try {
        api.createController(
          this.hostEl,
          { uri: MEDIA.spotify.uri, width: '100%', height: '352' },
          ctl => {
            this.controller = ctl;
            this._ready = true;
            this._loading = false;
            if (this.loadingEl) this.loadingEl.hidden = true;
            this._setStatus('Ready · Official Spotify Embed');

            ctl.addListener('playback_update', e => {
              this.paused = !!e.data.isPaused;
              this.position = (e.data.position || 0) / 1000;
              if (this.playBtn) this.playBtn.textContent = this.paused ? '▶ Play' : '❚❚ Pause';
            });
          }
        );
      } catch {
        this._mountDirectEmbed();
      }
    };

    if (!document.querySelector('script[src*="spotify.com/embed/iframe-api"]')) {
      const sc = document.createElement('script');
      sc.src = 'https://open.spotify.com/embed/iframe-api/v1';
      sc.async = true;
      sc.onerror = () => {
        clearTimeout(apiTimeout);
        this._mountDirectEmbed();
      };
      document.head.appendChild(sc);
    }
  }

  _mountDirectEmbed() {
    this._loading = false;
    if (this.loadingEl) this.loadingEl.hidden = true;
    if (!navigator.onLine) {
      this._showError('Offline — Spotify cannot be loaded right now.');
      return;
    }
    this.hostEl.innerHTML = `
      <iframe
        title="ARCXSTATION Spotify Playlist"
        src="${MEDIA.spotify.embedUrl}"
        width="100%"
        height="352"
        frameborder="0"
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        loading="lazy"
        style="border-radius:14px;border:0;display:block"></iframe>`;
    this._ready = true;
    this._setStatus('Embedded mode (tap Spotify play button)');
  }

  _showError(msg) {
    this._loading = false;
    if (this.loadingEl) this.loadingEl.hidden = true;
    if (this.errEl) {
      this.errEl.hidden = false;
      this.errEl.querySelector('.spErrTxt').textContent = msg;
    }
    this._setStatus('Unavailable');
  }

  _setStatus(text) {
    if (this.statusEl) this.statusEl.textContent = text;
  }

  retry() {
    this._ready = false;
    this._loading = false;
    this.controller = null;
    this.hostEl.innerHTML = '';
    this.init();
  }

  togglePlay() {
    if (this.controller) {
      this.controller.togglePlay();
    } else {
      this.toast('Tap the play button inside the Spotify player (use 👆 Touch if tilted)');
    }
  }

  seekBy(sec) {
    if (this.controller) {
      this.controller.seek(Math.max(0, this.position + sec));
    } else {
      this.toast('Seek requires Spotify IFrame controller');
    }
  }

  pauseIfPlaying() {
    if (this.controller && !this.paused) {
      try { this.controller.pause(); } catch {}
    }
  }
}
