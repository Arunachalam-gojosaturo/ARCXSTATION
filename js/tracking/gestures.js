/**
 * ARCXSTATION Advanced Gesture Engine.
 * Supports:
 * - Pointing cursor + dwell click
 * - Pinch (select / click / hold-drag) with hysteresis
 * - Open palm (configurable: launcher ring OR pause tracking toggle)
 * - Fist (close ring/menu or minimize focused panel)
 * - Horizontal Swipe (workspace navigation, guarded against pinch/drag/draw)
 * - Two-hand pinch (scale selected panel or 3D object)
 * - Visual confidence & ARCXSTATION holographic skeleton rendering
 */

const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
];
const PALM = [0, 1, 5, 9, 13, 17];
const dist2d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export class GestureEngine {
  constructor({ canvas, videoEl, engine, settings, callbacks }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.video = videoEl;
    this.engine = engine;
    this.settings = settings;
    this.cb = callbacks;

    this.cursor = { x: 0, y: 0, on: false };
    this.pinching = false;
    this.hoverEl = null;
    this.dwellEl = null;
    this.dwellT = 0;
    this.dwellDone = null;
    this.palmT = 0;
    this.palmPos = null;
    this.palmCooldown = 0;
    this.fistT = 0;
    this.swipeCooldown = 0;
    this.sides = '';
    this.confidence = 0;
    this.activeGesture = 'Idle';
    this._wasClean = true;

    // Reusable swipe history ring buffer (wrist x/time)
    this._wristHist = [];
    this._lastPickMs = 0;
    this._lastAimPanel = null;
    // Pre-allocated screen landmark buffers for up to 2 hands × 21 points
    this._ptBuf = [
      Array.from({ length: 21 }, () => [0, 0]),
      Array.from({ length: 21 }, () => [0, 0])
    ];
    this._tipsOut = [];
    this._handsArr = [];
  }

  _toScr(p, out) {
    const W = this.engine.W;
    const H = this.engine.H;
    const vw = this.video.videoWidth || 16;
    const vh = this.video.videoHeight || 9;
    const s = Math.max(W / vw, H / vh);
    out[0] = p.x * vw * s + (W - vw * s) * 0.5;
    out[1] = p.y * vh * s + (H - vh * s) * 0.5;
    return out;
  }

  _setHover(el) {
    if (el === this.hoverEl) return;
    if (this.hoverEl) this.hoverEl.classList.remove('hover');
    this.hoverEl = el;
    if (el) el.classList.add('hover');
  }

  _dwellNeed() {
    const base = Number(this.settings.dwellTime) || 0.5;
    if (this.hoverEl?.classList.contains('key')) return Math.max(0.28, base * 0.72);
    if (this.hoverEl?.classList.contains('app')) return Math.max(0.32, base * 0.8);
    return base;
  }

  _drawHand(P, size, score, side) {
    const ctx = this.ctx;
    ctx.beginPath();
    for (let k = 0; k < PALM.length; k++) {
      const pt = P[PALM[k]];
      if (k === 0) ctx.moveTo(pt[0], pt[1]);
      else ctx.lineTo(pt[0], pt[1]);
    }
    ctx.closePath();
    ctx.fillStyle = side === 'R' ? 'rgba(0,229,255,0.10)' : 'rgba(124,77,255,0.11)';
    ctx.fill();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = side === 'R' ? 'rgba(0,229,255,0.28)' : 'rgba(124,77,255,0.28)';
    ctx.lineWidth = Math.max(4, size * 0.14);
    ctx.beginPath();
    for (let i = 0; i < BONES.length; i++) {
      const [a, b] = BONES[i];
      ctx.moveTo(P[a][0], P[a][1]);
      ctx.lineTo(P[b][0], P[b][1]);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(216,246,255,0.88)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = side === 'R' ? '#00e5ff' : '#b388ff';
    for (let i = 0; i < 21; i++) {
      ctx.beginPath();
      ctx.arc(P[i][0], P[i][1], i === 4 || i === 8 ? 4 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    if (side && side !== '?') {
      const x = P[0][0];
      const y = P[0][1] + 24;
      ctx.fillStyle = side === 'R' ? '#00e5ff' : '#7c4dff';
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#021018';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(side, x, y + 0.5);

      // Tiny confidence badge beneath side indicator
      if (score > 0) {
        ctx.fillStyle = 'rgba(220,245,255,0.85)';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillText(`${Math.round(score * 100)}%`, x, y + 20);
      }
    }
  }

  process(result, dt, now, state) {
    const { mode, ringOn, menuOpen, isDragging, drawColor } = state;
    if (this.palmCooldown > 0) this.palmCooldown -= dt;
    if (this.swipeCooldown > 0) this.swipeCooldown -= dt;

    const lms = result?.landmarks || [];
    const hd = result?.handednesses || result?.handedness || [];

    this._handsArr.length = 0;
    this._tipsOut.length = 0;

    for (let i = 0; i < Math.min(lms.length, 2); i++) {
      const buf = this._ptBuf[i];
      const raw = lms[i];
      for (let j = 0; j < 21; j++) this._toScr(raw[j], buf[j]);
      const cat = hd[i]?.[0]?.categoryName;
      const score = hd[i]?.[0]?.score || 0;
      const side = cat ? ((cat === 'Left') !== this.settings.swapLR ? 'L' : 'R') : '?';
      this._handsArr.push({ P: buf, side, score });
    }

    if (!this._handsArr.length) {
      if (!this._wasClean) {
        this.ctx.clearRect(0, 0, this.engine.W, this.engine.H);
        this._wasClean = true;
      }
      if (this.pinching) {
        this.pinching = false;
        this.cb.onPinchEnd();
      }
      this.cursor.on = false;
      this.palmT = 0;
      this.palmPos = null;
      this.fistT = 0;
      this.dwellT = 0;
      this._wristHist.length = 0;
      this.sides = '';
      this.confidence = 0;
      this.activeGesture = 'Idle';
      this._setHover(null);
      this.cb.onNoHands(dt);
      return this._tipsOut;
    }

    this._wasClean = false;
    this.ctx.clearRect(0, 0, this.engine.W, this.engine.H);

    // Prioritize configured pointer hand
    this._handsArr.sort((a, b) => (b.side === this.settings.pointerHand) - (a.side === this.settings.pointerHand));
    this.sides = this._handsArr.map(h => h.side).sort().join('+');
    this.confidence = this._handsArr[0].score;

    if (this.settings.showSkel) {
      for (const h of this._handsArr) {
        this._drawHand(h.P, dist2d(h.P[0], h.P[9]), h.score, h.side);
      }
    }

    const primary = this._handsArr[0];
    const P = primary.P;
    const size = dist2d(P[0], P[9]) || 1;
    const pd = dist2d(P[4], P[8]) / size;
    const ext = (t, p) => dist2d(P[0], P[t]) > dist2d(P[0], P[p]) * 1.12;
    const pointing = ext(8, 6) && !ext(12, 10) && !ext(16, 14) && pd > 0.40;

    // Cursor position: fingertip while pointing, thumb-index midpoint otherwise
    const tx = pointing ? P[8][0] : (P[4][0] + P[8][0]) * 0.5;
    const ty = pointing ? P[8][1] : (P[4][1] + P[8][1]) * 0.5;
    if (!this.cursor.on) {
      this.cursor.x = tx;
      this.cursor.y = ty;
      this.cursor.on = true;
    }
    const smooth = this.pinching ? 0.38 : Math.min(0.85, Math.max(0.2, Number(this.settings.cursorSmooth) || 0.52));
    this.cursor.x += (tx - this.cursor.x) * smooth;
    this.cursor.y += (ty - this.cursor.y) * smooth;

    // Pinch with configurable hysteresis (prevents jitter/conflict)
    const pinchEnter = Number(this.settings.pinchEnter) || 0.34;
    const pinchExit = Math.max(pinchEnter + 0.1, Number(this.settings.pinchExit) || 0.50);

    if (!this.pinching && pd < pinchEnter) {
      this.pinching = true;
      this.activeGesture = 'Pinch';
      this.cb.onPinchStart(this.cursor.x, this.cursor.y, size, this.hoverEl);
    } else if (this.pinching && pd > pinchExit) {
      this.pinching = false;
      this.cb.onPinchEnd();
    }

    // Two-hand pinch scaling
    const h2 = this._handsArr[1];
    const h2Pinch = h2 && dist2d(h2.P[4], h2.P[8]) / (dist2d(h2.P[0], h2.P[9]) || 1) < pinchEnter + 0.06;
    if (this.pinching && h2Pinch && isDragging) {
      this.activeGesture = 'Scale (2-Hand)';
      const mid2x = (h2.P[4][0] + h2.P[8][0]) * 0.5;
      const mid2y = (h2.P[4][1] + h2.P[8][1]) * 0.5;
      this.cb.onTwoHandScale(Math.max(30, Math.hypot(this.cursor.x - mid2x, this.cursor.y - mid2y)));
    } else if (this.pinching) {
      this.cb.onPinchMove(this.cursor.x, this.cursor.y, size, h2Pinch);
    }

    // Hover & panel hit-test throttled to ~22 Hz (prevents synchronous layout flush every frame)
    const doPick = now - this._lastPickMs >= 45;
    if (!this.pinching && doPick) {
      this._lastPickMs = now;
      this._setHover(this.cb.pickElement(this.cursor.x, this.cursor.y));
      this._lastAimPanel = mode === 'ui' && !this.hoverEl ? this.cb.panelAt(this.cursor.x, this.cursor.y) : null;
      this.cb.onAimPanel(this._lastAimPanel);
    }
    const overPanel = !this.pinching ? this._lastAimPanel : null;

    // Point-and-hold dwell click
    if (pointing && !this.pinching && this.hoverEl && this.hoverEl !== this.dwellDone) {
      this.activeGesture = 'Point / Dwell';
      if (this.hoverEl === this.dwellEl) this.dwellT += dt;
      else {
        this.dwellEl = this.hoverEl;
        this.dwellT = 0;
      }
      if (this.dwellT >= this._dwellNeed()) {
        this.cb.onDwellClick(this.hoverEl);
        this.dwellDone = this.hoverEl;
        this.dwellT = 0;
      }
    } else {
      this.dwellT = 0;
      if (this.hoverEl !== this.dwellDone) this.dwellDone = null;
      if (!this.hoverEl) this.dwellDone = null;
    }

    // Fist gesture -> close ring/menu or minimize focused panel
    const isFist = Q =>
      [[8, 6], [12, 10], [16, 14], [20, 18]].every(([t, p]) => dist2d(Q[0], Q[t]) < dist2d(Q[0], Q[p]) * 1.0);
    const anyFist = !this.pinching && this._handsArr.some(h => isFist(h.P));
    if (anyFist) {
      this.activeGesture = 'Fist';
      this.fistT += dt;
      if (this.fistT > 0.32) {
        this.cb.onFist(ringOn || menuOpen);
        this.fistT = -1.2;
      }
    } else {
      this.fistT = Math.max(0, this.fistT - dt * 2);
    }

    // Open palm held steady -> configurable launcher ring OR pause tracking
    const isOpen = Q => {
      const sz = dist2d(Q[0], Q[9]) || 1;
      const e2 = (t, p) => dist2d(Q[0], Q[t]) > dist2d(Q[0], Q[p]) * 1.12;
      return dist2d(Q[4], Q[8]) / sz > 0.62 && [[8, 6], [12, 10], [16, 14], [20, 18]].every(([t, p]) => e2(t, p));
    };
    const openHand =
      this._handsArr.find(h => h !== primary && isOpen(h.P)) ||
      (isOpen(P) && !this.pinching ? primary : null);

    if (openHand && !isDragging && mode === 'ui' && this.palmCooldown <= 0) {
      const psz = dist2d(openHand.P[0], openHand.P[9]) || 1;
      if (this.palmPos && dist2d(this.palmPos, openHand.P[9]) < psz * 0.34) this.palmT += dt;
      else {
        this.palmT = 0;
        this.palmPos = [openHand.P[9][0], openHand.P[9][1]];
      }
      if (this.palmT > 0.48) {
        this.activeGesture = 'Open Palm';
        this.cb.onOpenPalm(openHand.P[9][0], openHand.P[9][1] - psz * 0.25);
        this.palmCooldown = this.settings.openPalmAction === 'pause' ? 1.8 : 0.4;
        this.palmT = 0;
      } else if (ringOn) {
        this.cb.onPalmMove(openHand.P[9][0], openHand.P[9][1] - psz * 0.25);
      }
    } else {
      this.palmT = 0;
      this.palmPos = null;
      if (ringOn) this.cb.onPalmLost(dt);
    }

    // Horizontal swipe -> navigate workspaces (only when NOT pinching/dragging/drawing)
    if (!this.pinching && !isDragging && mode === 'ui' && !ringOn && !menuOpen && this.swipeCooldown <= 0 && openHand) {
      const wx = openHand.P[0][0];
      this._wristHist.push({ x: wx, t: now });
      while (this._wristHist.length && now - this._wristHist[0].t > 260) this._wristHist.shift();
      if (this._wristHist.length >= 3) {
        const first = this._wristHist[0];
        const dx = wx - first.x;
        const dtSec = Math.max(0.05, (now - first.t) / 1000);
        const vel = dx / dtSec;
        const thresh = Number(this.settings.swipeVelocity) || 900;
        if (Math.abs(dx) > this.engine.W * 0.2 && Math.abs(vel) > thresh) {
          const dir = vel > 0 ? -1 : 1; // swipe right = previous, swipe left = next
          this.activeGesture = dir > 0 ? 'Swipe Next' : 'Swipe Prev';
          this.cb.onSwipe(dir);
          this._wristHist.length = 0;
          this.swipeCooldown = 0.9;
        }
      }
    } else {
      this._wristHist.length = 0;
    }

    if (!this.pinching && !anyFist && !openHand && !pointing) {
      this.activeGesture = 'Tracking';
    }

    // Draw holographic cursor & feedback arcs
    this._drawCursor(P, size, mode, drawColor, pointing, !!overPanel);

    for (const h of this._handsArr) this._tipsOut.push(h.P[8]);
    return this._tipsOut;
  }

  _drawCursor(P, size, mode, drawColor, pointing, overPanel) {
    const ctx = this.ctx;
    const hot = !!this.hoverEl || this.pinching || overPanel;
    const accent = mode === 'draw' ? drawColor : hot ? '#00e5ff' : '#d8f6ff';

    if (!pointing) {
      ctx.strokeStyle = hot ? 'rgba(0,229,255,0.85)' : 'rgba(216,246,255,0.48)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(P[0][0], P[0][1]);
      ctx.lineTo(this.cursor.x, this.cursor.y);
      ctx.stroke();
    }

    const r = this.pinching ? 8 : pointing ? 10 : 14;
    ctx.beginPath();
    ctx.arc(this.cursor.x, this.cursor.y, r, 0, Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    if (this.pinching) {
      ctx.fillStyle = accent;
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(this.cursor.x, this.cursor.y, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
    }

    if (this.dwellT > 0.03) {
      const pct = Math.min(1, this.dwellT / this._dwellNeed());
      ctx.beginPath();
      ctx.arc(this.cursor.x, this.cursor.y, 21, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * pct);
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    if (this.palmT > 0.05 && this.palmPos) {
      const pct = Math.min(1, this.palmT / 0.48);
      ctx.beginPath();
      ctx.arc(this.palmPos[0], this.palmPos[1], size * 0.65, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * pct);
      ctx.strokeStyle = this.settings.openPalmAction === 'pause' ? '#7c4dff' : '#00e5ff';
      ctx.lineWidth = 5;
      ctx.stroke();
    }
  }
}
