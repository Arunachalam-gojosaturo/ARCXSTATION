/**
 * Optimized 3D objects library with balanced mobile segment counts,
 * reusable raycaster, and strict GPU resource disposal on removal.
 */
import * as THREE from 'three';
import { UP, disposeObjectTree } from './scene.js';

const std = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.25, ...opts });

export const OBJECT_MAKERS = [
  ['ARC Core', () => {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(new THREE.TorusGeometry(110, 14, 14, 36), std(0x0a1c2e, { metalness: 0.8, roughness: 0.2 }));
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(82, 8, 12, 32),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff })
    );
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(34, 1),
      new THREE.MeshBasicMaterial({ color: 0x9ef6ff, wireframe: false })
    );
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(128, 3, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0x7c4dff, transparent: true, opacity: 0.75 })
    );
    halo.rotation.x = 0.7;
    g.add(outer, ring, core, halo);
    g.userData.halo = halo;
    return g;
  }],
  ['Planet', () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(96, 28, 20), std(0x2979ff, { roughness: 0.55 })));
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(134, 194, 42),
      std(0x00e5ff, { side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
    );
    ring.rotation.x = -1.2;
    g.add(ring);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), std(0xdde6f5));
    g.add(moon);
    g.userData.moon = moon;
    return g;
  }],
  ['Rocket', () => {
    const g = new THREE.Group();
    const accent = std(0x2979ff, { metalness: 0.5 });
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(38, 38, 180, 20), std(0xeef3ff, { metalness: 0.4 })));
    const nose = new THREE.Mesh(new THREE.ConeGeometry(38, 90, 20), accent);
    nose.position.y = 135;
    g.add(nose);
    const win = new THREE.Mesh(new THREE.SphereGeometry(16, 14, 10), std(0x00e5ff, { metalness: 0.7, roughness: 0.1 }));
    win.position.set(0, 36, 33);
    g.add(win);
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(6, 66, 52), accent);
      const a = (i * Math.PI * 2) / 3;
      fin.position.set(Math.sin(a) * 48, -76, Math.cos(a) * 48);
      fin.rotation.y = a;
      g.add(fin);
    }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(26, 76, 16), new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
    flame.position.y = -128;
    flame.rotation.x = Math.PI;
    g.add(flame);
    g.userData.flame = flame;
    return g;
  }],
  ['Knot', () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TorusKnotGeometry(80, 22, 96, 14), std(0x7c4dff, { metalness: 0.72, roughness: 0.2 })));
    return g;
  }],
  ['Crystal', () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(108, 0), std(0x00e5ff, { flatShading: true, metalness: 0.35, roughness: 0.12, transparent: true, opacity: 0.88 })));
    return g;
  }],
  ['Donut', () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.TorusGeometry(86, 40, 18, 36), std(0xc98a4b, { roughness: 0.75 })));
    const icing = new THREE.Mesh(new THREE.TorusGeometry(86, 42, 18, 36, Math.PI * 2), std(0xff7eb8, { roughness: 0.4 }));
    icing.scale.z = 0.52;
    icing.position.z = 12;
    g.add(icing);
    return g;
  }]
];

export class Objects3DManager {
  constructor(engine) {
    this.engine = engine;
    this.items = [];
    this.nextIndex = 0;
    this._ray = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._dir = new THREE.Vector3();
  }

  add(kindIndex) {
    const k = kindIndex === undefined ? this.nextIndex++ % OBJECT_MAKERS.length : kindIndex % OBJECT_MAKERS.length;
    const [name, make] = OBJECT_MAKERS[k];
    const g = make();
    g.userData.isRoot = true;
    g.userData.spin = true;
    g.userData.kind = k;
    g.userData.name = name;

    if (kindIndex === undefined) {
      const n = this.items.length;
      this.engine.fwd(this._dir).applyAxisAngle(UP, ((n % 3) - 1) * 0.14).normalize();
      g.position.copy(this._dir).multiplyScalar(860);
      g.scale.setScalar(0.72);
      g.rotation.set(0.28, 0, 0);
    }
    this.engine.glScene.add(g);
    this.items.push(g);
    this.engine.glDirty = true;
    return { obj: g, name };
  }

  hitTest(x, y) {
    if (!this.items.length) return null;
    this._ndc.set((x / this.engine.W) * 2 - 1, -(y / this.engine.H) * 2 + 1);
    this._ray.setFromCamera(this._ndc, this.engine.camera);
    const hits = this._ray.intersectObjects(this.items, true);
    if (!hits.length) return null;
    let o = hits[0].object;
    while (o && !o.userData.isRoot) o = o.parent;
    return o || null;
  }

  recenter() {
    const n = this.items.length;
    for (let i = 0; i < n; i++) {
      this.engine.flatFwd(this._dir).applyAxisAngle(UP, (i - (n - 1) / 2) * 0.36);
      this.items[i].position.copy(this._dir).multiplyScalar(900);
    }
    this.engine.glDirty = true;
  }

  clear() {
    for (const o of this.items) {
      this.engine.glScene.remove(o);
      disposeObjectTree(o);
    }
    this.items.length = 0;
    this.engine.glDirty = true;
  }

  animate(dt, t) {
    if (!this.items.length) return false;
    for (let i = 0; i < this.items.length; i++) {
      const o = this.items[i];
      if (o.userData.spin) o.rotation.y += dt * 0.55;
      if (o.userData.moon) {
        o.userData.moon.position.set(Math.cos(t * 0.85) * 240, Math.sin(t * 0.85) * 38, Math.sin(t * 0.85) * 240);
      }
      if (o.userData.flame) o.userData.flame.scale.y = 0.82 + Math.sin(t * 28) * 0.2;
      if (o.userData.halo) {
        o.userData.halo.rotation.z = t * 0.8;
        o.userData.halo.rotation.y = Math.sin(t * 0.5) * 0.4;
      }
    }
    return true;
  }

  serialize() {
    return this.items.map(o => ({
      k: o.userData.kind,
      p: o.position.toArray().map(n => Math.round(n)),
      s: +o.scale.x.toFixed(2),
      r: [+o.rotation.x.toFixed(2), +o.rotation.y.toFixed(2)]
    }));
  }
}
