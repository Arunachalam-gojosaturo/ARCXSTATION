/**
 * Core 3D/CSS3D rendering engine with pre-allocated scratch vectors,
 * adaptive DPR scaling, and proper Three.js resource disposal.
 */
import * as THREE from 'three';
import { CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js';

export const UP = new THREE.Vector3(0, 1, 0);
export const Z_AXIS = new THREE.Vector3(0, 0, 1);

export function disposeObjectTree(root) {
  if (!root) return;
  root.traverse(node => {
    if (node.geometry && typeof node.geometry.dispose === 'function') {
      node.geometry.dispose();
    }
    if (node.material) {
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        if (m.map && typeof m.map.dispose === 'function') m.map.dispose();
        if (typeof m.dispose === 'function') m.dispose();
      }
    }
  });
}

export class SceneEngine {
  constructor({ glCanvas, worldEl, canvases2d = [], initialProfile }) {
    this.glCanvas = glCanvas;
    this.worldEl = worldEl;
    this.canvases2d = canvases2d; // [{ canvas, ctx }]
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    this.deviceDpr = Math.min(window.devicePixelRatio || 1, 2);
    this.glRatio = Math.min(this.deviceDpr, initialProfile?.glRatio || 1.0);
    this.canvasRatio = Math.min(this.deviceDpr, initialProfile?.canvasRatio || 1.0);

    this.camera = new THREE.PerspectiveCamera(66, this.W / Math.max(1, this.H), 1, 20000);
    this.scene = new THREE.Scene();
    this.glScene = new THREE.Scene();

    this.css = new CSS3DRenderer();
    this.worldEl.appendChild(this.css.domElement);

    this.gl = new THREE.WebGLRenderer({
      canvas: this.glCanvas,
      alpha: true,
      antialias: !!initialProfile?.antialias,
      powerPreference: 'high-performance'
    });
    this.gl.setPixelRatio(this.glRatio);
    this.gl.setClearColor(0x000000, 0);

    // Balanced lighting tailored for ARCXSTATION cyan/violet aesthetic
    this.glScene.add(new THREE.HemisphereLight(0xd8f6ff, 0x1a2638, 1.55));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(800, 1600, 900);
    this.glScene.add(key);
    const rim = new THREE.DirectionalLight(0x00e5ff, 0.7);
    rim.position.set(-900, 400, -700);
    this.glScene.add(rim);

    // Pre-allocated scratch vectors (zero per-frame GC allocations)
    this._projV = new THREE.Vector3();
    this._rayV = new THREE.Vector3();
    this._fwdV = new THREE.Vector3();
    this._flatV = new THREE.Vector3();
    this._depthV = new THREE.Vector3();
    this._screenOut = [0, 0, 0];

    this.glDirty = true;
    this.cssDirty = true;
    this._lastCamQuat = new THREE.Quaternion();

    this.resize();
  }

  applyProfile(profile) {
    if (!profile) return;
    const nextGl = Math.min(this.deviceDpr, profile.glRatio);
    const next2d = Math.min(this.deviceDpr, profile.canvasRatio);
    if (nextGl !== this.glRatio || next2d !== this.canvasRatio) {
      this.glRatio = nextGl;
      this.canvasRatio = next2d;
      this.resize();
    }
  }

  resize() {
    this.W = Math.max(1, window.innerWidth);
    this.H = Math.max(1, window.innerHeight);
    this.camera.aspect = this.W / this.H;
    this.camera.updateProjectionMatrix();
    this.css.setSize(this.W, this.H);
    this.gl.setPixelRatio(this.glRatio);
    this.gl.setSize(this.W, this.H, false);

    for (const entry of this.canvases2d) {
      entry.canvas.width = Math.round(this.W * this.canvasRatio);
      entry.canvas.height = Math.round(this.H * this.canvasRatio);
      entry.ctx.setTransform(this.canvasRatio, 0, 0, this.canvasRatio, 0, 0);
    }
    this.glDirty = true;
    this.cssDirty = true;
  }

  focal() {
    return (this.H * 0.5) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
  }

  /**
   * Projects world point v into screen coordinates.
   * Pass an optional out array [x, y, z] to avoid allocating.
   */
  scrOf(v, out = this._screenOut) {
    this._projV.copy(v).project(this.camera);
    out[0] = (this._projV.x + 1) * 0.5 * this.W;
    out[1] = (1 - this._projV.y) * 0.5 * this.H;
    out[2] = this._projV.z;
    return out;
  }

  depthOf(v) {
    return -this._depthV.copy(v).applyMatrix4(this.camera.matrixWorldInverse).z;
  }

  /**
   * Returns a unit ray direction vector for screen coordinates (x, y).
   * Writes into `out` if provided, otherwise reuses internal scratch vector.
   */
  rayDir(x, y, out = this._rayV) {
    return out
      .set((x / this.W) * 2 - 1, -(y / this.H) * 2 + 1, 0.5)
      .unproject(this.camera)
      .sub(this.camera.position)
      .normalize();
  }

  fwd(out = this._fwdV) {
    return out.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
  }

  flatFwd(out = this._flatV) {
    this.fwd(out);
    out.y *= 0.45;
    return out.normalize();
  }

  place(obj, dir, dist) {
    obj.position.copy(dir).normalize().multiplyScalar(dist);
    obj.lookAt(0, 0, 0);
    this.cssDirty = true;
  }

  cameraChanged() {
    // 0.0022 rad deadzone removes invisible micro-jitter CSS3DRenderer matrix re-writes
    const angle = this._lastCamQuat.angleTo(this.camera.quaternion);
    if (angle > 0.0022) {
      this._lastCamQuat.copy(this.camera.quaternion);
      this.cssDirty = true;
      this.glDirty = true;
      return true;
    }
    return false;
  }

  render({ hasGlContent, flatMode, forceCss = false }) {
    const camMoved = this.cameraChanged();
    if (hasGlContent || this.glDirty || camMoved) {
      this.gl.render(this.glScene, this.camera);
      this.glDirty = false;
    }
    if (!flatMode && (forceCss || this.cssDirty || camMoved)) {
      this.css.render(this.scene, this.camera);
      this.cssDirty = false;
    }
  }
}
