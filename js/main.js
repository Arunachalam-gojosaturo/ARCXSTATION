/**
 * ARCXSTATION — Main Orchestrator
 * Connects optimized rendering, camera, MediaPipe hand tracking, gestures,
 * floating workspace panels, integrations (Spotify, YouTube, GitHub, LUNA,
 * Remote Arch/Hyprland Desktop, Terminal, Code Editor, File Manager, VR Mode),
 * and real-time performance telemetry.
 */
import * as THREE from 'three';
import { BRAND, MEDIA, WORKSPACES } from './config.js';
import { PerformanceMonitor } from './core/perf.js';
import { initBattery, getSystemSnapshot } from './core/system.js';
import {
  KEYS,
  loadSettings,
  saveSettings,
  writeJSON,
  readJSON,
  removeKey,
  loadBestScore,
  saveBestScore,
  loadLegacyLayoutIfNeeded
} from './core/storage.js';
import { playStartupChime, playTestBeep } from './core/audio.js';
import { SceneEngine, UP } from './engine/scene.js';
import { MotionController } from './engine/motion.js';
import { CameraPipeline } from './engine/camera.js';
import { SpaceEnvironment } from './engine/env.js';
import { Objects3DManager } from './engine/objects3d.js';
import { FxEngine } from './engine/fx.js';
import { VRModeController } from './engine/vr.js';
import { HandTracker } from './tracking/handTracker.js';
import { GestureEngine } from './tracking/gestures.js';
import { PanelManager } from './ui/panels.js';
import { RadialLauncher } from './ui/launcher.js';
import { GitHubModal } from './ui/githubModal.js';
import { YouTubePlayer, parseYouTubeId } from './integrations/youtube.js';
import { SpotifyPlayer } from './integrations/spotify.js';
import { LunaAssistant } from './integrations/luna.js';
import { RemoteDesktopClient } from './integrations/remoteDesktop.js';
import { loadWeather } from './integrations/weather.js';
import { MARKET_SYMS, INDIA_SYMS, loadStockChart, loadStockOverview } from './integrations/stocks.js';
import { WorkstationTerminal, CodeEditorPanel, FileManagerPanel } from './integrations/workspace.js';

const $ = s => document.querySelector(s);

const settings = loadSettings();
const persistSettings = () => saveSettings(settings);

if (settings.reducedMotion) document.body.classList.add('reduced-motion');

// DOM Elements
const camEl = $('#cam');
const envEl = $('#env');
const glEl = $('#gl');
const fxEl = $('#fx');
const handsEl = $('#hands');
const worldEl = $('#world');
const menuEl = $('#menu');
const flatBarEl = $('#flatBar');
const drawBarEl = $('#drawBar');
const gameBarEl = $('#gameBar');
const scoreEl = $('#score');
const minTrayEl = $('#minTray');
const wsBarEl = $('#wsBar');
const chipTEl = $('#chipT');
const dotEl = $('#dot');

let toastTimer = null;
function toast(msg, ms = 2400) {
  const el = $('#toast');
  el.textContent = msg;
  el.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.style.opacity = '0';
  }, ms);
}

// Performance Governor
const perf = new PerformanceMonitor((profile, reason) => {
  engine.applyProfile(profile);
  env.setStarCount(profile.stars);
  cameraPipe.applyProfile(profile);
  tracker.setMaxHz(Math.min(settings.inferMaxHz, profile.inferHz));
  if (reason === 'auto-downscale') toast(`Adaptive governor: stepped to ${profile.label} for smoother FPS`);
  else if (reason === 'auto-upscale') toast(`Adaptive governor: upgraded to ${profile.label}`);
});
perf.setMode(settings.perfProfile);

// Core Engines
const engine = new SceneEngine({
  glCanvas: glEl,
  worldEl,
  canvases2d: [
    { canvas: handsEl, ctx: handsEl.getContext('2d') },
    { canvas: envEl, ctx: envEl.getContext('2d') },
    { canvas: fxEl, ctx: fxEl.getContext('2d') }
  ],
  initialProfile: perf.getProfile()
});
const motion = new MotionController(engine.camera);
const cameraPipe = new CameraPipeline(camEl, perf);
const env = new SpaceEnvironment(envEl, engine, perf.getProfile().stars);
const objects3d = new Objects3DManager(engine);
const fx = new FxEngine(fxEl, engine);
const vr = new VRModeController(settings, persistSettings, toast);
const tracker = new HandTracker(camEl, perf);
tracker.setMaxHz(Math.min(settings.inferMaxHz, perf.getProfile().inferHz));
const launcher = new RadialLauncher($('#ring'));
const githubModal = new GitHubModal($('#ghModal'));

// Window / Panel Manager
const pm = new PanelManager(
  engine,
  minList => {
    if (!minList.length) {
      minTrayEl.hidden = true;
      minTrayEl.innerHTML = '';
      return;
    }
    minTrayEl.hidden = false;
    minTrayEl.innerHTML = minList
      .map(m => `<button data-act="restore" data-pid="${m.id}">↺ ${m.label}</button>`)
      .join('');
  },
  () => {
    layoutDirty = true;
  }
);

// ---------- Create ARCXSTATION Floating Panels ----------
const vidPanel = pm.create({
  id: 'vid',
  title: 'MEDIA // YOUTUBE',
  width: 760,
  dist: 1780,
  html: `
    <div class="scr">
      <iframe class="yt" title="YouTube Player" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>
      <div class="ytErr" hidden>
        <p class="ytErrTxt sub" style="color:#fff">Playback unavailable in embedded mode.</p>
        <a class="btn btn-pri ytExt" href="${MEDIA.youtube.url}" target="_blank" rel="noopener">Watch on YouTube ↗</a>
      </div>
    </div>
    <div class="yt-meta">
      <img class="ytArt" src="${MEDIA.youtube.thumbnail}" alt="${MEDIA.youtube.title}">
      <div class="yt-info">
        <div class="ytTitle">${MEDIA.youtube.title}</div>
        <div class="ytSub">${MEDIA.youtube.subtitle}</div>
      </div>
      <canvas class="ytViz" width="150" height="40"></canvas>
    </div>
    <div class="grab"></div>
    <div class="bar">
      <button data-act="back">−10s</button>
      <button data-act="play" class="playB btn-pri">▶ Play</button>
      <button data-act="fwd">+10s</button>
      <button data-act="mute" class="muteB">🔊 Mute</button>
      <button data-act="ytVizMic">Mic Pulse</button>
      <button data-act="flat" data-p="vid">👆 Touch</button>
      <a class="btn ytExt" href="${MEDIA.youtube.url}" target="_blank" rel="noopener">YouTube ↗</a>
    </div>`
});

const spPanel = pm.create({
  id: 'sp',
  title: 'MEDIA // SPOTIFY',
  width: 680,
  dist: 1360,
  hidden: true,
  html: `
    <div class="wbar" style="justify-content:space-between">
      <span class="sub spStatus">Idle</span>
      <div class="row">
        <button data-act="flat" data-p="sp">👆 Touch</button>
        <a class="btn" href="${MEDIA.spotify.url}" target="_blank" rel="noopener">Open in Spotify ↗</a>
      </div>
    </div>
    <div class="sp-wrap">
      <div class="spHost"></div>
      <div class="spOverlay spLoading" hidden>
        <div class="arc-spinner"></div>
        <p class="sub">Loading personal Spotify playlist…</p>
      </div>
      <div class="spOverlay spError" hidden>
        <p class="spErrTxt sub" style="color:#ff9cb0">Spotify unavailable.</p>
        <div class="row" style="justify-content:center">
          <button data-act="spRetry" class="btn-pri">Retry</button>
          <a class="btn" href="${MEDIA.spotify.url}" target="_blank" rel="noopener">Open Playlist ↗</a>
        </div>
      </div>
    </div>
    <div class="bar" style="margin-top:8px">
      <button data-act="spBack">−15s</button>
      <button data-act="spToggle" class="spPlay btn-pri">▶ Play</button>
      <button data-act="spFwd">+15s</button>
    </div>`
});

const lunaPanel = pm.create({
  id: 'luna',
  title: 'LUNA // AI ASSISTANT',
  width: 470,
  dist: 1360,
  html: `
    <div class="luna-status-row">
      <i class="luna-dot st-unconfigured"></i>
      <span class="luna-status">Backend Unconfigured</span>
      <button data-act="lunaCfg" style="margin-left:auto;min-height:30px;padding:0 10px;font-size:12px">⚙ Config</button>
      <button data-act="lunaClear" style="min-height:30px;padding:0 10px;font-size:12px">Clear</button>
    </div>
    <div class="luna-cfg" hidden>
      <input class="luna-endpoint" type="url" placeholder="LUNA Endpoint (https://... or wss://...)">
      <div class="row">
        <input class="luna-header" placeholder="Auth header (Authorization)" style="flex:1;min-width:120px">
        <input class="luna-token" type="password" placeholder="Session token (not saved)" style="flex:1;min-width:120px">
      </div>
      <div class="row">
        <input class="luna-wakeword" placeholder="Wake phrase (hey luna)" style="flex:1">
        <button data-act="lunaSaveCfg" class="btn-pri">Save</button>
      </div>
      <p class="sub" style="margin:0">Token stays strictly in RAM for this session. Configure your real LUNA server endpoint.</p>
    </div>
    <canvas class="luna-wave" width="420" height="52"></canvas>
    <div class="luna-log"></div>
    <div class="row">
      <input class="luna-input" placeholder="Message LUNA…" style="flex:1;min-width:140px">
      <button data-act="lunaSend" class="btn-pri">Send</button>
      <button data-act="lunaMic" class="luna-mic" title="Voice input">🎙</button>
      <button data-act="lunaWake" class="luna-wake" title="Toggle wake word">◎</button>
      <button data-act="lunaMute" title="Stop speech">■</button>
    </div>`
});

const sysmonPanel = pm.create({
  id: 'sysmon',
  title: 'SYSTEM // TELEMETRY',
  width: 440,
  dist: 1360,
  html: `
    <div class="sys-grid">
      <div class="sys-kpi cam"><b id="kpiCam">0</b><span>Camera FPS</span></div>
      <div class="sys-kpi infer"><b id="kpiInf">0</b><span>AI Infer FPS</span></div>
      <div class="sys-kpi"><b id="kpiRen">0</b><span>Render FPS</span></div>
    </div>
    <canvas id="fpsSpark" width="400" height="76"></canvas>
    <div class="sys-rows" id="sysRows"></div>`
});

const termPanel = pm.create({
  id: 'term',
  title: 'CONSOLE // TERMINAL',
  width: 600,
  dist: 1320,
  hidden: true,
  html: `
    <div class="term-out"></div>
    <div class="row">
      <input class="term-in" placeholder="Type command (help, status, fps, open sp…)" autocomplete="off" autocapitalize="off" style="flex:1;font-family:var(--font-mono)">
      <button data-act="termExec" class="btn-pri">Run</button>
    </div>`
});

const editorPanel = pm.create({
  id: 'editor',
  title: 'DEV // CODE EDITOR',
  width: 660,
  dist: 1380,
  hidden: true,
  html: `
    <div class="row" style="margin-bottom:8px">
      <input class="ed-name" value="sandbox.html" style="flex:1;font-family:var(--font-mono)">
      <button data-act="edRun" class="btn-pri">▶ Run</button>
      <button data-act="edToggle">Preview</button>
      <button data-act="edSave">Save</button>
      <button data-act="edDl">Download</button>
    </div>
    <textarea class="ed-area" spellcheck="false"></textarea>
    <div class="sub ed-meta" style="margin-top:4px;font-family:var(--font-mono)"></div>
    <iframe class="ed-preview" title="Sandboxed Code Preview" sandbox="allow-scripts" hidden></iframe>`
});

const filesPanel = pm.create({
  id: 'files',
  title: 'WORKSPACE // FILES',
  width: 520,
  dist: 1320,
  hidden: true,
  html: `
    <div class="row">
      <button data-act="fmPick" class="btn-pri">Open Local File(s)</button>
      <span class="sub">Files stay locally on device — never uploaded.</span>
    </div>
    <input class="fm-input" type="file" multiple hidden>
    <div class="fm-list"></div>
    <div class="fm-preview"><div class="sub" style="padding:10px">No file selected yet.</div></div>`
});

const webPanel = pm.create({
  id: 'web',
  title: 'WORKSPACE // BROWSER',
  width: 720,
  dist: 1360,
  hidden: true,
  html: `
    <div class="wbar">
      <button data-act="wBack">Back</button>
      <button data-act="wReload">Reload</button>
      <a class="btn wOpen" target="_blank" rel="noopener">Open Externally ↗</a>
      <button data-act="flat" data-p="web">👆 Touch</button>
    </div>
    <div class="wbox">
      <iframe class="wf" title="In-App Browser" referrerpolicy="no-referrer"></iframe>
      <div class="wtip">Site blank? It blocks iframe embedding. Use "Open Externally ↗".</div>
    </div>
    <div class="wlinks">
      ${[
        ['Wikipedia', 'https://en.m.wikipedia.org/wiki/Virtual_reality'],
        ['OpenStreetMap', 'https://www.openstreetmap.org/export/embed.html'],
        ['Hacker News', 'https://news.ycombinator.com/'],
        ['Example', 'https://example.com/']
      ].map(([n, u]) => `<button data-act="wGo" data-u="${u}">${n}</button>`).join('')}
    </div>`
});

const KROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const kbPanel = pm.create({
  id: 'kb',
  title: 'INPUT // KEYBOARD',
  width: 740,
  dist: 1340,
  hidden: true,
  html: `
    <div class="kout"><span class="ktext"></span><i class="kcar"></i></div>
    ${KROWS.map(r => `<div class="krow">${[...r].map(c => `<button class="key" data-act="key" data-k="${c}">${c}</button>`).join('')}</div>`).join('')}
    <div class="krow">
      <button class="key" data-act="key" data-k=".">.</button>
      <button class="key" data-act="key" data-k="/">/</button>
      <button class="key wide" data-act="key" data-k=" ">space</button>
      <button class="key" data-act="key" data-k="-">-</button>
      <button class="key" data-act="bksp">⌫</button>
    </div>
    <div class="krow">
      <button data-act="kClear">Clear</button>
      <button data-act="kGo" class="btn-pri">Browse / Search</button>
      <button data-act="kYT">Play YT</button>
      <button data-act="kStock">Stock Chart</button>
      <button data-act="kLuna">Send to LUNA</button>
    </div>`
});

const psPanel = pm.create({
  id: 'ps',
  title: 'REMOTE // ARCH LINUX & HYPRLAND',
  width: 860,
  dist: 1700,
  hidden: true,
  html: `
    <div class="wbar" style="justify-content:space-between">
      <span class="sub psStats" style="font-family:var(--font-mono)">Disconnected</span>
      <div class="row">
        <button data-act="psCode">Pair Code</button>
        <button data-act="psReconnect">Reconnect</button>
        <button data-act="gameMode" class="gmB">⚡ Game Mode</button>
        <button data-act="psUnmute" class="psSnd">🔊 Sound</button>
      </div>
    </div>
    <div class="scr"><canvas class="castC" width="1280" height="720"></canvas></div>
    <p class="sub psSt" style="margin:8px 4px 0">Private LAN / Tailscale only: open <b>cast.html</b> on your Arch Linux (Hyprland) machine and enter the 4-digit pairing code.</p>
    <div class="ml-box">
      <div class="row" style="justify-content:space-between">
        <b style="font-size:12px;color:#d6ccff">Sunshine + Moonlight (Recommended for 60+ FPS KB/Mouse)</b>
        <span class="sub">Never expose ports to public internet</span>
      </div>
      <div class="row">
        <input class="mlHost" placeholder="Arch LAN / Tailscale IP (e.g. 100.x.x.x)" style="flex:1;min-width:170px">
        <input class="mlPort" placeholder="47989" style="width:90px">
        <button data-act="mlSave">Save</button>
        <a class="btn btn-pri mlOpen disabled" href="https://moonlight-stream.org/" target="_blank" rel="noopener">Launch Moonlight ↗</a>
      </div>
    </div>`
});

const stocksPanel = pm.create({
  id: 'stocks',
  title: 'MARKETS // TRADINGVIEW',
  width: 740,
  dist: 1380,
  hidden: true,
  html: `
    <div class="wbar">
      <b class="stTitle" style="margin-right:auto;padding-left:6px">Markets</b>
      <button data-act="stOverview">Overview</button>
    </div>
    <div class="wbox" style="height:360px;background:#131722"><iframe class="stf" title="TradingView Widget" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
    <div class="wlinks">${MARKET_SYMS.map(([n, s]) => `<button data-act="stSym" data-s="${s}" data-n="${n}">${n}</button>`).join('')}</div>
    <p class="sub" style="margin:8px 4px 2px">Indian exchanges (NSE/BSE) open directly in TradingView:</p>
    <div class="wlinks">${INDIA_SYMS.map(([n, s]) => `<a class="btn" target="_blank" rel="noopener" href="https://www.tradingview.com/chart/?symbol=${encodeURIComponent(s)}">${n} ↗</a>`).join('')}</div>`
});

const infoPanel = pm.create({
  id: 'info',
  title: 'GESTURES // GUIDE',
  width: 390,
  dist: 1320,
  hidden: true,
  cls: 'info',
  html: `
    <p><b>Point index finger</b> — move cursor &amp; dwell to click</p>
    <p><b>Pinch thumb + index</b> — select, click, or hold-drag panel/3D</p>
    <p><b>Two-hand pinch</b> — pull apart to scale selected window</p>
    <p><b>Open palm (hold)</b> — open app ring (or pause tracking)</p>
    <p><b>Swipe left / right</b> — switch workspaces</p>
    <p><b>Fist</b> — close launcher/menu or minimize focused panel</p>
    <p><b>Double-pinch panel</b> — bring forward / send back</p>`
});

const clockPanel = pm.create({
  id: 'clock',
  width: 310,
  dist: 1320,
  html: `<div class="clk"><b class="t">--:--</b><span class="d"></span></div>`
});

const wxPanel = pm.create({
  id: 'wx',
  width: 360,
  dist: 1340,
  html: `<div class="wx">
    <div class="wxTop"><b class="wxT">--°</b><span class="wxI">⛅</span></div>
    <div class="wxC">Tap refresh for weather</div>
    <div class="sub wxL"></div>
    <div class="hrs wxH"></div>
  </div>`
});

// ---------- Instantiate Integration Controllers ----------
const ytPlayer = new YouTubePlayer(vidPanel.element, toast);
const spPlayer = new SpotifyPlayer(spPanel.element, toast);
const luna = new LunaAssistant(lunaPanel.element, settings, persistSettings, toast);
const remote = new RemoteDesktopClient(psPanel.element, settings, persistSettings, toast);
const editor = new CodeEditorPanel(editorPanel.element, toast);
const files = new FileManagerPanel(
  filesPanel.element,
  (name, content) => {
    editor.loadText(name, content);
    pm.front('editor');
    toast(`Loaded ${name} into Code Editor`);
  },
  toast
);
const terminal = new WorkstationTerminal(termPanel.element, {
  perf,
  engine,
  camera: cameraPipe,
  tracker,
  openPanel: id => pm.front(id),
  switchWorkspace: id => switchWorkspace(id),
  openGitHub: () => githubModal.open(),
  openVR: () => vr.enter(),
  sendLuna: msg => {
    pm.front('luna');
    luna.send(msg);
  }
});

// ---------- Workspace Bar ----------
let activeWs = 'command';
function renderWsBar() {
  wsBarEl.innerHTML = WORKSPACES.map(
    ws => `<button data-act="ws" data-ws="${ws.id}" class="${ws.id === activeWs ? 'sel' : ''}">${ws.icon} ${ws.label}</button>`
  ).join('');
}
function switchWorkspace(id) {
  const found = WORKSPACES.find(w => w.id === id);
  if (!found) return;
  activeWs = found.id;
  pm.applyWorkspace(activeWs);
  renderWsBar();
  toast(`Workspace: ${found.label}`);
}
function stepWorkspace(delta) {
  const idx = WORKSPACES.findIndex(w => w.id === activeWs);
  const next = WORKSPACES[(idx + delta + WORKSPACES.length) % WORKSPACES.length];
  switchWorkspace(next.id);
}
renderWsBar();

// ---------- World & Mode State ----------
let world = settings.world || 'room';
let mode = 'ui'; // ui | draw | game
let pend = null;
let lastPinch = { o: null, t: 0 };
let playTimer = null;
let kText = '';
const webHist = [];
let homeYaw = 0;
let layoutDirty = false;

function setWorld(w) {
  world = w === 'space' ? 'space' : 'room';
  settings.world = world;
  persistSettings();
  camEl.style.opacity = world === 'room' ? '1' : '0';
  envEl.style.display = world === 'space' ? 'block' : 'none';
  env.active = world === 'space';
  $('#bRoom').classList.toggle('sel', world === 'room');
  $('#bSpace').classList.toggle('sel', world === 'space');
  layoutDirty = true;
}

function setMode(m) {
  if (mode === 'game' && m !== 'game') {
    const finalScore = fx.endGame();
    if (finalScore >= 0) {
      const best = saveBestScore(finalScore);
      toast(`Pop Lab finished: ${finalScore} popped · Best ${best}`);
    }
  }
  mode = m;
  drawBarEl.hidden = m !== 'draw';
  gameBarEl.hidden = m !== 'game';
  menuEl.hidden = true;
}

function toggleMenu(v) {
  menuEl.hidden = v === undefined ? !menuEl.hidden : !v;
}

function openWeb(rawUrl, push = true) {
  let u = (rawUrl || '').trim();
  if (!u) return;
  if (!/^https?:\/\//i.test(u)) {
    u = /\.[a-z]{2,}(\/|$)/i.test(u) && !/\s/.test(u)
      ? `https://${u}`
      : `https://en.m.wikipedia.org/w/index.php?search=${encodeURIComponent(u)}`;
  }
  if (push) webHist.push(u);
  pm.query('web', '.wf').src = u;
  pm.query('web', '.wOpen').href = u;
  if (webPanel.element.hidden) pm.front('web');
  toast('Loading… if blocked by site, tap Open Externally');
}

function tickClock() {
  const d = new Date();
  pm.query('clock', '.t').textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  pm.query('clock', '.d').textContent = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

function updateSysMonitorUI() {
  const kCam = $('#kpiCam');
  const kInf = $('#kpiInf');
  const kRen = $('#kpiRen');
  if (!kCam || sysmonPanel.element.hidden) return;

  kCam.textContent = perf.camFps;
  kInf.textContent = perf.inferFps;
  kRen.textContent = perf.renderFps;
  perf.drawSparkline($('#fpsSpark'));

  const sys = getSystemSnapshot(engine.gl);
  const rows = [
    ['Profile', `${perf.mode.toUpperCase()} → ${perf.activeTier.toUpperCase()}`],
    ['Frame Time', `${perf.avgFrameMs} ms (${perf.avgInferMs} ms AI)`],
    ['Camera', `${cameraPipe.status} · ${cameraPipe.getResolutionLabel()}`],
    ['Tracking', `${tracker.status} · ${tracker.delegate} · ${Math.round(gestures.confidence * 100)}%`],
    ['Gesture', gestures.activeGesture],
    ['CPU', sys.cores],
    ['RAM Hint', sys.deviceMemory],
    ['JS Heap', sys.jsHeap ? `${sys.jsHeap.usedMb} / ${sys.jsHeap.limitMb} MB` : 'Unavailable'],
    ['GPU', sys.gpu],
    ['Battery', sys.battery.label],
    ['Network', `${sys.network.online ? sys.network.type : 'Offline'}${sys.network.rtt ? ` · ${sys.network.rtt}` : ''}`],
    ['Runtime', sys.isCapacitor ? 'Android (Capacitor)' : 'Web Browser']
  ];
  $('#sysRows').innerHTML = rows.map(([k, v]) => `<div class="sys-row"><span>${k}</span><b>${v}</b></div>`).join('');
}

// ---------- Gesture Engine ----------
const gestures = new GestureEngine({
  canvas: handsEl,
  videoEl: camEl,
  engine,
  settings,
  callbacks: {
    pickElement: (x, y) => {
      const el = document.elementFromPoint(x, y);
      const b = el ? el.closest('[data-act]') : null;
      if (b && mode !== 'ui' && !b.closest('#hud')) return null;
      return b;
    },
    panelAt: (x, y) => pm.panelAt(x, y),
    onAimPanel: p => pm.setAimed(p),
    onDwellClick: el => runAction(el),
    onPinchStart: (x, y, size, hoverEl) => {
      if (hoverEl) {
        runAction(hoverEl);
        return;
      }
      if (mode === 'draw') {
        const panel = pm.panelAt(x, y);
        fx.beginStroke(panel, x, y, size);
        return;
      }
      if (mode !== 'ui') return;
      const obj = objects3d.hitTest(x, y);
      if (obj) {
        pm.startDrag('obj', obj, x, y);
        return;
      }
      const panel = pm.panelAt(x, y);
      const now = performance.now();
      if (panel && lastPinch.o === panel && now - lastPinch.t < 450) {
        clearTimeout(playTimer);
        lastPinch = { o: null, t: 0 };
        pm.focusToggle(panel, toast);
        return;
      }
      if (panel) {
        pend = { o: panel, x, y, t: now, video: panel === vidPanel };
        lastPinch = { o: panel, t: now };
      }
    },
    onPinchMove: (x, y, size) => {
      if (pend && !pm.drag && (Math.hypot(x - pend.x, y - pend.y) > 18 || performance.now() - pend.t > 240)) {
        pm.startDrag('panel', pend.o, pend.x, pend.y);
      }
      if (fx.activeStroke) fx.extendStroke(x, y, size);
      if (pm.drag) pm.dragTo(x, y);
    },
    onTwoHandScale: span => pm.twoHandScale(span),
    onPinchEnd: () => {
      if (pend && !pm.drag && pend.video && performance.now() - pend.t < 350) {
        playTimer = setTimeout(() => ytPlayer.togglePlay(), 380);
      }
      pend = null;
      fx.endStroke();
      pm.endDrag();
    },
    onOpenPalm: (x, y) => {
      if (settings.openPalmAction === 'pause') {
        const next = !tracker.paused;
        tracker.setPaused(next);
        $('#bPauseTrack').textContent = next ? 'Resume Tracking' : 'Pause Tracking';
        toast(next ? 'Hand tracking paused (open palm)' : 'Hand tracking resumed');
      } else if (!launcher.open) {
        launcher.show(x, y);
      }
    },
    onPalmMove: (x, y) => {
      launcher.move(x, y, 0.35);
      launcher.keep = 2.6;
    },
    onPalmLost: dt => launcher.decay(dt),
    onFist: hasOverlay => {
      if (hasOverlay) {
        launcher.hide();
        toggleMenu(false);
      } else if (pm.lastFocused && pm.lastFocused !== vidPanel) {
        pm.minimize(pm.lastFocused.userData.id);
        toast('Panel minimized (fist gesture)');
      }
    },
    onSwipe: dir => stepWorkspace(dir),
    onNoHands: dt => {
      launcher.decay(dt);
      pm.setAimed(null);
    }
  }
});

// ---------- Snapshot Capture ----------
function captureSnapshot() {
  const DPR = Math.min(window.devicePixelRatio || 1, 1.5);
  const c = document.createElement('canvas');
  c.width = engine.W * DPR;
  c.height = engine.H * DPR;
  const ctx = c.getContext('2d');
  ctx.scale(DPR, DPR);

  if (world === 'room' && camEl.videoWidth) {
    const vw = camEl.videoWidth;
    const vh = camEl.videoHeight;
    const s = Math.max(engine.W / vw, engine.H / vh);
    ctx.drawImage(camEl, (engine.W - vw * s) * 0.5, (engine.H - vh * s) * 0.5, vw * s, vh * s);
  } else {
    ctx.drawImage(envEl, 0, 0, engine.W, engine.H);
  }

  for (const o of pm.panels) {
    if (o.element.hidden) continue;
    const w = o.element.offsetWidth * 0.5;
    const h = o.element.offsetHeight * 0.5;
    const qd = [[-w, h], [w, h], [w, -h], [-w, -h]].map(([a, b]) =>
      engine.scrOf(o.localToWorld(new THREE.Vector3(a, b, 0)), [0, 0, 0])
    );
    if (qd.some(p => p[2] > 1 || !Number.isFinite(p[0]))) continue;
    ctx.beginPath();
    qd.forEach((p, idx) => (idx ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.fillStyle = 'rgba(7,13,24,0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,229,255,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const cx = qd.reduce((a, p) => a + p[0], 0) * 0.25;
    const cy = qd.reduce((a, p) => a + p[1], 0) * 0.25;
    ctx.fillStyle = '#ecf6ff';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(o.userData.label, cx, cy);
  }

  engine.gl.render(engine.glScene, engine.camera);
  ctx.drawImage(glEl, 0, 0, engine.W, engine.H);
  ctx.drawImage(fxEl, 0, 0, engine.W, engine.H);
  ctx.drawImage(handsEl, 0, 0, engine.W, engine.H);

  ctx.fillStyle = 'rgba(4,10,20,0.75)';
  ctx.fillRect(engine.W - 156, engine.H - 40, 144, 28);
  ctx.fillStyle = '#00e5ff';
  ctx.font = '700 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(BRAND.name, engine.W - 84, engine.H - 22);

  const url = c.toDataURL('image/jpeg', 0.9);
  $('#shotImg').src = url;
  $('#shot').hidden = false;
  launcher.hide();
  toggleMenu(false);

  $('#shareB').onclick = async () => {
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], 'arcxstation.jpg', { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: BRAND.name });
      } else {
        toast('Long-press the picture to save it');
      }
    } catch {}
  };
}

// ---------- Actions Map (Every button does real work) ----------
const actions = {
  menu: () => toggleMenu(),
  close: () => toggleMenu(false),
  ringToggle: () => {
    if (launcher.open) launcher.hide();
    else launcher.show(engine.W * 0.5, engine.H * 0.5);
  },
  ringClose: () => launcher.hide(),
  ws: el => switchWorkspace(el.dataset.ws),

  // Panels
  ytHere: () => { pm.front('vid'); toggleMenu(false); },
  spotify: () => { spPlayer.init(); pm.front('sp'); toggleMenu(false); },
  lunaHere: () => { pm.front('luna'); toggleMenu(false); },
  sysmonHere: () => { pm.front('sysmon'); updateSysMonitorUI(); toggleMenu(false); },
  termHere: () => { pm.front('term'); toggleMenu(false); },
  editorHere: () => { pm.front('editor'); toggleMenu(false); },
  filesHere: () => { pm.front('files'); toggleMenu(false); },
  webHere: () => {
    if (!webHist.length) openWeb('https://en.m.wikipedia.org/wiki/Virtual_reality');
    else pm.front('web');
    toggleMenu(false);
  },
  kb: () => { pm.front('kb', -0.1); toggleMenu(false); },
  psHere: () => { pm.front('ps'); toggleMenu(false); },
  stHere: () => {
    if (!pm.query('stocks', '.stf').src) loadStockOverview(stocksPanel.element);
    pm.front('stocks');
    toggleMenu(false);
  },
  github: () => { toggleMenu(false); githubModal.open(); },
  vrOpen: () => { toggleMenu(false); vr.enter(); },

  // Window controls
  pBig: el => pm.resize(el.closest('.panel')._obj, 0.85),
  pSmall: el => pm.resize(el.closest('.panel')._obj, 1.18),
  pMin: el => pm.minimize(el.dataset.pid),
  pClose: el => {
    const id = el.dataset.pid;
    if (id === 'sp') spPlayer.pauseIfPlaying();
    pm.close(id);
  },
  restore: el => pm.restore(el.dataset.pid),
  flat: el => pm.flatOn(pm.get(el.dataset.p), flatBarEl),
  flatOff: () => pm.flatOff(flatBarEl),

  // YouTube
  play: () => ytPlayer.togglePlay(),
  back: () => ytPlayer.seekBy(-10),
  fwd: () => ytPlayer.seekBy(10),
  mute: () => ytPlayer.toggleMute(),
  ytVizMic: () => ytPlayer.toggleMicReactive(),
  load: () => {
    const id = parseYouTubeId($('#url').value);
    if (!id) return toast('Enter a valid YouTube URL or 11-character video ID');
    ytPlayer.load(id);
    pm.front('vid');
    toggleMenu(false);
    layoutDirty = true;
  },

  // Spotify
  spToggle: () => spPlayer.togglePlay(),
  spBack: () => spPlayer.seekBy(-15),
  spFwd: () => spPlayer.seekBy(15),
  spRetry: () => spPlayer.retry(),

  // LUNA AI
  lunaCfg: () => luna.toggleConfig(),
  lunaSaveCfg: () => luna.saveConfig(),
  lunaClear: () => luna.clearMemory(),
  lunaSend: () => luna.send(),
  lunaMic: () => luna.toggleVoiceInput(),
  lunaWake: () => luna.toggleWakeWord(),
  lunaMute: () => luna.stopSpeaking(),

  // Terminal / Editor / Files
  termExec: () => {
    const inp = pm.query('term', '.term-in');
    terminal.exec(inp.value);
    inp.value = '';
  },
  edRun: () => editor.run(),
  edToggle: () => editor.togglePreview(),
  edSave: () => editor.save(),
  edDl: () => editor.download(),
  fmPick: () => files.pick(),

  // Browser & Keyboard
  wGo: el => openWeb(el.dataset.u),
  wOpenUrl: () => {
    const v = $('#wurl').value.trim();
    if (!v) return toast('Type a URL or search term');
    openWeb(v);
    toggleMenu(false);
  },
  wBack: () => {
    if (webHist.length > 1) {
      webHist.pop();
      openWeb(webHist[webHist.length - 1], false);
    } else toast('No previous page');
  },
  wReload: () => {
    const f = pm.query('web', '.wf');
    if (f.src) f.src = f.src;
  },
  key: el => { kText += el.dataset.k; pm.query('kb', '.ktext').textContent = kText; },
  bksp: () => { kText = kText.slice(0, -1); pm.query('kb', '.ktext').textContent = kText; },
  kClear: () => { kText = ''; pm.query('kb', '.ktext').textContent = ''; },
  kGo: () => { if (kText.trim()) openWeb(kText.trim()); },
  kYT: () => {
    const id = parseYouTubeId(kText);
    if (!id) return toast('Enter a YouTube link or ID first');
    ytPlayer.load(id);
    pm.front('vid');
  },
  kStock: () => {
    const s = kText.trim().toUpperCase().replace(/\s+/g, '');
    if (!s) return toast('Type a ticker symbol like AAPL or BTCUSD');
    loadStockChart(stocksPanel.element, s, s);
    pm.front('stocks');
  },
  kLuna: () => {
    if (!kText.trim()) return;
    pm.front('luna');
    luna.send(kText.trim());
    kText = '';
    pm.query('kb', '.ktext').textContent = '';
  },

  // Remote Desktop
  psCode: () => { toggleMenu(true); $('#castCode').focus(); },
  castGo: () => {
    remote.connect($('#castCode').value);
    pm.front('ps');
    toggleMenu(false);
  },
  psReconnect: () => remote.reconnect(),
  psUnmute: () => { if (!remote.enableSound()) toast('Connect a remote stream first'); },
  mlSave: () => remote.saveMoonlightConfig(),
  gameMode: el => {
    const next = !tracker.paused;
    tracker.setPaused(next);
    el.textContent = next ? '⚡ Game Mode: ON' : '⚡ Game Mode';
    $('#bPauseTrack').textContent = next ? 'Resume Tracking' : 'Pause Tracking';
    toast(next ? 'Hand tracking paused to maximize streaming FPS' : 'Hand tracking resumed');
  },

  // Stocks
  stSym: el => loadStockChart(stocksPanel.element, el.dataset.s, el.dataset.n),
  stOverview: () => loadStockOverview(stocksPanel.element),

  // Performance & Calibration
  perfTier: el => {
    const t = el.dataset.tier;
    settings.perfProfile = t;
    persistSettings();
    perf.setMode(t);
    syncPerfButtons();
    toast(`Performance profile: ${t.toUpperCase()}`);
  },
  skel: el => {
    settings.showSkel = !settings.showSkel;
    persistSettings();
    el.textContent = settings.showSkel ? 'Hide Hands' : 'Show Hands';
  },
  swapLR: () => {
    settings.swapLR = !settings.swapLR;
    persistSettings();
    toast('Hand L/R labels swapped');
  },
  pointerHand: el => {
    settings.pointerHand = settings.pointerHand === 'R' ? 'L' : 'R';
    persistSettings();
    el.textContent = `Pointer: ${settings.pointerHand}`;
  },
  reducedMotion: el => {
    settings.reducedMotion = !settings.reducedMotion;
    persistSettings();
    document.body.classList.toggle('reduced-motion', settings.reducedMotion);
    el.textContent = settings.reducedMotion ? 'Motion: Reduced' : 'Motion: Full';
  },

  // Environment / AR Lab
  room: () => setWorld('room'),
  space: () => setWorld('space'),
  worldT: () => setWorld(world === 'room' ? 'space' : 'room'),
  draw: () => { setMode('draw'); toast('Pinch and move to draw in 3D space'); },
  game: () => { setMode('game'); fx.startGame(toast); },
  obj: () => {
    const { name } = objects3d.add();
    toggleMenu(false);
    toast(`${name} added — pinch & hold to rotate`);
    layoutDirty = true;
  },
  clearObj: () => { objects3d.clear(); layoutDirty = true; toast('3D objects removed'); },
  col: el => {
    fx.penColor = el.dataset.c;
    document.querySelectorAll('.sw').forEach(b => b.classList.toggle('sel', b === el));
  },
  penMode: el => {
    fx.penLine = !fx.penLine;
    el.textContent = fx.penLine ? '／ Line' : '✎ Free';
  },
  undo: () => fx.undo(),
  clearDraw: () => { fx.clearStrokes(); layoutDirty = true; toast('Drawings cleared'); },
  keepDraw: el => {
    settings.keepDraw = !settings.keepDraw;
    persistSettings();
    el.textContent = `Keep Drawings: ${settings.keepDraw ? 'On' : 'Off'}`;
    layoutDirty = true;
  },
  exitMode: () => setMode('ui'),

  // Utilities
  recenter: () => {
    pm.applyWorkspace(activeWs);
    objects3d.recenter();
    toast('Workspace recentered');
  },
  wx: el => {
    wxPanel.element.hidden = !wxPanel.element.hidden;
    el.textContent = wxPanel.element.hidden ? 'Show Weather' : 'Hide Weather';
    layoutDirty = true;
  },
  snap: () => captureSnapshot(),
  shotClose: () => { $('#shot').hidden = true; },
  sound: () => {
    if (!psPanel.element.hidden && remote.enableSound()) return toast('Remote stream audio enabled');
    ytPlayer.toggleMute();
    toast('Tap inside the YouTube player once if audio is muted by browser policy');
  },
  beep: () => {
    if (playTestBeep()) toast('Test tone played — audio subsystem working');
    else toast('Audio playback blocked — tap screen directly');
  },
  resetLayout: () => {
    removeKey(KEYS.layout);
    pm.applyWorkspace(activeWs);
    toast('Layout reset to default');
  }
};

function runAction(btn) {
  btn.classList.add('flash');
  setTimeout(() => btn.classList.remove('flash'), 160);
  const inRing = !!btn.closest('#ring');
  const fn = actions[btn.dataset.act];
  if (fn) fn(btn);
  if (inRing) launcher.hide();
}

function syncPerfButtons() {
  $('#pfAuto').classList.toggle('sel', settings.perfProfile === 'auto');
  $('#pfLow').classList.toggle('sel', settings.perfProfile === 'low');
  $('#pfBal').classList.toggle('sel', settings.perfProfile === 'balanced');
  $('#pfHigh').classList.toggle('sel', settings.perfProfile === 'high');
}

// ---------- Wire Global Events ----------
document.addEventListener('click', e => {
  const ghBtn = e.target.closest('[data-gh]');
  if (ghBtn) {
    if (ghBtn.dataset.gh === 'close') githubModal.close();
    else if (ghBtn.dataset.gh === 'refresh') githubModal.load(true);
    return;
  }
  const fmBtn = e.target.closest('[data-fm-idx]');
  if (fmBtn) {
    files.preview(Number(fmBtn.dataset.fmIdx));
    return;
  }
  const b = e.target.closest('[data-act]');
  if (b) runAction(b);
});

$('#ghModal').addEventListener('click', e => {
  if (e.target === $('#ghModal')) githubModal.close();
});

// Enter key support on Terminal / LUNA / URL inputs
pm.query('term', '.term-in').addEventListener('keydown', e => {
  if (e.key === 'Enter') actions.termExec();
});
pm.query('luna', '.luna-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') luna.send();
});

// Calibration controls
function bindRange(id, labelId, fmt, onChange) {
  const el = $(id);
  const lb = $(labelId);
  const apply = () => {
    const v = Number(el.value);
    lb.textContent = fmt(v);
    onChange(v);
  };
  el.addEventListener('input', apply);
}

$('#rngInferHz').value = settings.inferMaxHz;
$('#valInferHz').textContent = `${settings.inferMaxHz} Hz`;
bindRange('#rngInferHz', '#valInferHz', v => `${v} Hz`, v => {
  settings.inferMaxHz = v;
  tracker.setMaxHz(v);
  persistSettings();
});

$('#rngPinch').value = settings.pinchEnter;
$('#valPinch').textContent = Number(settings.pinchEnter).toFixed(2);
bindRange('#rngPinch', '#valPinch', v => v.toFixed(2), v => {
  settings.pinchEnter = v;
  settings.pinchExit = +(v + 0.16).toFixed(2);
  persistSettings();
});

$('#rngDwell').value = settings.dwellTime;
$('#valDwell').textContent = `${Number(settings.dwellTime).toFixed(2)} s`;
bindRange('#rngDwell', '#valDwell', v => `${v.toFixed(2)} s`, v => {
  settings.dwellTime = v;
  persistSettings();
});

$('#rngConf').value = settings.minDetectConf;
$('#valConf').textContent = Number(settings.minDetectConf).toFixed(2);
bindRange('#rngConf', '#valConf', v => v.toFixed(2), v => {
  settings.minDetectConf = v;
  settings.minTrackConf = v;
  tracker.updateConfidence(v, v);
  persistSettings();
});

$('#rngSwipe').value = settings.swipeVelocity;
$('#valSwipe').textContent = settings.swipeVelocity;
bindRange('#rngSwipe', '#valSwipe', v => String(v), v => {
  settings.swipeVelocity = v;
  persistSettings();
});

$('#selPalm').value = settings.openPalmAction;
$('#selPalm').addEventListener('change', e => {
  settings.openPalmAction = e.target.value;
  persistSettings();
});

$('#bSkel').textContent = settings.showSkel ? 'Hide Hands' : 'Show Hands';
$('#bPtrHand').textContent = `Pointer: ${settings.pointerHand}`;
$('#bRedMot').textContent = settings.reducedMotion ? 'Motion: Reduced' : 'Motion: Full';
$('#bKeep').textContent = `Keep Drawings: ${settings.keepDraw ? 'On' : 'Off'}`;
syncPerfButtons();

// Touch / Pointer drag & Pop Lab fallback
let touchDrag = false;
let touchTip = null;
document.addEventListener('dblclick', e => {
  if (e.target.closest('[data-act],input,textarea,iframe,select,#menu,#ghModal')) return;
  const p = e.target.closest('.panel');
  if (p && p._obj) pm.focusToggle(p._obj, toast);
});
document.addEventListener('pointerdown', e => {
  if (mode === 'game') {
    touchTip = [e.clientX, e.clientY];
    return;
  }
  if (e.target.closest('[data-act],input,textarea,iframe,select,#menu,.tbar,#ghModal,#wsBar,#vrOverlay,.hud-bottom,.hud-top')) return;
  const p = e.target.closest('.panel');
  if (p && p._obj) pm.startDrag('panel', p._obj, e.clientX, e.clientY);
  else {
    const obj = objects3d.hitTest(e.clientX, e.clientY);
    if (!obj) return;
    pm.startDrag('obj', obj, e.clientX, e.clientY);
  }
  touchDrag = true;
});
document.addEventListener('pointermove', e => {
  if (mode === 'game' && touchTip) touchTip = [e.clientX, e.clientY];
  if (pm.drag && touchDrag) pm.dragTo(e.clientX, e.clientY);
});
document.addEventListener('pointerup', () => {
  touchTip = null;
  if (touchDrag) {
    pm.endDrag();
    touchDrag = false;
  }
});

window.addEventListener('resize', () => engine.resize());

// Network status updates for LUNA
window.addEventListener('online', () => { luna.refreshConnectionState(); toast('Back online'); });
window.addEventListener('offline', () => { luna.refreshConnectionState(); toast('Offline mode'); });

// ---------- Layout Persistence (Dirty-checked!) ----------
const yawOf = v => Math.atan2(-v.x, -v.z);
const rel = v => v.clone().applyAxisAngle(UP, -homeYaw).toArray().map(n => Math.round(n));
const abs = a => new THREE.Vector3().fromArray(a).applyAxisAngle(UP, homeYaw);

function saveLayout(force = false) {
  if (!force && !layoutDirty && !pm.dirty) return;
  layoutDirty = false;
  pm.dirty = false;
  const L = {
    version: BRAND.version,
    world,
    activeWs,
    yt: ytPlayer.videoId,
    web: webHist[webHist.length - 1] || '',
    panels: {},
    objs: objects3d.serialize().map(o => ({
      ...o,
      p: rel(new THREE.Vector3().fromArray(o.p))
    }))
  };
  for (const [id, o] of Object.entries(pm.named)) {
    L.panels[id] = { p: rel(o.position), d: Math.round(o.userData.dist), h: !!o.element.hidden };
  }
  writeJSON(KEYS.layout, L);
}

function restoreLayout() {
  homeYaw = yawOf(engine.flatFwd(new THREE.Vector3()));
  const L = loadLegacyLayoutIfNeeded();
  if (!L) {
    pm.applyWorkspace('command');
    return;
  }
  activeWs = L.activeWs || 'command';
  renderWsBar();
  for (const [id, v] of Object.entries(L.panels || {})) {
    const o = pm.named[id];
    if (!o || !v.p) continue;
    o.userData.dist = v.d || o.userData.dist;
    o.position.copy(abs(v.p));
    o.lookAt(0, 0, 0);
    o.element.hidden = !!v.h;
  }
  if (L.web) {
    webHist.push(L.web);
    pm.query('web', '.wf').src = L.web;
    pm.query('web', '.wOpen').href = L.web;
  }
  if (Array.isArray(L.objs)) {
    for (const d of L.objs) {
      const { obj } = objects3d.add(d.k);
      obj.position.copy(abs(d.p));
      obj.scale.setScalar(d.s || 0.72);
      obj.rotation.set(d.r[0], d.r[1], 0);
    }
  }
  setWorld(L.world === 'space' ? 'space' : 'room');
  if (L.yt && L.yt !== MEDIA.youtube.videoId) {
    ytPlayer.load(L.yt);
  }
}

// ---------- Optimized Main Render Loop & Background Lifecycle ----------
let rafId = null;
let loopRunning = false;
let prevNow = performance.now();
let clockTimer = null;
let wxTimer = null;
let saveTimer = null;

function loop(now) {
  if (!loopRunning || document.hidden || vr.active) {
    loopRunning = false;
    rafId = null;
    return;
  }

  const frameStart = performance.now();
  const dt = Math.min(0.1, (now - prevNow) / 1000);
  prevNow = now;

  motion.update();
  cameraPipe.sampleFrameFallback();

  // Schedule inference strictly once per new camera frame and respect frame budget
  const stressed = perf.avgFrameMs > 40;
  tracker.step(now, stressed);

  const tips = gestures.process(tracker.lastResult, dt, now, {
    mode,
    ringOn: launcher.open,
    menuOpen: !menuEl.hidden,
    isDragging: !!pm.drag,
    drawColor: fx.penColor
  });
  if (touchTip) tips.push(touchTip);

  const gameActive = fx.updateGame(dt, tips, scoreEl, score => {
    const best = saveBestScore(score);
    setMode('ui');
    toast(`Pop Lab complete! ${score} popped · Best ${best}`);
  });
  const objMoved = objects3d.animate(dt, now * 0.001);

  if (env.active) env.draw();
  fx.draw(dt);

  // Panel-local lightweight visualizers (only tick when panel is visible)
  ytPlayer.renderVisualizer(dt, !vidPanel.element.hidden);
  luna.renderWaveform(dt, !lunaPanel.element.hidden);

  engine.render({
    hasGlContent: objMoved || gameActive || fx.balloons.length > 0,
    flatMode: !!pm.flatO
  });

  perf.recordRender(performance.now() - frameStart);

  if (perf.tick(now, tracker.status === 'ready' && !tracker.paused)) {
    const hasHands = tips.length > 0;
    dotEl.className = hasHands ? 'ok' : tracker.status === 'ready' ? 'warn' : '';
    const camPart = `CAM ${perf.camFps}`;
    const aiPart = tracker.paused ? 'AI OFF' : `AI ${perf.inferFps}`;
    const uiPart = `UI ${perf.renderFps}fps`;
    chipTEl.textContent = `${camPart} · ${aiPart} · ${uiPart}`;
    updateSysMonitorUI();
  }

  rafId = requestAnimationFrame(loop);
}

function startLoop() {
  if (loopRunning || document.hidden || vr.active) return;
  loopRunning = true;
  prevNow = performance.now();
  perf.resetWindow();
  rafId = requestAnimationFrame(loop);
}

function pauseForBackground() {
  saveLayout(true);
  loopRunning = false;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  cameraPipe.pause();
  luna.pauseForBackground();
  motion.active = false;
}

function resumeFromBackground() {
  motion.active = true;
  cameraPipe.resume();
  startLoop();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseForBackground();
  else if ($('#start').hidden) resumeFromBackground();
});

window.addEventListener('pagehide', () => {
  pauseForBackground();
  clearInterval(clockTimer);
  clearInterval(wxTimer);
  clearInterval(saveTimer);
  remote.disconnect(false);
  ytPlayer.destroy();
  motion.stop();
});

// Bridge hook invoked by Android Capacitor MainActivity.kt lifecycle callbacks
window.arcxNativeLifecycle = state => {
  if (state === 'pause') pauseForBackground();
  else if (state === 'resume' && $('#start').hidden) resumeFromBackground();
};

// Re-enter render loop cleanly whenever VR exits
const origVrExit = vr.exit.bind(vr);
vr.exit = () => {
  origVrExit();
  startLoop();
};

// ---------- Startup Sequence ----------
function setBootProgress(pct, msg) {
  $('#bootProgressBar').style.width = `${pct}%`;
  $('#st').textContent = msg;
}

$('#go').addEventListener('click', async () => {
  $('#go').disabled = true;
  setBootProgress(15, 'Checking system capabilities & battery…');
  await initBattery();

  setBootProgress(30, 'Requesting motion sensors…');
  const motionOk = await motion.requestPermission();

  setBootProgress(50, 'Opening adaptive camera stream…');
  const camOk = await cameraPipe.start(perf.getProfile());
  if (!camOk) {
    setWorld('space');
    toast(cameraPipe.errorMsg || 'Camera unavailable — launching in Space Mode', 4000);
  } else {
    setWorld(world);
  }

  setBootProgress(72, 'Loading MediaPipe hand tracking…');
  const trackOk = camOk
    ? await tracker.load(msg => setBootProgress(82, msg), {
        minDetectConf: settings.minDetectConf,
        minTrackConf: settings.minTrackConf
      })
    : false;

  setBootProgress(94, 'Mounting ARCXSTATION workspace…');
  ytPlayer.load(MEDIA.youtube.videoId);
  tickClock();
  loadWeather(wxPanel.element);
  restoreLayout();

  clockTimer = setInterval(tickClock, 10000);
  wxTimer = setInterval(() => loadWeather(wxPanel.element), 15 * 60 * 1000);
  saveTimer = setInterval(() => saveLayout(false), 5000);

  setBootProgress(100, 'Online.');
  playStartupChime();

  const startEl = $('#start');
  startEl.classList.add('boot-done');
  setTimeout(() => {
    startEl.hidden = true;
  }, 560);

  startLoop();

  if (!trackOk && camOk) toast('Hand tracking failed to load — touch controls active');
  if (!motionOk) toast('Motion sensors off — drag panels with touch');
});
