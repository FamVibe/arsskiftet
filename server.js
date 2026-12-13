// Startar Årsskiftet lokalt: npm start (eller node server.js). Inga externa paket, Node 18+.
// Utan nyckel visar sidan ett påhittat exempelföretag. Med en API-nyckel från Accounted läser den din bokföring:
//   Windows PowerShell:  $env:ACCOUNTED_API_KEY="gnubok_sk_..."; npm start
//   macOS/Linux:         ACCOUNTED_API_KEY=gnubok_sk_... npm start
// Enklast: klicka på Logga in med Accounted på sidan och godkänn i Accounted (OAuth med PKCE).
// Eller klistra in en nyckel. Nyckeln hålls bara i minnet i den här servern tills du stänger den
// och skickas aldrig tillbaka till webbläsaren. Servern läser bara: den har inga anrop som ändrar något i Accounted.
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const root = __dirname;
const port = Number(process.env.PORT) || 5175;
let KEY = (process.env.ACCOUNTED_API_KEY || '').trim();
const BASE = (process.env.ACCOUNTED_API_URL || 'https://app.accounted.se/api/v1').replace(/\/$/, '');
const AUTH = (process.env.ACCOUNTED_AUTH_URL || new URL(BASE).origin).replace(/\/$/, '');
const SCOPES = 'reports:read compliance:read';
let REFRESH = '';
let expiresAt = 0;
let pending = null;
const types = { '.html': 'text/html; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.png': 'image/png', '.mp4': 'video/mp4' };

let company = null;
let companyName = '';

// The only way this file talks to Accounted: GET.
// Sign-in with Accounted: the login gives a key that lives an hour and a refresh token
// that gets a new one. Both stay in this process only.
const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function tokenCall(form) {
  const r = await fetch(`${AUTH}/api/mcp-oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(form).toString() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw Object.assign(new Error(j.error_description || j.error || `Inloggningen misslyckades (HTTP ${r.status})`), { status: 401, code: 'LOGIN_FAILED' });
  KEY = j.access_token;
  REFRESH = j.refresh_token || '';
  expiresAt = Date.now() + (Number(j.expires_in) || 3600) * 1000;
}
async function fresh() {
  if (REFRESH && Date.now() > expiresAt - 60000) await tokenCall({ grant_type: 'refresh_token', refresh_token: REFRESH });
}
function loginStart(port) {
  const verifier = b64url(crypto.randomBytes(32));
  const state = b64url(crypto.randomBytes(16));
  const redirect = `http://localhost:${port}/callback`;
  pending = { verifier, state, redirect, at: Date.now() };
  const u = new URL(`${AUTH}/api/mcp-oauth/authorize`);
  u.search = new URLSearchParams({ response_type: 'code', redirect_uri: redirect, code_challenge: b64url(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', state, scope: SCOPES }).toString();
  return u.toString();
}
async function loginFinish(q) {
  const p = pending;
  pending = null;
  if (q.get('error')) throw new Error(q.get('error') === 'access_denied' ? 'Du avbröt inloggningen.' : (q.get('error_description') || q.get('error')));
  if (!p || q.get('state') !== p.state || Date.now() - p.at > 600000) throw new Error('Inloggningen hade gått ut. Försök igen.');
  await tokenCall({ grant_type: 'authorization_code', code: q.get('code') || '', code_verifier: p.verifier, redirect_uri: p.redirect });
  company = null;
  const st = await status();
  if (!st.connected) throw new Error('Inloggningen gav inget företag.');
}
async function revoke() {
  const t = REFRESH || KEY;
  if (!t || !REFRESH) return;
  try { await fetch(`${AUTH}/api/mcp-oauth/revoke`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: t, token_type_hint: 'refresh_token' }).toString() }); } catch { /* utloggningen sker ändå lokalt */ }
}

async function get(p, query) {
  await fresh();
  const url = new URL(BASE + p);
  for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  const r = await fetch(url, { method: 'GET', headers: { Authorization: `Bearer ${KEY}`, Accept: 'application/json' } });
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!r.ok) {
    const e = (json && json.error) || {};
    throw Object.assign(new Error(e.message || text.slice(0, 300) || `HTTP ${r.status}`), { status: r.status, code: e.code || `HTTP_${r.status}` });
  }
  return json || {};
}
const bad = (msg) => Object.assign(new Error(msg), { status: 400, code: 'BAD_INPUT' });
const isId = (s) => /^[0-9a-f-]{36}$/i.test(s || '');
const listOf = (d, key) => (Array.isArray(d) ? d : (d && d[key]) || []);

async function status() {
  if (!KEY) return { connected: false, reason: 'no_key' };
  const g = (await get('/api-key')).data || {};
  const list = g.companies || [];
  const wanted = process.env.ACCOUNTED_COMPANY_ID;
  const pick = wanted ? list.find((c) => c.id === wanted) : list[0];
  if (!pick) return { connected: false, reason: 'no_company' };
  company = pick.id;
  companyName = pick.name || '';
  return { connected: true, mode: g.mode, company_name: companyName, companies: list.length };
}
const cid = async () => { if (!company) await status(); if (!company) throw Object.assign(new Error('Nyckeln når inget företag.'), { status: 400, code: 'NO_COMPANY' }); return company; };

// The year-end check answers with findings; the page reads the same shape as the MCP tool.
// The engine's own Swedish blocker messages come as YEAR_END_BLOCKER, and the route adds
// coded findings for drafts, gaps and the trial balance: one item per kind.
const KIND_OF = [
  [/slutdatum|inte passerat/i, 'period_not_ended'],
  [/utkast/i, 'draft_entries'],
  [/verifikationsnummerglapp|luck/i, 'unexplained_voucher_gap'],
  [/råbalans|balanserar inte/i, 'trial_balance_unbalanced'],
  [/banktransaktion|obokförd/i, 'unbooked_transactions'],
];
function readinessFrom(d) {
  const findings = d.findings || [];
  const byKind = new Map();
  const others = [];
  const warnings = [];
  let draft_count = 0;
  let unexplained_voucher_gap_count = 0;
  let trial_balance_balanced = true;
  const add = (kind, message) => { if (!byKind.has(kind)) byKind.set(kind, { kind, message }); };
  for (const f of findings) {
    const msg = String(f.message || '');
    if (f.severity === 'warning') { warnings.push(msg); continue; }
    if (f.code === 'YEAR_END_DRAFTS_PRESENT') {
      draft_count = Number(f.details && f.details.draft_count) || 1;
      add('draft_entries', draft_count === 1 ? 'Ett utkast är inte bokfört.' : `${draft_count} utkast är inte bokförda.`);
    } else if (f.code === 'YEAR_END_UNEXPLAINED_VOUCHER_GAPS') {
      unexplained_voucher_gap_count = (f.details && Array.isArray(f.details.gaps) ? f.details.gaps.length : 0) || 1;
      add('unexplained_voucher_gap', `${unexplained_voucher_gap_count} ${unexplained_voucher_gap_count === 1 ? 'lucka' : 'luckor'} i verifikationsnumren saknar förklaring.`);
    } else if (f.code === 'YEAR_END_TRIAL_BALANCE_UNBALANCED') {
      trial_balance_balanced = false;
      add('trial_balance_unbalanced', 'Debet och kredit går inte jämnt upp.');
    } else {
      const hit = KIND_OF.find(([re]) => re.test(msg));
      if (!hit) { others.push({ kind: 'other', message: msg }); continue; }
      if (hit[1] === 'trial_balance_unbalanced') trial_balance_balanced = false;
      // The engine's message names the series and numbers: better than ours.
      byKind.set(hit[1], { kind: hit[1], message: msg });
    }
  }
  // The REST check has no bank step: say so rather than show the bank as done.
  return { ready: !!d.ready, blockers: [...byKind.values(), ...others], warnings, draft_count, unexplained_voucher_gap_count, trial_balance_balanced, unbooked_checked: byKind.has('unbooked_transactions') };
}

// Every route here reads. Nothing in this file writes to Accounted.
const routes = {
  status: async () => status(),
  periods: async () => {
    const d = (await get(`/companies/${await cid()}/fiscal-periods`)).data;
    return { periods: listOf(d, 'fiscal_periods').map((p) => ({ id: p.id, name: p.name, period_start: p.period_start, period_end: p.period_end })) };
  },
  base: async (q) => {
    if (!isId(q.get('period_id'))) throw bad('Ogiltigt räkenskapsår');
    const d = (await get(`/companies/${await cid()}/reports/ne-bilaga`, { period_id: q.get('period_id') })).data || {};
    const r = d.rutor || {};
    const s = d.sida2 || {};
    const name = (d.companyInfo && d.companyInfo.companyName) || '';
    if (name && !companyName) companyName = name;
    return { R12: Number(r.R11) || 0, R13: Number(s.R13) || 0, R14: Number(s.R14) || 0, company_name: name };
  },
  readiness: async (q) => {
    if (!isId(q.get('period_id'))) throw bad('Ogiltigt räkenskapsår');
    const j = await get(`/companies/${await cid()}/compliance/check`, { type: 'year_end_readiness', fiscal_period_id: q.get('period_id') });
    return readinessFrom(j.data || j);
  },
};

async function api(req, res, name) {
  const send = (code, obj) => res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(obj));
  const host = (req.headers.host || '').split(':')[0];
  if (!['localhost', '127.0.0.1'].includes(host)) return send(403, { error: { code: 'FORBIDDEN', message: 'Endast lokalt' } });
  const origin = req.headers.origin;
  if (origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return send(403, { error: { code: 'FORBIDDEN', message: 'Endast från den lokala sidan' } });
  const q = new URL(req.url, 'http://localhost').searchParams;
  if (req.method === 'POST' && (name === 'key' || name === 'logout')) {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return send(415, { error: { code: 'JSON_ONLY', message: 'Skicka JSON' } });
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 4096) return send(413, { error: { code: 'TOO_LARGE', message: 'För stor' } }); chunks.push(c); }
    let body = {};
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return send(400, { error: { code: 'BAD_JSON', message: 'Ogiltig JSON' } }); }
    if (name === 'logout') { await revoke(); KEY = ''; REFRESH = ''; expiresAt = 0; company = null; companyName = ''; return send(200, { connected: false, reason: 'no_key' }); }
    const k = String(body.key || '').trim();
    if (!/^gnubok_sk_[A-Za-z0-9_-]{8,}$/.test(k)) return send(400, { error: { code: 'BAD_KEY', message: 'Det ser inte ut som en API-nyckel från Accounted (gnubok_sk_...).' } });
    const prev = KEY; KEY = k; REFRESH = ''; company = null;
    try {
      const st = await status();
      if (!st.connected) throw Object.assign(new Error('Nyckeln når inget företag.'), { status: 400, code: 'NO_COMPANY' });
      return send(200, st);
    } catch (e) { KEY = prev; company = null; return send(e.status && e.status < 600 ? e.status : 502, { error: { code: e.code || 'ERROR', message: e.message } }); }
  }
  const fn = req.method === 'GET' && routes[name];
  if (!fn) return send(404, { error: { code: 'NOT_FOUND', message: 'Okänt anrop' } });
  if (name !== 'status' && !KEY) return send(400, { error: { code: 'NO_KEY', message: 'Ingen API-nyckel.' } });
  try { send(200, await fn(q)); }
  catch (e) { send(e.status && e.status < 600 ? e.status : 502, { error: { code: e.code || 'ERROR', message: e.message } }); }
}

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const m = /^\/api\/accounted\/([a-z]+)$/.exec(pathname);
  if (m) { api(req, res, m[1]); return; }
  if (pathname === '/login' || pathname === '/callback') {
    const host = (req.headers.host || '').split(':')[0];
    if (host !== 'localhost') { res.writeHead(302, { Location: `http://localhost:${port}${req.url}` }).end(); return; }
    if (pathname === '/login') { res.writeHead(302, { Location: loginStart(port), 'Cache-Control': 'no-store' }).end(); return; }
    loginFinish(new URL(req.url, 'http://localhost').searchParams)
      .then(() => res.writeHead(302, { Location: '/#inloggad', 'Cache-Control': 'no-store' }).end())
      .catch((e) => res.writeHead(302, { Location: '/#koppla-fel=' + encodeURIComponent(e.message), 'Cache-Control': 'no-store' }).end());
    return;
  }
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { res.writeHead(400).end(); return; }
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(root, rel));
  const hidden = path.relative(root, file).split(path.sep).some((part) => part.startsWith('.'));
  if (!file.startsWith(root + path.sep) || hidden || /server\.js$|package\.json$|test\.js$/.test(file)) { res.writeHead(403).end('Ingen åtkomst'); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Hittades inte'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }).end(data);
  });
});

if (require.main === module) {
  server.listen(port, '127.0.0.1', () => {
    const url = `http://localhost:${port}/`;
    console.log(`Årsskiftet körs på ${url}`);
    console.log(KEY ? 'Accounted: API-nyckel hittad i ACCOUNTED_API_KEY. Sidan läser din bokföring.' : 'Accounted: ingen API-nyckel än. Sidan visar ett exempelföretag tills du klistrar in nyckeln.');
    console.log('Stoppa med Ctrl+C.');
    if (process.env.NO_OPEN) return;
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd, () => {});
  });
}
module.exports = { readinessFrom };
