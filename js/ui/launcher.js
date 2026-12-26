/**
 * Radial Palm App Launcher.
 * Fixes original SK Vision DOM-thrashing bug (`ringEl.innerHTML = ringEl.innerHTML`).
 * Instead toggles `.ring-open` to smoothly replay pop animations with zero DOM recreation.
 */

export const LAUNCHER_APPS = Object.freeze([
  ['YouTube', '▶', '#ff2d55', 'ytHere'],
  ['Spotify', '♫', '#1db954', 'spotify'],
  ['LUNA AI', '◉', '#00e5ff', 'lunaHere'],
  ['Terminal', '>_', '#0ea5e9', 'termHere'],
  ['Editor', '</>', '#7c4dff', 'editorHere'],
  ['Files', '▤', '#2979ff', 'filesHere'],
  ['Browser', '🌐', '#3b82f6', 'webHere'],
  ['Monitor', '∿', '#00bcd4', 'sysmonHere'],
  ['GitHub', '⌥', '#24292f', 'github'],
  ['Remote', '⌘', '#4f46e5', 'psHere'],
  ['VR Mode', '🥽', '#7c4dff', 'vrOpen'],
  ['Draw', '✎', '#06b6d4', 'draw'],
  ['Pop Lab', '◎', '#f59e0b', 'game'],
  ['3D Core', '◈', '#00e5ff', 'obj'],
  ['Space', '✦', '#6366f1', 'worldT'],
  ['Markets', '📈', '#10b981', 'stHere'],
  ['Keyboard', '⌨', '#475569', 'kb'],
  ['Snapshot', '📸', '#f97316', 'snap'],
  ['Settings', '⚙', '#334155', 'menu']
]);

export class RadialLauncher {
  constructor(ringEl) {
    this.el = ringEl;
    this.open = false;
    this.keep = 0;
    this.x = 0;
    this.y = 0;
    this._built = false;
  }

  build() {
    if (this._built) return;
    const count = LAUNCHER_APPS.length;
    const R = Math.min(168, Math.max(122, Math.min(window.innerWidth, window.innerHeight) * 0.34));
    const items = LAUNCHER_APPS.map(([label, icon, bg, act], i) => {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / count;
      const lx = (Math.cos(ang) * R).toFixed(1);
      const ly = (Math.sin(ang) * R).toFixed(1);
      return `<button class="app" data-act="${act}" style="left:${lx}px;top:${ly}px;--ac:${bg};animation-delay:${i * 14}ms" title="${label}" aria-label="${label}">${icon}<span>${label}</span></button>`;
    }).join('');
    this.el.innerHTML = `${items}<button class="app rclose" data-act="ringClose" style="left:0;top:0;--ac:rgba(8,14,24,0.85)" aria-label="Close">✕<span>Close</span></button>`;
    this._built = true;
  }

  show(x, y) {
    this.build();
    this.open = true;
    this.keep = 3.5;
    this.el.hidden = false;
    this.x = x;
    this.y = y;
    this.move(x, y, 1);
    // Restart animation cleanly WITHOUT destroying DOM nodes
    this.el.classList.remove('ring-open');
    void this.el.offsetWidth;
    this.el.classList.add('ring-open');
  }

  hide() {
    this.open = false;
    this.el.hidden = true;
    this.el.classList.remove('ring-open');
  }

  move(x, y, lerp = 0.35) {
    const pad = 178;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const cx = Math.min(Math.max(x, pad), Math.max(pad, W - pad));
    const cy = Math.min(Math.max(y, pad + 32), Math.max(pad + 32, H - pad - 44));
    this.x += (cx - this.x) * lerp;
    this.y += (cy - this.y) * lerp;
    this.el.style.transform = `translate3d(${this.x}px,${this.y}px,0)`;
  }

  decay(dt) {
    if (!this.open) return;
    this.keep -= dt;
    if (this.keep <= 0) this.hide();
  }
}
