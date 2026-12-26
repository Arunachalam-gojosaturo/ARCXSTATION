/**
 * LUNA AI Assistant Integration Layer.
 * Identity: LUNA (personal AI assistant of Arunachalam M.).
 *
 * IMPORTANT ENGINEERING RULES:
 * - Does NOT pretend to be a fake chatbot when no backend is configured.
 * - Never embeds or hardcodes API keys in frontend source.
 * - Supports configurable HTTP POST or WebSocket backend + session-only auth token.
 * - Provides real Web Speech API voice input/output, wake-word hook architecture,
 *   local memory persistence, and animated live waveform.
 */
import { BRAND } from '../config.js';
import { MicLevelMeter } from '../core/audio.js';
import { KEYS, readJSON, writeJSON } from '../core/storage.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export class LunaAssistant {
  constructor(panelEl, settings, saveSettings, onToast) {
    this.panelEl = panelEl;
    this.settings = settings;
    this.saveSettings = saveSettings;
    this.toast = onToast || (() => {});

    this.logEl = panelEl.querySelector('.luna-log');
    this.inputEl = panelEl.querySelector('.luna-input');
    this.statusEl = panelEl.querySelector('.luna-status');
    this.dotEl = panelEl.querySelector('.luna-dot');
    this.waveCanvas = panelEl.querySelector('.luna-wave');
    this.waveCtx = this.waveCanvas ? this.waveCanvas.getContext('2d') : null;
    this.micBtn = panelEl.querySelector('.luna-mic');
    this.wakeBtn = panelEl.querySelector('.luna-wake');
    this.cfgEl = panelEl.querySelector('.luna-cfg');
    this.endpointEl = panelEl.querySelector('.luna-endpoint');
    this.headerEl = panelEl.querySelector('.luna-header');
    this.tokenEl = panelEl.querySelector('.luna-token');
    this.wakeWordEl = panelEl.querySelector('.luna-wakeword');

    // Session-only auth token (never persisted to localStorage or source)
    this._sessionToken = '';
    this._ws = null;
    this._state = 'unconfigured'; // unconfigured | connecting | connected | listening | speaking | error | offline
    this._recognition = null;
    this._wakeActive = false;
    this._listening = false;
    this._speaking = false;
    this._mic = new MicLevelMeter();
    this._phase = 0;

    // Conversation memory persisted locally (user-clearable)
    this.memory = readJSON(KEYS.lunaMemory, []);
    if (!Array.isArray(this.memory)) this.memory = [];

    this._populateConfig();
    this._renderHistory();
    this.refreshConnectionState();
  }

  _populateConfig() {
    if (this.endpointEl) this.endpointEl.value = this.settings.lunaEndpoint || '';
    if (this.headerEl) this.headerEl.value = this.settings.lunaAuthHeader || 'Authorization';
    if (this.wakeWordEl) this.wakeWordEl.value = this.settings.lunaWakeWord || 'hey luna';
  }

  toggleConfig() {
    if (this.cfgEl) this.cfgEl.hidden = !this.cfgEl.hidden;
  }

  saveConfig() {
    this.settings.lunaEndpoint = (this.endpointEl?.value || '').trim();
    this.settings.lunaAuthHeader = (this.headerEl?.value || 'Authorization').trim() || 'Authorization';
    this.settings.lunaWakeWord = (this.wakeWordEl?.value || 'hey luna').trim().toLowerCase() || 'hey luna';
    this._sessionToken = (this.tokenEl?.value || '').trim();
    this.saveSettings();
    if (this.cfgEl) this.cfgEl.hidden = true;
    this._disconnectWs();
    this.refreshConnectionState();
    this.toast(this.settings.lunaEndpoint ? 'LUNA backend updated (token kept in session only)' : 'LUNA endpoint cleared');
  }

  refreshConnectionState() {
    const ep = (this.settings.lunaEndpoint || '').trim();
    if (!navigator.onLine) {
      this._setState('offline', 'Offline');
      return;
    }
    if (!ep) {
      this._setState('unconfigured', 'Backend Unconfigured');
      return;
    }
    if (/^wss?:\/\//i.test(ep)) {
      this._connectWs(ep);
    } else {
      this._setState('connected', 'HTTP Ready');
    }
  }

  _setState(state, label) {
    this._state = state;
    if (this.statusEl) this.statusEl.textContent = label;
    if (this.dotEl) {
      this.dotEl.className = `luna-dot st-${state}`;
    }
  }

  _connectWs(url) {
    this._disconnectWs();
    this._setState('connecting', 'Connecting…');
    try {
      const ws = new WebSocket(url);
      this._ws = ws;
      ws.onopen = () => {
        this._setState('connected', 'Connected (WS)');
        if (this._sessionToken) {
          ws.send(JSON.stringify({ type: 'auth', token: this._sessionToken, client: BRAND.name }));
        }
      };
      ws.onmessage = ev => {
        try {
          const data = JSON.parse(ev.data);
          const reply = data.reply || data.message || data.text || '';
          if (reply) this._appendMessage('luna', reply, true);
        } catch {
          if (typeof ev.data === 'string' && ev.data.trim()) {
            this._appendMessage('luna', ev.data, true);
          }
        }
      };
      ws.onerror = () => this._setState('error', 'WS Error');
      ws.onclose = () => {
        if (this._ws === ws) {
          this._ws = null;
          this._setState('unconfigured', 'Disconnected');
        }
      };
    } catch {
      this._setState('error', 'Invalid WS URL');
    }
  }

  _disconnectWs() {
    if (this._ws) {
      try { this._ws.close(); } catch {}
      this._ws = null;
    }
  }

  _renderHistory() {
    if (!this.logEl) return;
    if (!this.memory.length) {
      this.logEl.innerHTML = `
        <div class="luna-msg system">
          <b>LUNA</b>
          <p>Personal AI interface ready. Configure your LUNA backend endpoint (HTTP POST or WebSocket) via ⚙ Config to connect your real assistant ecosystem. No fake responses or hardcoded API keys are used.</p>
        </div>`;
      return;
    }
    this.logEl.innerHTML = this.memory.slice(-30).map(m => `
      <div class="luna-msg ${esc(m.role)}">
        <b>${m.role === 'user' ? 'YOU' : m.role === 'luna' ? 'LUNA' : 'SYSTEM'}</b>
        <p>${esc(m.text)}</p>
        <span>${new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      </div>`).join('');
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  _appendMessage(role, text, speak = false) {
    this.memory.push({ role, text: String(text), ts: Date.now() });
    if (this.memory.length > 60) this.memory = this.memory.slice(-60);
    writeJSON(KEYS.lunaMemory, this.memory);
    this._renderHistory();
    if (speak && this.settings.lunaVoiceEnabled) this.speak(text);
  }

  clearMemory() {
    this.memory = [];
    writeJSON(KEYS.lunaMemory, []);
    this._renderHistory();
    this.toast('LUNA local memory cleared');
  }

  async send(rawText) {
    const text = (rawText ?? this.inputEl?.value ?? '').trim();
    if (!text) return;
    if (this.inputEl) this.inputEl.value = '';
    this._appendMessage('user', text, false);

    const ep = (this.settings.lunaEndpoint || '').trim();
    if (!ep) {
      this._appendMessage(
        'system',
        'No LUNA backend endpoint is configured yet. Open ⚙ Config and enter your real HTTP POST or WebSocket LUNA server URL.',
        false
      );
      this._setState('unconfigured', 'Backend Unconfigured');
      return;
    }

    if (!navigator.onLine) {
      this._appendMessage('system', 'Offline — cannot reach LUNA backend right now.', false);
      this._setState('offline', 'Offline');
      return;
    }

    // WebSocket transport
    if (/^wss?:\/\//i.test(ep)) {
      if (!this._ws || this._ws.readyState !== WebSocket.OPEN) {
        this._appendMessage('system', 'WebSocket is not open. Reconnecting…', false);
        this._connectWs(ep);
        return;
      }
      this._ws.send(JSON.stringify({
        type: 'message',
        message: text,
        ai: BRAND.aiName,
        owner: BRAND.owner,
        memory: this.memory.slice(-10)
      }));
      return;
    }

    // HTTP POST JSON transport
    this._setState('connecting', 'Sending…');
    const headers = { 'Content-Type': 'application/json' };
    if (this._sessionToken) {
      const hdr = this.settings.lunaAuthHeader || 'Authorization';
      headers[hdr] = hdr.toLowerCase() === 'authorization' && !/^bearer /i.test(this._sessionToken)
        ? `Bearer ${this._sessionToken}`
        : this._sessionToken;
    }

    try {
      const res = await fetch(ep, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: text,
          assistant: BRAND.aiName,
          owner: BRAND.owner,
          context: { source: BRAND.name, version: BRAND.version },
          memory: this.memory.slice(-10)
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const reply = data.reply || data.response || data.message || data.text;
      if (!reply) throw new Error('Response JSON did not contain reply/message/text');
      this._setState('connected', 'Connected (HTTP)');
      this._appendMessage('luna', reply, true);
    } catch (err) {
      this._setState('error', 'Backend Error');
      this._appendMessage('system', `Failed to reach LUNA backend: ${err?.message || 'Unknown error'}`, false);
    }
  }

  speak(text) {
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text));
      u.rate = 1.02;
      u.pitch = 1.04;
      u.onstart = () => {
        this._speaking = true;
        this._setState('speaking', 'Speaking…');
      };
      u.onend = () => {
        this._speaking = false;
        this.refreshConnectionState();
      };
      u.onerror = () => {
        this._speaking = false;
        this.refreshConnectionState();
      };
      window.speechSynthesis.speak(u);
    } catch {}
  }

  stopSpeaking() {
    try { window.speechSynthesis?.cancel?.(); } catch {}
    this._speaking = false;
    this.refreshConnectionState();
  }

  _getSpeechCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  async toggleVoiceInput() {
    const SR = this._getSpeechCtor();
    if (!SR) {
      this.toast('Speech recognition is not supported on this browser/WebView');
      return;
    }
    if (this._listening) {
      this.stopListening();
      return;
    }
    await this._mic.start();
    const rec = new SR();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    this._recognition = rec;
    this._listening = true;
    if (this.micBtn) this.micBtn.classList.add('active');
    this._setState('listening', 'Listening…');

    let finalText = '';
    rec.onresult = ev => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) finalText += t;
        else interim += t;
      }
      if (this.inputEl) this.inputEl.value = (finalText + interim).trim();
    };
    rec.onerror = ev => {
      this.toast(`Voice input error: ${ev.error}`);
      this.stopListening();
    };
    rec.onend = () => {
      const captured = finalText.trim();
      this.stopListening();
      if (captured) this.send(captured);
    };
    try {
      rec.start();
    } catch {
      this.stopListening();
    }
  }

  toggleWakeWord() {
    const SR = this._getSpeechCtor();
    if (!SR) {
      this.toast('Wake-word listener requires Web Speech API support (or native Android bridge)');
      return;
    }
    this._wakeActive = !this._wakeActive;
    if (this.wakeBtn) this.wakeBtn.classList.toggle('active', this._wakeActive);
    if (!this._wakeActive) {
      this.stopListening();
      this.toast('Wake-word listener disabled');
      return;
    }
    this.toast(`Wake-word armed: say "${this.settings.lunaWakeWord || 'hey luna'}" while app is active`);
    this._runWakeLoop();
  }

  _runWakeLoop() {
    if (!this._wakeActive) return;
    const SR = this._getSpeechCtor();
    if (!SR) return;
    const rec = new SR();
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = false;
    this._recognition = rec;
    const phrase = (this.settings.lunaWakeWord || 'hey luna').toLowerCase();

    rec.onresult = ev => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const txt = ev.results[i][0].transcript.trim().toLowerCase();
        if (txt.includes(phrase)) {
          const after = txt.split(phrase)[1]?.trim();
          this.toast('LUNA wake-word detected');
          if (after) this.send(after);
          else this.speak('Yes, I am listening.');
        }
      }
    };
    rec.onend = () => {
      if (this._wakeActive && !document.hidden) {
        setTimeout(() => this._runWakeLoop(), 400);
      }
    };
    try { rec.start(); } catch {}
  }

  stopListening() {
    this._listening = false;
    if (this.micBtn) this.micBtn.classList.remove('active');
    try { this._recognition?.stop?.(); } catch {}
    this._recognition = null;
    if (!this._wakeActive) this._mic.stop();
    if (!this._speaking) this.refreshConnectionState();
  }

  pauseForBackground() {
    try { this._recognition?.stop?.(); } catch {}
    this._mic.stop();
  }

  renderWaveform(dt, visible) {
    if (!visible || !this.waveCtx || !this.waveCanvas) return;
    const ctx = this.waveCtx;
    const w = this.waveCanvas.width;
    const h = this.waveCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const mid = h * 0.5;
    const level = this._listening ? Math.max(0.18, this._mic.getLevel() * 2.2) : this._speaking ? 0.55 : 0.08;
    this._phase += dt * (this._listening || this._speaking ? 8.5 : 2.2);

    ctx.lineWidth = 2;
    for (let layer = 0; layer < 2; layer++) {
      ctx.strokeStyle = layer === 0 ? '#00e5ff' : 'rgba(124,77,255,0.7)';
      ctx.beginPath();
      for (let x = 0; x <= w; x += 6) {
        const norm = x / w;
        const env = Math.sin(norm * Math.PI);
        const y = mid + Math.sin(norm * 14 + this._phase + layer * 1.4) * env * level * (h * 0.42);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
}
