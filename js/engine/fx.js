/**
 * Optimized Air Drawing & Pop Balloon mini-game.
 * - Zero-allocation stroke projection loop.
 * - Two-pass glow (down from 3 passes).
 * - Skips canvas clearRect when nothing is drawn or animating.
 * - Properly disposes balloon Three.js geometries and materials on pop/clear.
 */
import * as THREE from 'three';
import { UP, disposeObjectTree } from './scene.js';

export class FxEngine {
  constructor(canvas, engine) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = engine;
    this.strokes = [];
    this.activeStroke = null;
    this.penColor = '#00e5ff';
    this.penLine = false;

    this.balloons = [];
    this.parts = [];
    this.game = null;

    this._wasClean = true;
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._pt = [0, 0, 0];
    this._nrm = new THREE.Vector3();
  }

  strokeWorld(stroke, v, out = this._v1) {
    if (stroke.panel) {
      return out.copy(v).applyMatrix4(stroke.panel.matrixWorld);
    }
    return out.copy(v);
  }

  onPanelLocal(panel, x, y) {
    const d = this.engine.rayDir(x, y, this._v2);
    this._nrm.set(0, 0, 1).applyQuaternion(panel.quaternion);
    const den = this._nrm.dot(d);
    if (Math.abs(den) < 1e-4) return null;
    const t = this._nrm.dot(panel.position) / den;
    if (t <= 0) return null;
    const hit = d.multiplyScalar(t);
    const loc = panel.worldToLocal(hit.clone());
    loc.z = 3;
    return loc;
  }

  penPoint(x, y, handSize) {
    const dist = THREE.MathUtils.clamp(110000 / Math.max(handSize, 40), 450, 1700);
    return this.engine.rayDir(x, y, new THREE.Vector3()).multiplyScalar(dist);
  }

  beginStroke(panel, x, y, handSize) {
    const loc = panel ? this.onPanelLocal(panel, x, y) : null;
    const s = loc
      ? { c: this.penColor, panel, pts: [loc], line: this.penLine }
      : { c: this.penColor, pts: [this.penPoint(x, y, handSize)], line: this.penLine };
    this.strokes.push(s);
    this.activeStroke = s;
    return s;
  }

  extendStroke(x, y, handSize) {
    const s = this.activeStroke;
    if (!s) return;
    const np = s.panel ? this.onPanelLocal(s.panel, x, y) : this.penPoint(x, y, handSize);
    if (!np) return;
    if (s.line) {
      s.pts[1] = np;
    } else {
      const last = this.strokeWorld(s, s.pts[s.pts.length - 1], this._v1);
      const p = this.engine.scrOf(last, this._pt);
      if (Math.hypot(p[0] - x, p[1] - y) > 4) s.pts.push(np);
    }
  }

  endStroke() {
    this.activeStroke = null;
  }

  undo() {
    this.strokes.pop();
  }

  clearStrokes() {
    this.strokes.length = 0;
    this.activeStroke = null;
  }

  startGame(onToast) {
    this.clearBalloons();
    this.game = { t: 60, score: 0, spawn: 0, f: this.engine.flatFwd(new THREE.Vector3()) };
    if (onToast) onToast('Pop the glowing orbs with your fingertip or touch!');
  }

  _spawnBalloon() {
    const g = new THREE.Group();
    const col = new THREE.Color().setHSL(0.5 + Math.random() * 0.35, 0.9, 0.58);
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.25, metalness: 0.35 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(58, 16, 12), mat);
    body.scale.y = 1.12;
    g.add(body);
    const knot = new THREE.Mesh(new THREE.ConeGeometry(9, 13, 8), mat);
    knot.position.y = -68;
    knot.rotation.x = Math.PI;
    g.add(knot);
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -74, 0),
      new THREE.Vector3(8, -142, 0),
      new THREE.Vector3(-4, -205, 0)
    ]);
    g.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x9ef6ff })));

    const dir = this.game.f.clone().applyAxisAngle(UP, (Math.random() - 0.5) * 2.1);
    dir.y += Math.random() * 0.3 - 0.3;
    dir.normalize();
    g.position.copy(dir).multiplyScalar(900 + Math.random() * 480);
    g.userData = { vy: 45 + Math.random() * 52, life: 0, col: '#' + col.getHexString(), ph: Math.random() * 6 };
    this.engine.glScene.add(g);
    this.balloons.push(g);
    this.engine.glDirty = true;
  }

  clearBalloons() {
    for (const b of this.balloons) {
      this.engine.glScene.remove(b);
      disposeObjectTree(b);
    }
    this.balloons.length = 0;
    this.engine.glDirty = true;
  }

  updateGame(dt, tips, scoreEl, onFinish) {
    if (!this.game) return false;
    this.game.t -= dt;
    this.game.spawn -= dt;
    if (this.game.spawn <= 0 && this.balloons.length < 14) {
      this._spawnBalloon();
      this.game.spawn = Math.max(0.45, 0.95 - (60 - this.game.t) * 0.008);
    }
    const fl = this.engine.focal();
    for (let i = this.balloons.length - 1; i >= 0; i--) {
      const b = this.balloons[i];
      const u = b.userData;
      u.life += dt;
      b.position.y += u.vy * dt;
      b.position.x += Math.sin(u.life * 2 + u.ph) * 14 * dt;
      if (u.life > 10) {
        this.engine.glScene.remove(b);
        disposeObjectTree(b);
        this.balloons.splice(i, 1);
        continue;
      }
      const p = this.engine.scrOf(b.position, this._pt);
      if (p[2] > 1) continue;
      const depth = this.engine.depthOf(b.position);
      const r = (70 * fl) / Math.max(100, depth);
      if (tips.some(tp => Math.hypot(tp[0] - p[0], tp[1] - p[1]) < r * 1.18)) {
        this.game.score++;
        this.engine.glScene.remove(b);
        disposeObjectTree(b);
        this.balloons.splice(i, 1);
        for (let k = 0; k < 14; k++) {
          const a = Math.random() * Math.PI * 2;
          const spd = 120 + Math.random() * 260;
          this.parts.push({ x: p[0], y: p[1], vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, l: 0.55, c: u.col });
        }
      }
    }
    if (scoreEl) scoreEl.textContent = `${this.game.score} popped · ${Math.max(0, Math.ceil(this.game.t))}s`;
    if (this.game.t <= 0) {
      const finalScore = this.game.score;
      this.endGame();
      if (onFinish) onFinish(finalScore);
    }
    return true;
  }

  endGame() {
    if (!this.game) return 0;
    const sc = this.game.score;
    this.clearBalloons();
    this.game = null;
    return sc;
  }

  draw(dt) {
    const hasContent = this.strokes.length > 0 || this.parts.length > 0;
    if (!hasContent) {
      if (!this._wasClean) {
        this.ctx.clearRect(0, 0, this.engine.W, this.engine.H);
        this._wasClean = true;
      }
      return;
    }

    this._wasClean = false;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.engine.W, this.engine.H);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < this.strokes.length; i++) {
      const s = this.strokes[i];
      if (s.pts.length < 2) continue;
      if (s.panel && s.panel.element.hidden) continue;

      const firstW = this.strokeWorld(s, s.pts[0], this._v1);
      const baseLen = Math.max(200, firstW.length());
      const lw = THREE.MathUtils.clamp(((s.panel ? 6 : 9) * 1000) / baseLen, 2, 18);

      ctx.beginPath();
      let pen = false;
      for (let j = 0; j < s.pts.length; j++) {
        const wv = this.strokeWorld(s, s.pts[j], this._v1);
        const p = this.engine.scrOf(wv, this._pt);
        if (p[2] > 1) {
          pen = false;
          continue;
        }
        if (pen) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
        pen = true;
      }

      // 2-pass neon stroke (outer halo + crisp core) instead of 3 expensive passes
      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = s.c;
      ctx.lineWidth = lw * 2.4;
      ctx.stroke();

      ctx.globalAlpha = 0.96;
      ctx.strokeStyle = '#eaffff';
      ctx.lineWidth = lw * 0.65;
      ctx.stroke();
    }

    if (this.parts.length > 0) {
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const p = this.parts[i];
        p.l -= dt;
        if (p.l <= 0) {
          this.parts.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 500 * dt;
        ctx.globalAlpha = p.l / 0.55;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}
