// Official Twitch API only: device-code sign-in (no secret, no server) and the Get Streams endpoint.
const ID = 'https://id.twitch.tv/oauth2/', HELIX = 'https://api.twitch.tv/helix/', GAME = '516575'; // VALORANT
const KEY = 'll.twitch';
const store = { get() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} } };
const form = (path, o) => fetch(ID + path, { method: 'POST', body: new URLSearchParams(o) }).then(async r => ({ ok: r.ok, status: r.status, ...(await r.json().catch(() => ({}))) }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
export class AuthError extends Error {}

export const twitch = {
  get clientId() { return store.get().id || ''; },
  set clientId(id) { const s = store.get(); if (s.id !== id) store.set({ id }); },
  get connected() { const s = store.get(); return !!(s.id && s.refresh); },
  disconnect() { store.set({ id: store.get().id }); },
  /** Start sign-in. Returns {code, url, wait(signal)}. */
  async begin() {
    const id = this.clientId, d = await form('device', { client_id: id, scopes: '' });
    if (!d.ok) throw new AuthError(/client/i.test(d.message || '') ? 'Twitch does not recognise that Client ID. Copy it again from the developer console.' : 'Twitch refused the sign-in request: ' + (d.message || d.status));
    const end = Date.now() + d.expires_in * 1000; let gap = Math.max(2, d.interval || 5) * 1000;
    return { code: d.user_code, url: d.verification_uri, wait: async signal => {
      while (Date.now() < end && !signal.aborted) {
        await sleep(gap); if (signal.aborted) return false; let t; try { t = await form('token', { client_id: id, scopes: '', device_code: d.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }); } catch { continue; } // phone was asleep or offline
        if (t.ok) { store.set({ id, token: t.access_token, refresh: t.refresh_token, exp: Date.now() + t.expires_in * 1000 }); return true; }
        if (/slow/i.test(t.message || '')) gap += 2000; else if (!/pending/i.test(t.message || '')) throw new AuthError(/client secret/i.test(t.message || '') ? 'This Twitch app is set to “Confidential”. Change its Client Type to “Public” and try again.' : 'Sign-in failed: ' + (t.message || t.status));
      }
      if (signal.aborted) return false; throw new AuthError('The code expired. Start again.');
    } };
  },
  _refreshing: null,
  async token(force) {
    const s = store.get(); if (!s.refresh) throw new AuthError('Connect Twitch first.'); if (!force && s.token && s.exp - Date.now() > 60000) return s.token;
    return this._refreshing = this._refreshing || (async () => { // refresh tokens are single use, so never run two at once
      const t = await form('token', { client_id: s.id, grant_type: 'refresh_token', refresh_token: s.refresh });
      if (!t.ok) { if (t.status === 400 || t.status === 401) { store.set({ id: s.id }); throw new AuthError('Your Twitch sign-in expired. Connect again.'); } throw new Error('Twitch is not responding (' + t.status + ').'); }
      store.set({ id: s.id, token: t.access_token, refresh: t.refresh_token || s.refresh, exp: Date.now() + t.expires_in * 1000 }); return t.access_token;
    })().finally(() => { this._refreshing = null; });
  },
  async get(path, tries = 0) {
    const tok = await this.token(), r = await fetch(HELIX + path, { headers: { Authorization: 'Bearer ' + tok, 'Client-Id': this.clientId } });
    if (r.status === 401 && tries < 1) { await this.token(true); return this.get(path, tries + 1); }
    if (r.status === 429 && tries < 6) { const at = +r.headers.get('ratelimit-reset') * 1000; await sleep(Math.min(20000, Math.max(1000, at ? at - Date.now() : 2000))); return this.get(path, tries + 1); }
    if (r.status >= 500 && tries < 4) { await sleep(600 * 2 ** tries); return this.get(path, tries + 1); }
    if (!r.ok) throw new Error('Twitch API error ' + r.status); return r.json();
  },
  /** Every live VALORANT stream, any language, any viewer count. onPage receives new streams as they arrive.
   *  Several language-filtered crawls run beside the complete one only to fill the queue faster.
   *  first: ids of remembered streamers, asked for directly so they need not wait for their page. */
  async streams(onPage, signal, { first = [], langs = [] } = {}) {
    const seen = new Set(), crawl = async (extra, must) => {
      let cur = ''; for (let i = 0; i < 200 && !signal.aborted; i++) {
        let j; try { j = await this.get(`streams?game_id=${GAME}&type=live&first=100${extra}${cur ? '&after=' + encodeURIComponent(cur) : ''}`); } catch (e) { if (must || e instanceof AuthError) throw e; return; }
        const add = j.data.filter(s => !seen.has(s.user_id) && seen.add(s.user_id)); if (add.length) onPage(add);
        cur = j.pagination && j.pagination.cursor; if (!cur || !j.data.length) return;
      }
    };
    const direct = async ids => { try { const j = await this.get('streams?type=live&first=100&' + ids.map(i => 'user_id=' + encodeURIComponent(i)).join('&')), add = j.data.filter(s => s.game_id === GAME && !seen.has(s.user_id) && seen.add(s.user_id)); if (add.length) onPage(add); } catch {} };
    const ask = []; for (let i = 0; i < first.length; i += 100) ask.push(direct(first.slice(i, i + 100)));
    await Promise.all([...ask, crawl('', true), ...[...new Set([...langs, 'en', 'ja', 'es', 'pt', 'ko', 'fr', 'de', 'tr'])].map(l => crawl('&language=' + l, false))]); return seen.size;
  }
};
