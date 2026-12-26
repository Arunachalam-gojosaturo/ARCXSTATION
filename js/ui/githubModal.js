/**
 * ARCXSTATION GitHub Profile Popup.
 * Target: https://github.com/Arunachalam-gojosaturo
 * Fetches REAL profile & public repository data via the official GitHub REST API.
 * Includes loading, error, rate-limit, and offline states (caches real data with timestamp).
 * Never invents repository statistics or profile information.
 */
import { GITHUB } from '../config.js';
import { KEYS, readJSON, writeJSON } from '../core/storage.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
}

export class GitHubModal {
  constructor(modalEl) {
    this.el = modalEl;
    this.body = modalEl.querySelector('#ghBody');
    this.statusEl = modalEl.querySelector('#ghStatus');
    this._loading = false;
  }

  open() {
    this.el.hidden = false;
    this.el.classList.add('modal-open');
    this.load(false);
  }

  close() {
    this.el.classList.remove('modal-open');
    this.el.hidden = true;
  }

  async load(force = false) {
    if (this._loading) return;
    const cached = readJSON(KEYS.githubCache, null);
    const cacheFresh = cached && Date.now() - cached.fetchedAt < 10 * 60 * 1000;

    if (!force && cacheFresh && cached.user) {
      this.statusEl.textContent = `Cached ${new Date(cached.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      this.renderData(cached.user, cached.repos || [], false);
      return;
    }

    if (!navigator.onLine) {
      if (cached?.user) {
        this.statusEl.textContent = 'Offline — showing last fetched data';
        this.renderData(cached.user, cached.repos || [], true);
      } else {
        this.statusEl.textContent = 'Offline';
        this.renderState('offline', 'You appear to be offline and no GitHub data is cached yet.');
      }
      return;
    }

    this._loading = true;
    this.statusEl.textContent = 'Fetching from GitHub API…';
    this.renderState('loading', 'Loading profile and repositories from api.github.com…');

    try {
      const [uRes, rRes] = await Promise.all([
        fetch(GITHUB.apiUser, { headers: { Accept: 'application/vnd.github+json' } }),
        fetch(GITHUB.apiRepos, { headers: { Accept: 'application/vnd.github+json' } })
      ]);

      if (uRes.status === 403 || rRes.status === 403) {
        throw new Error('GitHub API rate limit reached. Try again later or open the profile directly.');
      }
      if (!uRes.ok) {
        throw new Error(`GitHub API returned HTTP ${uRes.status}`);
      }
      const user = await uRes.json();
      const repos = rRes.ok ? await rRes.json() : [];
      const payload = { user, repos: Array.isArray(repos) ? repos : [], fetchedAt: Date.now() };
      writeJSON(KEYS.githubCache, payload);
      this.statusEl.textContent = `Live · ${new Date(payload.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      this.renderData(payload.user, payload.repos, false);
    } catch (err) {
      if (cached?.user) {
        this.statusEl.textContent = 'API error — showing cached data';
        this.renderData(cached.user, cached.repos || [], true, err?.message);
      } else {
        this.statusEl.textContent = 'Error';
        this.renderState('error', err?.message || 'Unable to fetch GitHub profile right now.');
      }
    } finally {
      this._loading = false;
    }
  }

  renderState(kind, message) {
    this.body.innerHTML = `
      <div class="gh-state gh-${kind}">
        ${kind === 'loading' ? '<div class="arc-spinner"></div>' : `<div class="gh-state-icon">${kind === 'offline' ? '⊘' : '⚠'}</div>`}
        <p>${esc(message)}</p>
        <div class="row" style="justify-content:center">
          <button class="btn-pri" data-gh="refresh">Retry</button>
          <a class="btn" href="${GITHUB.profileUrl}" target="_blank" rel="noopener">Open GitHub Profile ↗</a>
        </div>
      </div>`;
  }

  renderData(user, repos, isStale, notice) {
    const repoCards = repos.length
      ? repos.map(r => `
          <a class="gh-repo" href="${esc(r.html_url)}" target="_blank" rel="noopener">
            <div class="gh-repo-top">
              <strong>${esc(r.name)}</strong>
              <span class="gh-lang">${esc(r.language || '—')}</span>
            </div>
            <p>${esc(r.description || 'No description provided.')}</p>
            <div class="gh-repo-meta">
              <span>★ ${Number(r.stargazers_count) || 0}</span>
              <span>⑂ ${Number(r.forks_count) || 0}</span>
              <span>Updated ${esc(fmtDate(r.updated_at))}</span>
            </div>
          </a>`).join('')
      : `<div class="gh-empty">No public repositories returned by GitHub API.</div>`;

    this.body.innerHTML = `
      ${notice ? `<div class="gh-banner">${esc(notice)}</div>` : ''}
      ${isStale ? `<div class="gh-banner">Offline/cached snapshot — statistics may not reflect latest changes.</div>` : ''}
      <div class="gh-profile">
        <img class="gh-avatar" src="${esc(user.avatar_url)}" alt="${esc(user.login)} avatar" loading="lazy">
        <div class="gh-info">
          <h3>${esc(user.name || user.login)}</h3>
          <div class="gh-handle">@${esc(user.login)}</div>
          ${user.bio ? `<p class="gh-bio">${esc(user.bio)}</p>` : ''}
          <div class="gh-stats">
            <div><b>${Number(user.public_repos) ?? 0}</b><span>Public Repos</span></div>
            <div><b>${Number(user.followers) ?? 0}</b><span>Followers</span></div>
            <div><b>${Number(user.following) ?? 0}</b><span>Following</span></div>
          </div>
        </div>
      </div>
      <div class="gh-links-row">
        <a class="btn-pri btn" href="${GITHUB.profileUrl}" target="_blank" rel="noopener">Open GitHub Profile ↗</a>
        <a class="btn" href="${GITHUB.profileUrl}?tab=repositories" target="_blank" rel="noopener">All Repositories ↗</a>
        <a class="btn" href="${GITHUB.profileUrl}?tab=overview#user-content-contributions" target="_blank" rel="noopener">Contributions ↗</a>
        <button data-gh="refresh">↻ Refresh</button>
      </div>
      <h4 class="gh-sec-title">Recently Updated Repositories</h4>
      <div class="gh-repos">${repoCards}</div>`;
  }
}
