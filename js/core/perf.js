/**
 * Real Performance Telemetry & Adaptive Resolution Governor.
 * Measures Camera FPS, Hand-Tracking Inference FPS, and Render FPS separately.
 * Never fabricates or inflates FPS counters.
 */
import { PERF_PROFILES } from '../config.js';

export class PerformanceMonitor {
  constructor(onTierChange) {
    this.onTierChange = onTierChange || (() => {});

    // Raw counters accumulated inside each 1-second window
    this._camFrames = 0;
    this._inferFrames = 0;
    this._renderFrames = 0;
    this._inferTimeSum = 0;
    this._frameTimeSum = 0;
    this._lastInferMs = 0;
    this._lastFrameMs = 0;
    this._windowStart = performance.now();

    // Real published metrics
    this.camFps = 0;
    this.inferFps = 0;
    this.renderFps = 0;
    this.avgInferMs = 0;
    this.avgFrameMs = 0;
    this.droppedBudget = 0;

    // Sparkline history (last 60 seconds)
    this.historyLen = 60;
    this.histCam = new Float32Array(this.historyLen);
    this.histInfer = new Float32Array(this.historyLen);
    this.histRender = new Float32Array(this.historyLen);
    this.histPtr = 0;

    // Adaptive governor
    this.mode = 'auto';
    this.activeTier = 'balanced';
    this._lowStreak = 0;
    this._highStreak = 0;
    this._lastAdjust = 0;
  }

  setMode(mode) {
    this.mode = mode === 'low' || mode === 'balanced' || mode === 'high' ? mode : 'auto';
    if (this.mode !== 'auto' && this.activeTier !== this.mode) {
      this.activeTier = this.mode;
      this.onTierChange(PERF_PROFILES[this.activeTier], 'manual');
    } else if (this.mode === 'auto') {
      // Pick sensible initial tier based on hardware hints
      const mem = navigator.deviceMemory || 4;
      const cores = navigator.hardwareConcurrency || 4;
      const next = mem <= 3 || cores <= 4 ? 'low' : 'balanced';
      if (this.activeTier !== next) {
        this.activeTier = next;
        this.onTierChange(PERF_PROFILES[this.activeTier], 'auto-init');
      }
    }
  }

  getProfile() {
    return PERF_PROFILES[this.activeTier] || PERF_PROFILES.balanced;
  }

  recordCameraFrame() {
    this._camFrames++;
  }

  recordInference(durationMs) {
    this._inferFrames++;
    this._lastInferMs = durationMs;
    this._inferTimeSum += durationMs;
  }

  recordRender(durationMs) {
    this._renderFrames++;
    this._lastFrameMs = durationMs;
    this._frameTimeSum += durationMs;
  }

  recordBudgetSkip() {
    this.droppedBudget++;
  }

  /**
   * Call once per animation frame. Returns true if a 1-second telemetry snapshot rolled over.
   */
  tick(now, handsActive = true) {
    const elapsed = now - this._windowStart;
    if (elapsed < 1000) return false;

    const scale = 1000 / elapsed;
    this.camFps = Math.round(this._camFrames * scale);
    this.inferFps = Math.round(this._inferFrames * scale);
    this.renderFps = Math.round(this._renderFrames * scale);
    this.avgInferMs = this._inferFrames ? +(this._inferTimeSum / this._inferFrames).toFixed(1) : 0;
    this.avgFrameMs = this._renderFrames ? +(this._frameTimeSum / this._renderFrames).toFixed(1) : 0;

    // Store ring-buffer history
    this.histCam[this.histPtr] = this.camFps;
    this.histInfer[this.histPtr] = this.inferFps;
    this.histRender[this.histPtr] = this.renderFps;
    this.histPtr = (this.histPtr + 1) % this.historyLen;

    // Reset accumulators
    this._camFrames = 0;
    this._inferFrames = 0;
    this._renderFrames = 0;
    this._inferTimeSum = 0;
    this._frameTimeSum = 0;
    this.droppedBudget = 0;
    this._windowStart = now;

    // Adaptive resolution / inference scaling (only in Auto mode)
    if (this.mode === 'auto' && now - this._lastAdjust > 4000) {
      this._evaluateAuto(now, handsActive);
    }

    return true;
  }

  _evaluateAuto(now, handsActive) {
    if (this.renderFps > 0 && this.renderFps < 23) {
      this._lowStreak++;
      this._highStreak = 0;
    } else if (this.renderFps >= 34 && (!handsActive || this.avgInferMs < 24)) {
      this._highStreak++;
      this._lowStreak = 0;
    } else {
      this._lowStreak = 0;
      this._highStreak = 0;
    }

    if (this._lowStreak >= 3) {
      const next = this.activeTier === 'high' ? 'balanced' : 'low';
      if (next !== this.activeTier) {
        this.activeTier = next;
        this._lastAdjust = now;
        this._lowStreak = 0;
        this.onTierChange(PERF_PROFILES[next], 'auto-downscale');
      }
    } else if (this._highStreak >= 6) {
      const next = this.activeTier === 'low' ? 'balanced' : this.activeTier === 'balanced' ? 'high' : 'high';
      if (next !== this.activeTier) {
        this.activeTier = next;
        this._lastAdjust = now;
        this._highStreak = 0;
        this.onTierChange(PERF_PROFILES[next], 'auto-upscale');
      }
    }
  }

  resetWindow() {
    this._camFrames = 0;
    this._inferFrames = 0;
    this._renderFrames = 0;
    this._inferTimeSum = 0;
    this._frameTimeSum = 0;
    this._windowStart = performance.now();
  }

  /**
   * Draw a lightweight multi-series FPS sparkline onto the given canvas.
   */
  drawSparkline(canvas) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle gridlines at 15, 30, 60 fps
    ctx.strokeStyle = 'rgba(0,229,255,0.12)';
    ctx.lineWidth = 1;
    const maxFps = 60;
    for (const ref of [15, 30, 60]) {
      const y = h - (ref / maxFps) * (h - 6) - 3;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const drawSeries = (arr, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < this.historyLen; i++) {
        const idx = (this.histPtr + i) % this.historyLen;
        const x = (i / (this.historyLen - 1)) * w;
        const v = Math.min(maxFps, arr[idx]);
        const y = h - (v / maxFps) * (h - 6) - 3;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    drawSeries(this.histCam, '#2979ff');
    drawSeries(this.histInfer, '#7c4dff');
    drawSeries(this.histRender, '#00e5ff');
  }
}
