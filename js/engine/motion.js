/**
 * Device orientation tracker with pre-allocated quaternions,
 * iOS permission request, Android absolute fallback, and desktop pointer-look option.
 */
import * as THREE from 'three';
import { Z_AXIS } from './scene.js';

export class MotionController {
  constructor(camera) {
    this.camera = camera;
    this.motionOK = false;
    this.ori = null;
    this._qT = new THREE.Quaternion();
    this._qz = new THREE.Quaternion();
    this._euler = new THREE.Euler();
    this._q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
    this._onOri = this._handleOri.bind(this);
    this._onOriAbs = this._handleOriAbs.bind(this);
    this._listening = false;
    this._hasAbsolute = false;
    this.active = true;
  }

  async requestPermission() {
    try {
      if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        this.motionOK = res === 'granted';
      } else {
        this.motionOK = 'DeviceOrientationEvent' in window;
      }
    } catch {
      this.motionOK = false;
    }
    if (this.motionOK) this.start();
    return this.motionOK;
  }

  start() {
    if (this._listening) return;
    window.addEventListener('deviceorientationabsolute', this._onOriAbs, { passive: true });
    window.addEventListener('deviceorientation', this._onOri, { passive: true });
    this._listening = true;
  }

  stop() {
    if (!this._listening) return;
    window.removeEventListener('deviceorientationabsolute', this._onOriAbs);
    window.removeEventListener('deviceorientation', this._onOri);
    this._listening = false;
  }

  _handleOriAbs(e) {
    if (e.alpha != null) {
      this._hasAbsolute = true;
      this.ori = e;
    }
  }

  _handleOri(e) {
    if (this._hasAbsolute) return;
    if (e.alpha != null) this.ori = e;
  }

  update() {
    if (this.active && this.ori) {
      const deg = Math.PI / 180;
      const so = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * deg;
      this._euler.set(this.ori.beta * deg, this.ori.alpha * deg, -this.ori.gamma * deg, 'YXZ');
      this._qT.setFromEuler(this._euler);
      this._qT.multiply(this._q1);
      this._qT.multiply(this._qz.setFromAxisAngle(Z_AXIS, -so));
      if (this.camera.quaternion.angleTo(this._qT) > 0.003) {
        this.camera.quaternion.slerp(this._qT, 0.42);
      }
    }
    this.camera.updateMatrixWorld();
  }

  hasSensorData() {
    return !!this.ori;
  }
}
