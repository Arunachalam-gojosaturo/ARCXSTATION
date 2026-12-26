/**
 * Optimized Space World backdrop:
 * - Pre-renders soft cyan/blue/violet nebula gradients into an offscreen canvas on resize only.
 * - Replaces 4 fullscreen radial gradients + 1,400 fillRect projections per frame.
 * - Dynamically scales star count to match active performance profile.
 */
import * as THREE from 'three';

export class SpaceEnvironment {
  constructor(canvas, sceneEngine, maxStars = 680) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = sceneEngine;
    this.active = false;
    this._bgCanvas = document.createElement('canvas');
    this._bgCtx = this._bgCanvas.getContext('2d');
    this._pt = [0, 0, 0];
    this._stars = [];
    this._lastW = 0;
    this._lastH = 0;
    this.setStarCount(maxStars);
  }

  setStarCount(count) {
    const n = Math.max(200, Math.min(1200, count || 680));
    if (this._stars.length === n) return;
    this._stars = Array.from({ length: n }, () => ({
      v: new THREE.Vector3().randomDirection().multiplyScalar(8000),
      s: Math.random() * 1.6 + 0.4,
      a: Math.random() * 0.65 + 0.3,
      tint: Math.random() > 0.85 ? '#8befff' : Math.random() > 0.9 ? '#b89eff' : '#ffffff'
    }));
  }

  _buildBackdrop(w, h) {
    this._bgCanvas.width = Math.max(1, Math.round(w * 0.5));
    this._bgCanvas.height = Math.max(1, Math.round(h * 0.5));
    const bw = this._bgCanvas.width;
    const bh = this._bgCanvas.height;
    const g = this._bgCtx;

    g.fillStyle = '#03060d';
    g.fillRect(0, 0, bw, bh);

    const glows = [
      [0.2, 0.25, 0.72, 'rgba(0,229,255,0.18)'],
      [0.82, 0.22, 0.66, 'rgba(41,121,255,0.17)'],
      [0.5, 0.82, 0.75, 'rgba(124,77,255,0.16)'],
      [0.5, 0.5, 0.45, 'rgba(0,180,255,0.08)']
    ];
    for (const [cx, cy, r, col] of glows) {
      const grad = g.createRadialGradient(bw * cx, bh * cy, 0, bw * cx, bh * cy, Math.max(bw, bh) * r);
      grad.addColorStop(0, col);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, bw, bh);
    }
    this._lastW = w;
    this._lastH = h;
  }

  draw() {
    if (!this.active) return;
    const W = this.engine.W;
    const H = this.engine.H;
    if (W !== this._lastW || H !== this._lastH) this._buildBackdrop(W, H);

    const ctx = this.ctx;
    ctx.drawImage(this._bgCanvas, 0, 0, W, H);

    // Subtle ARCXSTATION horizon grid ring
    for (let i = 0; i < this._stars.length; i++) {
      const s = this._stars[i];
      const p = this.engine.scrOf(s.v, this._pt);
      if (p[2] > 1 || p[0] < -4 || p[0] > W + 4 || p[1] < -4 || p[1] > H + 4) continue;
      ctx.globalAlpha = s.a;
      ctx.fillStyle = s.tint;
      ctx.fillRect(p[0], p[1], s.s, s.s);
    }
    ctx.globalAlpha = 1;
  }
}
