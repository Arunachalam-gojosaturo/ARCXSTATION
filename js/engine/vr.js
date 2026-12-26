/**
 * Dedicated Mobile VR Mode module.
 * - Never forced on standard mobile screens.
 * - Supports Side-by-Side (SBS) stereo cinema framing, adjustable IPD (50–75mm),
 *   focal distance offset, scale, and 180°/360° video viewer using Three.js geometry.
 */
import * as THREE from 'three';
import { MEDIA } from '../config.js';
import { disposeObjectTree } from './scene.js';

export class VRModeController {
  constructor(settings, saveSettings, onToast) {
    this.settings = settings;
    this.saveSettings = saveSettings;
    this.toast = onToast || (() => {});
    this.active = false;
    this.overlay = null;
    this.stereoCanvas = null;
    this.renderer = null;
    this.scene = null;
    this.camL = null;
    this.camR = null;
    this.sphereMesh = null;
    this.videoEl = null;
    this.videoTex = null;
    this.modeType = settings.vrModeType || 'cinema';
    this._rafId = null;
    this._yaw = 0;
    this._pitch = 0;
    this._dragging = false;
    this._px = 0;
    this._py = 0;
    this._boundOri = this._onOri.bind(this);
    this._ori = null;
    this._euler = new THREE.Euler();
    this._q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
  }

  _buildOverlay() {
    if (this.overlay) return;
    const el = document.createElement('div');
    el.id = 'vrOverlay';
    el.hidden = true;
    el.innerHTML = `
      <div class="vr-stage">
        <div class="vr-cinema" id="vrCinemaWrap">
          <div class="vr-eye vr-eye-l" id="vrEyeL">
            <div class="vr-screen">
              <div class="vr-screen-label">ARCXSTATION CINEMA · LEFT EYE</div>
              <iframe id="vrFrameL" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture"></iframe>
            </div>
            <div class="vr-reticle"></div>
          </div>
          <div class="vr-divider"></div>
          <div class="vr-eye vr-eye-r" id="vrEyeR">
            <div class="vr-screen">
              <div class="vr-screen-label">ARCXSTATION CINEMA · RIGHT EYE</div>
              <iframe id="vrFrameR" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture"></iframe>
            </div>
            <div class="vr-reticle"></div>
          </div>
        </div>
        <canvas id="vrGl" hidden></canvas>
      </div>
      <div class="vr-hud">
        <div class="vr-hud-row">
          <button data-vr="cinema" class="vr-tab">Cinema</button>
          <button data-vr="180" class="vr-tab">180° VR</button>
          <button data-vr="360" class="vr-tab">360° VR</button>
          <button data-vr="file">Load Video</button>
          <button data-vr="exit" class="danger">Exit VR</button>
        </div>
        <div class="vr-hud-row sliders">
          <label>IPD <span id="vrIpdVal">${this.settings.vrIpd}</span>mm
            <input type="range" id="vrIpdRange" min="50" max="75" step="1" value="${this.settings.vrIpd}">
          </label>
          <label>Focal <span id="vrFocVal">${this.settings.vrFocal}</span>
            <input type="range" id="vrFocRange" min="-40" max="40" step="2" value="${this.settings.vrFocal}">
          </label>
          <label>Scale <span id="vrScVal">${Math.round(this.settings.vrScale * 100)}</span>%
            <input type="range" id="vrScRange" min="55" max="115" step="5" value="${Math.round(this.settings.vrScale * 100)}">
          </label>
        </div>
        <p class="vr-note" id="vrNote">Rotate phone to landscape for cardboard/headset SBS viewing. Gaze reticle centered for comfortable viewing.</p>
      </div>
      <input type="file" id="vrFileInput" accept="video/*" hidden>
    `;
    document.body.appendChild(el);
    this.overlay = el;
    this.stereoCanvas = el.querySelector('#vrGl');

    el.addEventListener('click', e => {
      const btn = e.target.closest('[data-vr]');
      if (!btn) return;
      const act = btn.dataset.vr;
      if (act === 'exit') this.exit();
      else if (act === 'file') el.querySelector('#vrFileInput').click();
      else if (act === 'cinema' || act === '180' || act === '360') this.setMode(act);
    });

    el.querySelector('#vrFileInput').addEventListener('change', e => {
      const f = e.target.files?.[0];
      if (!f) return;
      const url = URL.createObjectURL(f);
      this.loadSphereVideo(url, f.name);
    });

    const ipdR = el.querySelector('#vrIpdRange');
    const focR = el.querySelector('#vrFocRange');
    const scR = el.querySelector('#vrScRange');

    ipdR.addEventListener('input', () => {
      this.settings.vrIpd = Number(ipdR.value);
      el.querySelector('#vrIpdVal').textContent = ipdR.value;
      this.applyStereoCSS();
      this.saveSettings();
    });
    focR.addEventListener('input', () => {
      this.settings.vrFocal = Number(focR.value);
      el.querySelector('#vrFocVal').textContent = focR.value;
      this.applyStereoCSS();
      this.saveSettings();
    });
    scR.addEventListener('input', () => {
      this.settings.vrScale = Number(scR.value) / 100;
      el.querySelector('#vrScVal').textContent = scR.value;
      this.applyStereoCSS();
      this.saveSettings();
    });

    // Touch drag to pan 180/360 VR sphere when gyroscope isn't present
    this.stereoCanvas.addEventListener('pointerdown', e => {
      this._dragging = true;
      this._px = e.clientX;
      this._py = e.clientY;
    });
    window.addEventListener('pointermove', e => {
      if (!this._dragging || !this.active) return;
      this._yaw -= (e.clientX - this._px) * 0.004;
      this._pitch = THREE.MathUtils.clamp(this._pitch - (e.clientY - this._py) * 0.004, -1.2, 1.2);
      this._px = e.clientX;
      this._py = e.clientY;
    });
    window.addEventListener('pointerup', () => {
      this._dragging = false;
    });
  }

  _onOri(e) {
    if (e.alpha != null) this._ori = e;
  }

  enter(modeType) {
    this._buildOverlay();
    this.active = true;
    this.overlay.hidden = false;
    window.addEventListener('deviceorientation', this._boundOri, { passive: true });
    this.setMode(modeType || this.settings.vrModeType || 'cinema');
    this.applyStereoCSS();
    try {
      if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      if (screen.orientation?.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } catch {}
    this.toast('VR Mode active — adjust IPD/Focal below');
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this._rafId = null;
    window.removeEventListener('deviceorientation', this._boundOri);
    if (this.overlay) {
      this.overlay.hidden = true;
      this.overlay.querySelector('#vrFrameL').src = 'about:blank';
      this.overlay.querySelector('#vrFrameR').src = 'about:blank';
    }
    if (this.videoEl) {
      this.videoEl.pause();
    }
    try {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } catch {}
  }

  applyStereoCSS() {
    if (!this.overlay) return;
    const ipdShift = (this.settings.vrIpd - 64) * 0.6; // px delta
    const focal = this.settings.vrFocal;
    const sc = this.settings.vrScale;
    const l = this.overlay.querySelector('#vrEyeL .vr-screen');
    const r = this.overlay.querySelector('#vrEyeR .vr-screen');
    l.style.transform = `translateX(${-(focal + ipdShift)}px) scale(${sc})`;
    r.style.transform = `translateX(${focal + ipdShift}px) scale(${sc})`;
  }

  setMode(type) {
    this.modeType = type;
    this.settings.vrModeType = type;
    this.saveSettings();

    this.overlay.querySelectorAll('.vr-tab').forEach(b => b.classList.toggle('sel', b.dataset.vr === type));
    const cinema = this.overlay.querySelector('#vrCinemaWrap');
    const glCanvas = this.stereoCanvas;
    const note = this.overlay.querySelector('#vrNote');

    if (type === 'cinema') {
      if (this._rafId) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
      cinema.hidden = false;
      glCanvas.hidden = true;
      const src = `https://www.youtube.com/embed/${MEDIA.youtube.videoId}?playsinline=1&rel=0&modestbranding=1`;
      this.overlay.querySelector('#vrFrameL').src = src;
      this.overlay.querySelector('#vrFrameR').src = `https://www.youtube.com/embed/${MEDIA.youtube.videoId}?playsinline=1&rel=0&mute=1&modestbranding=1`;
      note.textContent = 'SBS Cinema Mode: right eye muted to prevent echo. Tap play on both or switch to 180°/360° with a local VR video.';
    } else {
      cinema.hidden = true;
      glCanvas.hidden = false;
      this._ensureStereoGL(type);
      note.textContent = `${type}° VR Video Mode: tap "Load Video" to play a local ${type}° MP4/WebM file, or drag/rotate phone to look around.`;
    }
  }

  _ensureStereoGL(type) {
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.stereoCanvas, antialias: false });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x03070f);
      this.camL = new THREE.PerspectiveCamera(75, 1, 0.1, 1000);
      this.camR = new THREE.PerspectiveCamera(75, 1, 0.1, 1000);
    }

    if (this.sphereMesh) {
      this.scene.remove(this.sphereMesh);
      disposeObjectTree(this.sphereMesh);
      this.sphereMesh = null;
    }

    const phiLength = type === '180' ? Math.PI : Math.PI * 2;
    const geo = new THREE.SphereGeometry(50, 32, 20, type === '180' ? Math.PI * 0.5 : 0, phiLength);
    geo.scale(-1, 1, 1);

    let mat;
    if (this.videoTex) {
      mat = new THREE.MeshBasicMaterial({ map: this.videoTex });
    } else {
      // Procedural star/grid calibration sphere until user loads a 180/360 video
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 512;
      const g = c.getContext('2d');
      g.fillStyle = '#050b16';
      g.fillRect(0, 0, c.width, c.height);
      g.strokeStyle = 'rgba(0,229,255,0.28)';
      g.lineWidth = 2;
      for (let x = 0; x <= 1024; x += 64) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.stroke();
      }
      for (let y = 0; y <= 512; y += 64) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke();
      }
      g.fillStyle = '#00e5ff';
      g.font = 'bold 34px monospace';
      g.textAlign = 'center';
      g.fillText(`ARCXSTATION ${type}° VR STAGE`, 512, 240);
      g.fillStyle = '#9db7d6';
      g.font = '20px sans-serif';
      g.fillText('Tap "Load Video" to play a local equirectangular video', 512, 286);
      const tex = new THREE.CanvasTexture(c);
      mat = new THREE.MeshBasicMaterial({ map: tex });
    }

    this.sphereMesh = new THREE.Mesh(geo, mat);
    this.scene.add(this.sphereMesh);
    if (!this._rafId) this._renderStereoLoop();
  }

  loadSphereVideo(url, label = 'Video') {
    if (!this.videoEl) {
      this.videoEl = document.createElement('video');
      this.videoEl.playsInline = true;
      this.videoEl.loop = true;
      this.videoEl.crossOrigin = 'anonymous';
    }
    this.videoEl.src = url;
    this.videoEl.play().catch(() => {});
    if (this.videoTex) this.videoTex.dispose();
    this.videoTex = new THREE.VideoTexture(this.videoEl);
    this._ensureStereoGL(this.modeType === '180' ? '180' : '360');
    this.toast(`Playing ${label} in ${this.modeType}° VR`);
  }

  _renderStereoLoop() {
    if (!this.active || this.modeType === 'cinema' || !this.renderer) {
      this._rafId = null;
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    const half = Math.floor(w / 2);

    const ipdMeters = (this.settings.vrIpd / 1000) * 0.5;
    if (this._ori && !this._dragging) {
      const deg = Math.PI / 180;
      this._euler.set(this._ori.beta * deg, this._ori.alpha * deg, -this._ori.gamma * deg, 'YXZ');
      this.camL.quaternion.setFromEuler(this._euler).multiply(this._q1);
    } else {
      this.camL.rotation.order = 'YXZ';
      this.camL.rotation.set(this._pitch, this._yaw, 0);
    }
    this.camR.quaternion.copy(this.camL.quaternion);
    this.camL.position.set(-ipdMeters, 0, 0).applyQuaternion(this.camL.quaternion);
    this.camR.position.set(ipdMeters, 0, 0).applyQuaternion(this.camR.quaternion);

    this.camL.aspect = half / Math.max(1, h);
    this.camR.aspect = half / Math.max(1, h);
    this.camL.updateProjectionMatrix();
    this.camR.updateProjectionMatrix();

    this.renderer.setScissorTest(true);
    this.renderer.setViewport(0, 0, half, h);
    this.renderer.setScissor(0, 0, half, h);
    this.renderer.render(this.scene, this.camL);

    this.renderer.setViewport(half, 0, w - half, h);
    this.renderer.setScissor(half, 0, w - half, h);
    this.renderer.render(this.scene, this.camR);
    this.renderer.setScissorTest(false);

    this._rafId = requestAnimationFrame(() => this._renderStereoLoop());
  }
}
