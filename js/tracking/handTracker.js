/**
 * Optimized MediaPipe HandLandmarker pipeline.
 * - Strictly prevents running detection twice on the same camera frame (`currentTime`).
 * - Throttles inference rate (`inferMaxHz`) to keep mobile UI/rendering smooth (25–30+ FPS target).
 * - Reports real inference duration (ms) & delegate ('GPU' | 'CPU') to PerformanceMonitor.
 * - Supports live confidence threshold updates.
 */
import { MEDIAPIPE } from '../config.js';

export class HandTracker {
  constructor(videoEl, perfMonitor) {
    this.video = videoEl;
    this.perf = perfMonitor;
    this.landmarker = null;
    this.files = null;
    this.delegate = 'none';
    this.status = 'idle'; // idle | loading | ready | paused | error
    this.errorMsg = '';
    this.paused = false;
    this.lastResult = null;
    this.lastVideoTime = -1;
    this.lastRunMs = 0;
    this.maxHz = 24;
    this.minDetectConf = 0.5;
    this.minTrackConf = 0.5;
  }

  async load(onStatus, opts = {}) {
    this.minDetectConf = opts.minDetectConf ?? this.minDetectConf;
    this.minTrackConf = opts.minTrackConf ?? this.minTrackConf;
    this.status = 'loading';
    try {
      const mod = await import(`${MEDIAPIPE.cdnBase}/vision_bundle.mjs`);
      const { FilesetResolver, HandLandmarker } = mod;
      this.files = await FilesetResolver.forVisionTasks(`${MEDIAPIPE.cdnBase}/wasm`);
      this._HandLandmarker = HandLandmarker;

      const makeOpts = delegate => ({
        baseOptions: { modelAssetPath: MEDIAPIPE.modelUrl, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: this.minDetectConf,
        minHandPresenceConfidence: this.minDetectConf,
        minTrackingConfidence: this.minTrackConf
      });

      try {
        onStatus && onStatus('Initializing GPU hand tracking…');
        this.landmarker = await HandLandmarker.createFromOptions(this.files, makeOpts('GPU'));
        this.delegate = 'GPU';
      } catch {
        onStatus && onStatus('GPU delegate unavailable — falling back to CPU…');
        this.landmarker = await HandLandmarker.createFromOptions(this.files, makeOpts('CPU'));
        this.delegate = 'CPU';
      }

      this.status = 'ready';
      this.errorMsg = '';
      return true;
    } catch (err) {
      this.status = 'error';
      this.errorMsg = err?.message || 'Failed to load MediaPipe hand tracking';
      return false;
    }
  }

  async updateConfidence(detectConf, trackConf) {
    this.minDetectConf = detectConf;
    this.minTrackConf = trackConf;
    if (!this.landmarker || typeof this.landmarker.setOptions !== 'function') return;
    try {
      await this.landmarker.setOptions({
        minHandDetectionConfidence: detectConf,
        minHandPresenceConfidence: detectConf,
        minTrackingConfidence: trackConf
      });
    } catch {}
  }

  setMaxHz(hz) {
    this.maxHz = Math.max(8, Math.min(30, Number(hz) || 24));
  }

  setPaused(v) {
    this.paused = !!v;
    if (this.paused) {
      this.lastResult = null;
      if (this.status === 'ready') this.status = 'paused';
    } else if (this.status === 'paused' && this.landmarker) {
      this.status = 'ready';
    }
  }

  /**
   * Executes inference at most once per NEW video frame and within maxHz budget.
   * Returns true if a new inference ran.
   */
  step(now, isBudgetStressed = false) {
    if (this.paused || !this.landmarker || this.video.readyState < 2) return false;

    // 1. Frame deduplication: never re-run inference on the same camera frame
    const ct = this.video.currentTime;
    if (ct === this.lastVideoTime) return false;

    // 2. Frequency governor: respect configured Hz cap (and slightly ease off if render frame is behind)
    const minInterval = isBudgetStressed ? Math.max(1000 / this.maxHz, 66) : 1000 / this.maxHz;
    if (now - this.lastRunMs < minInterval) {
      this.perf.recordBudgetSkip();
      return false;
    }

    this.lastVideoTime = ct;
    this.lastRunMs = now;
    const t0 = performance.now();
    try {
      this.lastResult = this.landmarker.detectForVideo(this.video, now);
      this.perf.recordInference(performance.now() - t0);
      return true;
    } catch {
      return false;
    }
  }

  getConfidence() {
    const hd = this.lastResult?.handednesses || this.lastResult?.handedness;
    if (!hd || !hd.length || !hd[0]?.[0]) return 0;
    return hd[0][0].score || 0;
  }

  close() {
    try {
      this.landmarker?.close?.();
    } catch {}
    this.landmarker = null;
    this.lastResult = null;
    this.status = 'idle';
  }
}
