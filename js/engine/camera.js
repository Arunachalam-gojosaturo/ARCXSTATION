/**
 * Optimized camera capture pipeline.
 * - Counts REAL camera frame delivery FPS via requestVideoFrameCallback (fallback: currentTime delta).
 * - Supports resolution profile switching without leaking old MediaStreams.
 * - Suspends video playback cleanly when app enters background.
 */
export class CameraPipeline {
  constructor(videoEl, perfMonitor) {
    this.video = videoEl;
    this.perf = perfMonitor;
    this.stream = null;
    this.status = 'idle'; // idle | requesting | active | paused | blocked | error
    this.errorMsg = '';
    this.width = 0;
    this.height = 0;
    this.facing = 'environment';
    this._vfcId = null;
    this._lastTime = -1;
    this._activeProfile = null;
  }

  async start(profile) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.status = 'error';
      this.errorMsg = 'Camera API unavailable in this context (use HTTPS or localhost)';
      return false;
    }

    this.status = 'requesting';
    this._activeProfile = profile;
    const idealW = profile?.camW || 960;
    const idealH = profile?.camH || 540;
    const idealFps = profile?.camFps || 30;

    try {
      this.stopStream();
      const s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: this.facing },
          width: { ideal: idealW },
          height: { ideal: idealH },
          frameRate: { ideal: idealFps, max: 30 }
        }
      });
      this.stream = s;
      this.video.srcObject = s;
      await this.video.play();
      const track = s.getVideoTracks()[0];
      const settings = track?.getSettings?.() || {};
      this.width = settings.width || this.video.videoWidth || idealW;
      this.height = settings.height || this.video.videoHeight || idealH;
      this.status = 'active';
      this.errorMsg = '';
      this._startFrameCounter();
      return true;
    } catch (err) {
      this.status = err?.name === 'NotAllowedError' ? 'blocked' : 'error';
      this.errorMsg =
        this.status === 'blocked'
          ? 'Camera permission denied. Allow camera access and retry.'
          : `Camera error: ${err?.message || 'Unable to open camera'}`;
      return false;
    }
  }

  /**
   * Attempt lightweight constraint adjustment on resolution profile changes
   * without tearing down the active stream when supported.
   */
  async applyProfile(profile) {
    if (!this.stream || this.status !== 'active') return;
    if (this._activeProfile && this._activeProfile.camW === profile.camW && this._activeProfile.camH === profile.camH) {
      return;
    }
    this._activeProfile = profile;
    const track = this.stream.getVideoTracks()[0];
    if (!track || typeof track.applyConstraints !== 'function') return;
    try {
      await track.applyConstraints({
        width: { ideal: profile.camW },
        height: { ideal: profile.camH },
        frameRate: { ideal: profile.camFps, max: 30 }
      });
      const st = track.getSettings?.() || {};
      this.width = st.width || this.video.videoWidth || profile.camW;
      this.height = st.height || this.video.videoHeight || profile.camH;
    } catch {
      // Device rejected dynamic constraint change — keep working stream intact.
    }
  }

  _startFrameCounter() {
    this._stopFrameCounter();
    if (typeof this.video.requestVideoFrameCallback === 'function') {
      const onFrame = () => {
        if (this.status === 'active') {
          this.perf.recordCameraFrame();
          this._vfcId = this.video.requestVideoFrameCallback(onFrame);
        }
      };
      this._vfcId = this.video.requestVideoFrameCallback(onFrame);
    }
  }

  _stopFrameCounter() {
    if (this._vfcId !== null && typeof this.video.cancelVideoFrameCallback === 'function') {
      this.video.cancelVideoFrameCallback(this._vfcId);
    }
    this._vfcId = null;
  }

  /**
   * Fallback camera frame detection when requestVideoFrameCallback is absent.
   */
  sampleFrameFallback() {
    if (typeof this.video.requestVideoFrameCallback === 'function') return;
    if (this.status !== 'active' || this.video.readyState < 2) return;
    if (this.video.currentTime !== this._lastTime) {
      this._lastTime = this.video.currentTime;
      this.perf.recordCameraFrame();
    }
  }

  pause() {
    if (this.status !== 'active') return;
    this.status = 'paused';
    this._stopFrameCounter();
    try { this.video.pause(); } catch {}
  }

  resume() {
    if (this.status !== 'paused' || !this.stream) return;
    this.status = 'active';
    this.video.play().catch(() => {});
    this._startFrameCounter();
  }

  stopStream() {
    this._stopFrameCounter();
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
  }

  getResolutionLabel() {
    const w = this.video.videoWidth || this.width;
    const h = this.video.videoHeight || this.height;
    return w && h ? `${w}×${h}` : '—';
  }
}
