/**
 * ARCXSTATION Virtual Workspace Panels:
 * 1. Workstation Terminal (real client-side command console for live telemetry/control — NOT a fake Linux shell)
 * 2. Code Editor (editable buffer, local persistence, live sandboxed HTML/JS preview, download)
 * 3. File Manager entry point (File System Access API / file picker with real text/image/video preview)
 */
import { BRAND, GITHUB, MEDIA } from '../config.js';
import { getSystemSnapshot } from '../core/system.js';
import { KEYS, readJSON, writeJSON } from '../core/storage.js';

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export class WorkstationTerminal {
  constructor(panelEl, deps) {
    this.el = panelEl;
    this.outEl = panelEl.querySelector('.term-out');
    this.inEl = panelEl.querySelector('.term-in');
    this.deps = deps;
    this.hist = [];
    this.histIdx = -1;

    this.print(`ARCXSTATION Console v${BRAND.version} — client-side workstation control`);
    this.print('Type "help" for real commands. For Arch Linux bash, connect via Remote Desktop panel.');
  }

  print(line, cls = '') {
    const div = document.createElement('div');
    div.className = `term-line ${cls}`;
    div.textContent = line;
    this.outEl.appendChild(div);
    if (this.outEl.children.length > 140) this.outEl.removeChild(this.outEl.firstChild);
    this.outEl.scrollTop = this.outEl.scrollHeight;
  }

  exec(raw) {
    const cmd = (raw || '').trim();
    if (!cmd) return;
    this.hist.push(cmd);
    this.histIdx = this.hist.length;
    this.print(`arcx> ${cmd}`, 'cmd');

    const [verb, ...args] = cmd.split(/\s+/);
    const arg = args.join(' ');
    const v = verb.toLowerCase();

    if (v === 'help') {
      this.print('Commands: help, status, fps, sysinfo, open <panel>, ws <command|dev|media|ar>, github, luna <msg>, yt, spotify, vr, clear, arch');
    } else if (v === 'clear') {
      this.outEl.innerHTML = '';
    } else if (v === 'fps') {
      const p = this.deps.perf;
      this.print(`Camera: ${p.camFps} fps | Inference: ${p.inferFps} fps (${p.avgInferMs} ms) | Render: ${p.renderFps} fps (${p.avgFrameMs} ms) | Tier: ${p.activeTier}`);
    } else if (v === 'sysinfo' || v === 'status') {
      const info = getSystemSnapshot(this.deps.engine.gl);
      this.print(`Platform: ${info.platform} | Screen: ${info.screen}`);
      this.print(`CPU: ${info.cores} | RAM Hint: ${info.deviceMemory} | Battery: ${info.battery.label}`);
      this.print(`GPU: ${info.gpu}`);
      this.print(`Network: ${info.network.online ? info.network.type : 'Offline'}${info.network.rtt ? ` (${info.network.rtt})` : ''}`);
      this.print(`Camera: ${this.deps.camera.status} (${this.deps.camera.getResolutionLabel()}) | Tracking: ${this.deps.tracker.status} (${this.deps.tracker.delegate})`);
    } else if (v === 'open') {
      if (!arg) this.print('Usage: open <vid|sp|luna|web|editor|files|sysmon|ps|stocks|kb|info>', 'warn');
      else this.deps.openPanel(arg);
    } else if (v === 'ws') {
      if (!arg) this.print('Workspaces: command, dev, media, ar', 'warn');
      else this.deps.switchWorkspace(arg.toLowerCase());
    } else if (v === 'github') {
      this.print(`Opening GitHub popup for ${GITHUB.username}…`);
      this.deps.openGitHub();
    } else if (v === 'yt') {
      this.print(`Default track: ${MEDIA.youtube.title} (${MEDIA.youtube.url})`);
      this.deps.openPanel('vid');
    } else if (v === 'spotify') {
      this.print(`Playlist: ${MEDIA.spotify.url}`);
      this.deps.openPanel('sp');
    } else if (v === 'vr') {
      this.print('Entering Mobile VR Mode…');
      this.deps.openVR();
    } else if (v === 'luna') {
      if (!arg) {
        this.deps.openPanel('luna');
      } else {
        this.deps.sendLuna(arg);
      }
    } else if (v === 'arch') {
      this.print('Opening Remote Workstation (Arch Linux / Hyprland WebRTC + Sunshine/Moonlight)…');
      this.deps.openPanel('ps');
    } else {
      this.print(`Unknown command "${verb}". Type "help" for available workstation commands.`, 'warn');
    }
  }
}

const DEFAULT_CODE = `<!-- ARCXSTATION Live Sandbox -->
<style>
  body {
    margin: 0; height: 100vh; display: grid; place-items: center;
    background: #050a14; color: #00e5ff; font-family: system-ui, sans-serif;
  }
  .ring {
    width: 110px; height: 110px; border-radius: 50%;
    border: 4px solid rgba(0,229,255,.3); border-top-color: #00e5ff;
    animation: spin 2s linear infinite; box-shadow: 0 0 28px rgba(0,229,255,.35);
  }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
<div style="text-align:center">
  <div class="ring" style="margin:auto"></div>
  <h2 style="letter-spacing:.18em">ARCXSTATION</h2>
  <p style="color:#8cb2d8">Edit and click Run to update preview.</p>
</div>`;

export class CodeEditorPanel {
  constructor(panelEl, onToast) {
    this.el = panelEl;
    this.toast = onToast || (() => {});
    this.area = panelEl.querySelector('.ed-area');
    this.frame = panelEl.querySelector('.ed-preview');
    this.nameEl = panelEl.querySelector('.ed-name');
    this.metaEl = panelEl.querySelector('.ed-meta');

    const saved = readJSON(KEYS.editorBuf, null);
    this.area.value = saved?.code ?? DEFAULT_CODE;
    if (saved?.name) this.nameEl.value = saved.name;
    this.updateStats();
    this.area.addEventListener('input', () => this.updateStats());
  }

  updateStats() {
    const lines = this.area.value.split('\n').length;
    const chars = this.area.value.length;
    if (this.metaEl) this.metaEl.textContent = `${lines} lines · ${chars} chars`;
  }

  run() {
    // Runs inside sandboxed iframe (allow-scripts without allow-same-origin)
    this.frame.srcdoc = this.area.value;
    this.frame.hidden = false;
    this.toast('Sandbox preview updated');
  }

  save() {
    writeJSON(KEYS.editorBuf, { name: this.nameEl.value.trim() || 'sandbox.html', code: this.area.value, ts: Date.now() });
    this.toast('Snippet saved to local storage');
  }

  download() {
    const filename = (this.nameEl.value.trim() || 'sandbox.html').replace(/[^\w.-]/g, '_');
    const blob = new Blob([this.area.value], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.toast(`Downloaded ${filename}`);
  }

  togglePreview() {
    this.frame.hidden = !this.frame.hidden;
    if (!this.frame.hidden && !this.frame.srcdoc) this.run();
  }

  loadText(name, content) {
    this.nameEl.value = name;
    this.area.value = content;
    this.updateStats();
  }
}

export class FileManagerPanel {
  constructor(panelEl, onOpenInEditor, onToast) {
    this.el = panelEl;
    this.onOpenInEditor = onOpenInEditor;
    this.toast = onToast || (() => {});
    this.listEl = panelEl.querySelector('.fm-list');
    this.prevEl = panelEl.querySelector('.fm-preview');
    this.inputEl = panelEl.querySelector('.fm-input');
    this.files = [];

    this.inputEl.addEventListener('change', e => {
      this._ingest(Array.from(e.target.files || []));
      this.inputEl.value = '';
    });
  }

  async pick() {
    if (typeof window.showOpenFilePicker === 'function') {
      try {
        const handles = await window.showOpenFilePicker({ multiple: true });
        const loaded = [];
        for (const h of handles) loaded.push(await h.getFile());
        this._ingest(loaded);
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    this.inputEl.click();
  }

  _ingest(files) {
    if (!files.length) return;
    this.files = files;
    this.listEl.innerHTML = files.map((f, i) => `
      <button class="fm-item" data-fm-idx="${i}">
        <strong>${esc(f.name)}</strong>
        <span>${f.size < 1024 ? `${f.size} B` : f.size < 1048576 ? `${(f.size / 1024).toFixed(1)} KB` : `${(f.size / 1048576).toFixed(2)} MB`}</span>
      </button>`).join('');
    this.toast(`${files.length} file(s) opened locally (never uploaded)`);
    this.preview(0);
  }

  async preview(index) {
    const f = this.files[index];
    if (!f) return;
    this.prevEl.innerHTML = '';

    if (f.type.startsWith('image/')) {
      const url = URL.createObjectURL(f);
      this.prevEl.innerHTML = `<img src="${url}" alt="${esc(f.name)}" style="max-width:100%;max-height:240px;border-radius:10px">`;
    } else if (f.type.startsWith('video/')) {
      const url = URL.createObjectURL(f);
      this.prevEl.innerHTML = `<video src="${url}" controls playsinline style="max-width:100%;max-height:240px;border-radius:10px"></video>`;
    } else if (f.size <= 512 * 1024 && (f.type.startsWith('text/') || /\.(js|ts|json|md|html|css|py|sh|conf|ini|toml|yaml|yml|rs|kt|java)$/i.test(f.name))) {
      const txt = await f.text();
      this.prevEl.innerHTML = `
        <div class="fm-txt-actions">
          <span>${esc(f.name)}</span>
          <button data-fm-edit="${index}">Open in Editor</button>
        </div>
        <pre class="fm-pre">${esc(txt.slice(0, 8000))}</pre>`;
      const btn = this.prevEl.querySelector('[data-fm-edit]');
      if (btn) btn.onclick = () => this.onOpenInEditor(f.name, txt);
    } else {
      this.prevEl.innerHTML = `<div class="sub" style="padding:12px">Selected: <b>${esc(f.name)}</b> (${esc(f.type || 'binary')}) — preview unsupported for this file type.</div>`;
    }
  }
}
