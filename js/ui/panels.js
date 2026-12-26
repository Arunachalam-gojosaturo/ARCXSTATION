/**
 * ARCXSTATION Floating Window / Panel Manager.
 * Supports: move (drag), resize (scale/distance), minimize/restore, close,
 * focus toggle, flat touch mode (for iframe interaction), and dirty-checked persistence.
 */
import * as THREE from 'three';
import { CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import { UP } from '../engine/scene.js';

function inQuad(x, y, qd) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = qd[i];
    const b = qd[(i + 1) % 4];
    const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (c) {
      if (!sign) sign = Math.sign(c);
      else if (Math.sign(c) !== sign) return false;
    }
  }
  return true;
}

export class PanelManager {
  constructor(engine, onMinimizedChange, onDirty) {
    this.engine = engine;
    this.onMinimizedChange = onMinimizedChange || (() => {});
    this.onDirty = onDirty || (() => {});
    this.panels = [];
    this.named = {};
    this.minimized = new Set();
    this.drag = null;
    this.flatO = null;
    this.flatSaved = null;
    this.lastFocused = null;
    this.dirty = false;

    // Pre-allocated hit-test buffers (zero per-frame GC)
    this._corners = [
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3()
    ];
    this._qd = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
    this._center = [0, 0, 0];
    this._dir = new THREE.Vector3();
  }

  markDirty() {
    this.dirty = true;
    this.engine.cssDirty = true;
    this.onDirty();
  }

  create({ id, title, html, width = 720, cls = '', dist = 1400, hidden = false, minimizable = true, closable = true }) {
    const el = document.createElement('div');
    el.className = `panel ${cls}`;
    el.style.width = `${width}px`;
    el.dataset.panelId = id;
    el.hidden = hidden;

    const headerHtml = title
      ? `<div class="phead">
           <span class="ptitle">${title}</span>
           <div class="pbtns">
             <button class="pbtn" data-act="pSmall" title="Smaller" aria-label="Smaller">−</button>
             <button class="pbtn" data-act="pBig" title="Bigger" aria-label="Bigger">+</button>
             ${minimizable ? `<button class="pbtn" data-act="pMin" data-pid="${id}" title="Minimize" aria-label="Minimize">▁</button>` : ''}
             ${closable ? `<button class="pbtn danger" data-act="pClose" data-pid="${id}" title="Close" aria-label="Close">✕</button>` : ''}
           </div>
         </div>`
      : `<div class="pctl">
           <button data-act="pSmall" aria-label="Smaller">−</button>
           <button data-act="pBig" aria-label="Bigger">+</button>
           ${minimizable ? `<button data-act="pMin" data-pid="${id}" aria-label="Minimize">▁</button>` : ''}
         </div>`;

    el.innerHTML = `${headerHtml}${html}`;
    const obj = new CSS3DObject(el);
    obj.userData = { id, label: title || id, dist, prev: null };
    el._obj = obj;
    this.engine.scene.add(obj);
    this.panels.push(obj);
    this.named[id] = obj;
    this.engine.cssDirty = true;
    return obj;
  }

  get(id) {
    return this.named[id] || null;
  }

  query(idOrObj, sel) {
    const obj = typeof idOrObj === 'string' ? this.named[idOrObj] : idOrObj;
    return obj ? obj.element.querySelector(sel) : null;
  }

  front(objOrId, yOff = 0, yaw = 0) {
    const o = typeof objOrId === 'string' ? this.named[objOrId] : objOrId;
    if (!o) return;
    o.element.hidden = false;
    this.minimized.delete(o.userData.id);
    this.lastFocused = o;
    const d = this.engine.fwd(this._dir).applyAxisAngle(UP, yaw);
    d.y += yOff;
    this.engine.place(o, d.normalize(), o.userData.dist);
    this.onMinimizedChange(this.getMinimizedList());
    this.markDirty();
  }

  minimize(id) {
    const o = this.named[id];
    if (!o) return;
    if (this.flatO === o) this.flatOff();
    o.element.hidden = true;
    this.minimized.add(id);
    if (this.lastFocused === o) this.lastFocused = null;
    this.onMinimizedChange(this.getMinimizedList());
    this.markDirty();
  }

  restore(id) {
    const o = this.named[id];
    if (!o) return;
    this.minimized.delete(id);
    this.front(o);
  }

  close(id) {
    const o = this.named[id];
    if (!o) return;
    if (this.flatO === o) this.flatOff();
    o.element.hidden = true;
    this.minimized.delete(id);
    if (this.lastFocused === o) this.lastFocused = null;
    this.onMinimizedChange(this.getMinimizedList());
    this.markDirty();
  }

  getMinimizedList() {
    return Array.from(this.minimized)
      .map(id => this.named[id])
      .filter(Boolean)
      .map(o => ({ id: o.userData.id, label: o.userData.label }));
  }

  resize(o, factor) {
    if (!o) return;
    o.userData.dist = THREE.MathUtils.clamp(o.userData.dist * factor, 420, 3200);
    this.engine.place(o, this._dir.copy(o.position), o.userData.dist);
    this.markDirty();
  }

  focusToggle(o, toast) {
    if (!o) return;
    if (o.userData.prev) {
      const p = o.userData.prev;
      o.userData.dist = p.d;
      o.position.copy(p.pos);
      o.lookAt(0, 0, 0);
      o.userData.prev = null;
      this.markDirty();
      toast && toast('Panel returned to previous position');
    } else {
      o.userData.prev = { pos: o.position.clone(), d: o.userData.dist };
      o.userData.dist = Math.min(o.userData.dist, 1020);
      this.front(o);
      toast && toast('Panel brought forward — double-pinch again to send back');
    }
  }

  panelAt(x, y) {
    let best = null;
    for (let i = 0; i < this.panels.length; i++) {
      const o = this.panels[i];
      const el = o.element;
      if (el.hidden) continue;
      const w = el.offsetWidth * 0.5 + 24;
      const h = el.offsetHeight * 0.5 + 24;
      if (!w || !h) continue;

      this._corners[0].set(-w, h, 0);
      this._corners[1].set(w, h, 0);
      this._corners[2].set(w, -h, 0);
      this._corners[3].set(-w, -h, 0);

      let valid = true;
      for (let c = 0; c < 4; c++) {
        this._corners[c].applyMatrix4(o.matrixWorld);
        this.engine.scrOf(this._corners[c], this._qd[c]);
        if (this._qd[c][2] > 1 || !Number.isFinite(this._qd[c][0])) {
          valid = false;
          break;
        }
      }
      if (!valid) continue;

      if (inQuad(x, y, this._qd)) {
        const ctr = this.engine.scrOf(o.position, this._center);
        const d = Math.hypot(ctr[0] - x, ctr[1] - y);
        if (!best || d < best.d) best = { o, d };
      }
    }
    return best ? best.o : null;
  }

  startDrag(kind, o, x, y) {
    if (kind === 'panel') {
      const c = this.engine.scrOf(o.position, this._center);
      this.drag = { kind, o, ox: c[0] - x, oy: c[1] - y, span0: 0, d0: o.userData.dist };
      o.element.classList.add('held');
      this.lastFocused = o;
    } else {
      this.drag = { kind, o, x0: x, y0: y, ry: o.rotation.y, rx: o.rotation.x, span0: 0, d0: o.scale.x };
      o.userData.spin = false;
    }
  }

  dragTo(x, y) {
    if (!this.drag) return;
    if (this.drag.kind === 'panel') {
      const dir = this.engine.rayDir(x + this.drag.ox, y + this.drag.oy, this._dir);
      this.engine.place(this.drag.o, dir, this.drag.o.userData.dist);
      this.markDirty();
    } else {
      this.drag.o.rotation.y = this.drag.ry + (x - this.drag.x0) * 0.012;
      this.drag.o.rotation.x = this.drag.rx + (y - this.drag.y0) * 0.012;
      this.engine.glDirty = true;
    }
  }

  twoHandScale(span) {
    if (!this.drag) return;
    if (!this.drag.span0) {
      this.drag.span0 = span;
      this.drag.d0 = this.drag.kind === 'panel' ? this.drag.o.userData.dist : this.drag.o.scale.x;
    }
    const k = span / this.drag.span0;
    if (this.drag.kind === 'panel') {
      this.drag.o.userData.dist = THREE.MathUtils.clamp(this.drag.d0 / k, 420, 3200);
      this.engine.place(this.drag.o, this._dir.copy(this.drag.o.position), this.drag.o.userData.dist);
      this.markDirty();
    } else {
      this.drag.o.scale.setScalar(THREE.MathUtils.clamp(this.drag.d0 * k, 0.3, 4));
      this.engine.glDirty = true;
    }
  }

  endDrag() {
    if (!this.drag) return;
    if (this.drag.kind === 'panel') {
      this.drag.o.element.classList.remove('held');
    } else {
      const target = this.drag.o;
      setTimeout(() => {
        target.userData.spin = true;
      }, 2500);
    }
    this.drag = null;
  }

  setAimed(target) {
    for (let i = 0; i < this.panels.length; i++) {
      const o = this.panels[i];
      o.element.classList.toggle('aim', o === target || (this.drag && this.drag.o === o));
    }
  }

  /**
   * Flat touch mode: locks a CSS3D panel squarely on screen so touch/iframe clicks register reliably.
   */
  flatOn(o, flatBarEl) {
    if (!o) return;
    if (this.flatO) this.flatOff(flatBarEl);
    this.flatO = o;
    o.element.hidden = false;
    this.minimized.delete(o.userData.id);
    const camEl = this.engine.css.domElement.firstChild?.firstChild;
    if (!camEl) return;
    const el = o.element;
    this.flatSaved = { camT: camEl.style.transform, camS: camEl.style.transformStyle, elT: el.style.transform };
    camEl.style.transform = 'none';
    camEl.style.transformStyle = 'flat';
    for (const p of this.panels) {
      if (p !== o) p.element.style.visibility = 'hidden';
    }
    this.engine.glCanvas.style.visibility = 'hidden';
    const w = Math.max(1, el.offsetWidth);
    const h = Math.max(1, el.offsetHeight);
    const k = Math.min((this.engine.W * 0.96) / w, (this.engine.H - 200) / h);
    el.style.transform = `translate(${this.engine.W * 0.5 - w * 0.5}px, ${this.engine.H * 0.5 - h * 0.5 + 16}px) scale(${k})`;
    if (flatBarEl) flatBarEl.hidden = false;
  }

  flatOff(flatBarEl) {
    if (!this.flatO) return;
    const camEl = this.engine.css.domElement.firstChild?.firstChild;
    const el = this.flatO.element;
    if (camEl && this.flatSaved) {
      camEl.style.transform = this.flatSaved.camT;
      camEl.style.transformStyle = this.flatSaved.camS || 'preserve-3d';
      el.style.transform = this.flatSaved.elT;
    }
    for (const p of this.panels) p.element.style.visibility = '';
    this.engine.glCanvas.style.visibility = '';
    this.flatO.position.x += 0.01;
    this.flatO = null;
    this.flatSaved = null;
    this.engine.cssDirty = true;
    if (flatBarEl) flatBarEl.hidden = true;
  }

  applyWorkspace(workspaceId) {
    const f = this.engine.flatFwd(this._dir);
    const placeRel = (id, yaw, yOff, dist, show = true) => {
      const o = this.named[id];
      if (!o) return;
      if (dist) o.userData.dist = dist;
      const d = f.clone().applyAxisAngle(UP, yaw);
      d.y += yOff;
      this.engine.place(o, d.normalize(), o.userData.dist);
      o.element.hidden = !show;
      if (show) this.minimized.delete(id);
    };

    // Hide everything first except requested layout
    for (const p of this.panels) p.element.hidden = true;
    this.minimized.clear();

    if (workspaceId === 'command') {
      placeRel('vid', 0, 0.04, 1740, true);
      placeRel('gh', -0.68, 0.01, 1340, true);
      placeRel('sysmon', 0.68, 0.02, 1340, true);
      placeRel('clock', 0.68, 0.34, 1320, true);
      placeRel('wx', 0.68, -0.32, 1340, true);
    } else if (workspaceId === 'dev') {
      placeRel('web', -0.58, 0.02, 1360, true);
      placeRel('term', 0.0, 0.02, 1300, true);
      placeRel('editor', 0.62, 0.02, 1380, true);
      placeRel('files', -0.62, -0.32, 1320, false);
      placeRel('kb', 0.0, -0.32, 1320, false);
    } else if (workspaceId === 'media') {
      placeRel('vid', -0.18, 0.04, 1650, true);
      placeRel('sp', 0.56, 0.0, 1360, true);
      placeRel('ps', -0.82, 0.0, 1700, false);
      placeRel('stocks', 0.92, 0.0, 1420, false);
    } else if (workspaceId === 'ar') {
      placeRel('info', -0.56, 0.0, 1320, true);
      placeRel('gh', 0.56, 0.04, 1340, true);
      placeRel('clock', 0.0, 0.30, 1320, true);
      placeRel('wx', 0.0, -0.26, 1320, true);
    }
    this.onMinimizedChange([]);
    this.markDirty();
  }
}
