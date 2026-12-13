// Tester för Årsskiftet: npm test. Inga externa paket, bara Node 18+.
// Räknelogiken testas direkt ur index.html, med samma värden som testerna i Accounteds egen motor.
// Servern testas mot ett låtsas-Accounted som körs lokalt, så ingen riktig bokföring och ingen riktig nyckel behövs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const { spawn } = require('child_process');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const script = (id) => html.match(new RegExp(`<script id="${id}">([\\s\\S]*?)</script>`))[1];
const ctx = { window: {}, Date, Math, Number, JSON };
vm.createContext(ctx);
vm.runInContext(script('engine'), ctx);
vm.runInContext(script('demo'), ctx);
const NE = ctx.window.NE;
const DEMO = ctx.window.DEMO;
const plain = (o) => JSON.parse(JSON.stringify(o));

const Y25 = { period_start: '2025-01-01', period_end: '2025-12-31' };
const Y26 = { period_start: '2026-01-01', period_end: '2026-12-31' };
const base = (R12, R13 = 0, R14 = 0) => ({ R12, R13, R14 });

test('periodiseringsfond: 30 % av R33, egenavgifterna dras inte först', () => {
  const b = NE.build(base(120000), Y25, {});
  assert.equal(b.rutor.R34, 36000);
  assert.equal(b.pfMax, 36000);
});

test('egenavgifter: R43 är 25 % av R42', () => {
  const b = NE.build(base(130000), Y25, { pfond: 0 });
  assert.deepEqual([b.rutor.R29, b.rutor.R42, b.rutor.R43, b.rutor.R47], [130000, 130000, 32500, 97500]);
});

test('positiv räntefördelning dras före fondens tak (2025: 7,96 %)', () => {
  const b = NE.build(base(120000), Y25, { kapitalunderlag: 1000000 });
  assert.deepEqual([b.rutor.R30, b.rutor.R33, b.rutor.R34], [79600, 40400, 12120]);
});

test('negativ räntefördelning läggs till före fondens tak', () => {
  const b = NE.build(base(120000), Y25, { kapitalunderlag: -600000 });
  assert.deepEqual([b.rutor.R31, b.rutor.R33, b.rutor.R34], [17760, 137760, 41328]);
});

test('en fond i sitt sjätte år återförs i R32 och höjer taket', () => {
  const b = NE.build(base(120000), Y25, { fonder: [{ cohort_year: 2019, balance: 50000 }] });
  assert.equal(b.rutor.R32, 50000);
  assert.equal(b.rutor.R34, 51000);
  assert.deepEqual(plain(b.fonder), [{ cohort_year: 2019, balance: 50000, latest_return_year: 2025, status: 'mandatory' }]);
});

test('en fond som får vänta står kvar', () => {
  const b = NE.build(base(120000), Y25, { fonder: [{ cohort_year: 2021, balance: 30000 }] });
  assert.equal(b.rutor.R32, 0);
  assert.equal(b.rutor.R34, 36000);
  assert.equal(b.fonder[0].status, 'optional');
});

test('flera fonder som inte kan vänta blir en rad', () => {
  const b = NE.build(base(120000), Y25, { fonder: [{ cohort_year: 2019, balance: 20000 }, { cohort_year: 2018, balance: 10000 }] });
  assert.equal(b.rutor.R32, 30000);
  assert.equal(b.fonder[0].status, 'overdue');
});

test('R13 och R14 flyttar allt efter R29', () => {
  const b = NE.build(base(200000, 4000, 150), Y25, {});
  assert.deepEqual([b.rutor.R29, b.rutor.R33, b.rutor.R34], [203850, 203850, 61155]);
});

test('R30 högst R29, resten sparas till nästa år', () => {
  const b = NE.build(base(50000), Y25, { kapitalunderlag: 1000000 });
  assert.deepEqual([b.rutor.R30, b.rutor.R33, b.rutor.R34, b.rutor.R43], [50000, 0, 0, 0]);
  assert.deepEqual(plain(b.ovriga), [
    { faltkod: '8009', label: 'Kapitalunderlag för räntefördelning (positivt)', amount: 1000000 },
    { faltkod: '8011', label: 'Positivt fördelningsbelopp som sparas till nästa beskattningsår', amount: 29600 },
  ]);
});

test('sparat fördelningsbelopp används även med negativt kapitalunderlag', () => {
  const b = NE.build(base(120000), Y25, { kapitalunderlag: -100000, sparat: 20000 });
  assert.deepEqual([b.rutor.R30, b.rutor.R31, b.rutor.R33], [20000, 0, 100000]);
  assert.deepEqual(plain(b.ovriga), [{ faltkod: '8010', label: 'Kapitalunderlag för räntefördelning (negativt)', amount: 100000 }]);
});

test('2026: räntefördelning 8,55 %', () => {
  const b = NE.build(base(500000), Y26, { kapitalunderlag: 100000, pfond: 0 });
  assert.equal(b.rutor.R30, 8550);
});

test('brutet första år: räntefördelningen jämkas efter antal månader', () => {
  const b = NE.build(base(500000), { period_start: '2026-07-16', period_end: '2027-12-31' }, { kapitalunderlag: 120000, pfond: 0 });
  assert.equal(NE.months('2026-07-16', '2027-12-31'), 18);
  assert.equal(b.rutor.R30, Math.floor(120000 * 18 / 12 * 0.0888));
});

test('underskott: samma rutor som Accounteds egen beräkning', () => {
  const b = NE.build(base(-570), { period_start: '2026-07-16', period_end: '2027-12-31' }, {});
  assert.deepEqual([b.rutor.R29, b.rutor.R33, b.rutor.R34, b.rutor.R42, b.rutor.R43, b.rutor.R47, b.rutor.R48], [-570, -570, 0, -570, 0, 0, 570]);
});

// Samma val skickades till accounted_preview_ef_declaration den 13 december 2026 för ett
// brutet första år (2026-07-16 till 2027-12-31) med ett litet bokfört underskott.
// Här står Accounteds svar, ruta för ruta.
const BRUTET = { period_start: '2026-07-16', period_end: '2027-12-31' };
const FRAN_ACCOUNTED = [
  [{ fonder: [{ cohort_year: 2021, balance: 50000 }, { cohort_year: 2024, balance: 12345 }], kapitalunderlag: 200000, sparat: 3000 },
    { R29: -570, R30: 0, R31: 0, R32: 50000, R33: 49430, R34: 14829, R35: 34601, R42: 34601, R43: 8650, R47: 25951, R48: 0 }, [['8009', 200000], ['8011', 29640]]],
  [{ fonder: [{ cohort_year: 2019, balance: 80000 }, { cohort_year: 2021, balance: 40000 }], kapitalunderlag: -800000, pfond: 7000 },
    { R29: -570, R30: 0, R31: 46560, R32: 120000, R33: 165990, R34: 7000, R35: 158990, R42: 158990, R43: 39747, R47: 119243, R48: 0 }, [['8010', 800000]]],
  [{ fonder: [{ cohort_year: 2021, balance: 333333 }], kapitalunderlag: 1000000 },
    { R29: -570, R30: 0, R31: 0, R32: 333333, R33: 332763, R34: 99828, R35: 232935, R42: 232935, R43: 58233, R47: 174702, R48: 0 }, [['8009', 1000000], ['8011', 133200]]],
];
FRAN_ACCOUNTED.forEach(([input, rutor, ovriga], i) => {
  test(`samma svar som Accounted, fall ${i + 1}`, () => {
    const b = NE.build(base(-570), BRUTET, input);
    for (const [k, v] of Object.entries(rutor)) assert.equal(b.rutor[k], v, k);
    assert.deepEqual(plain(b.ovriga.map((o) => [o.faltkod, o.amount])), ovriga);
  });
});

test('ett önskat belopp över taket begränsas', () => {
  assert.equal(NE.build(base(100000), Y26, { pfond: 99999 }).rutor.R34, 30000);
  assert.equal(NE.build(base(100000), Y26, { pfond: 1234 }).rutor.R34, 1234);
});

test('skatten: periodiseringsfond sänker skatt och avgifter med marginalskatten', () => {
  const p = NE.plan(base(400000), Y26, { pfond: null }, { other: 0, kommun: 32.38 });
  const x = 120000 * 0.75;
  assert.equal(p.with.rutor.R34, 120000);
  assert.ok(Math.abs(p.saved - x * (0.2897 + 0.3238)) < 1, `sparat ${p.saved}`);
});

test('skatten: över brytpunkten tillkommer statlig skatt på marginalen', () => {
  const t = NE.tax({ R47: 100000, R30: 0, R31: 0 }, { other: 640400, kommun: 30 });
  assert.ok(Math.abs(t.statlig - 0.2 * 80000) < 1e-6);
  assert.ok(Math.abs(t.marginal - 0.75 * (0.2897 + 0.3 + 0.2)) < 1e-9);
});

test('skatten: räntefördelning beskattas med 30 % som kapital', () => {
  const p = NE.plan(base(500000), Y26, { kapitalunderlag: 1000000, pfond: 0 }, { other: 0, kommun: 32 });
  assert.equal(p.with.rutor.R30, 85500);
  const nar = 85500 - Math.floor(85500 * 0.25);
  assert.ok(Math.abs(p.saved - (nar * (0.2897 + 0.32) - 85500 * 0.3)) < 2, `sparat ${p.saved}`);
});

test('sista deklarationsdag flyttas från helg till vardag', () => {
  assert.equal(NE.deadline('2025-12-31'), '2026-05-04');
  assert.equal(NE.deadline('2026-12-31'), '2027-05-03');
  assert.equal(NE.deadline('2027-12-31'), '2028-05-02');
});

test('prognos för helåret', () => {
  assert.equal(NE.projection(100000, Y26, '2026-06-30'), Math.round(100000 * 365 / 181 / 100) * 100);
  assert.equal(NE.projection(100000, Y26, '2027-01-02'), null);
  assert.equal(NE.projection(100000, Y26, '2026-01-10'), null);
});

test('bokslutskollen från Accounteds svar', () => {
  const items = NE.checklist(DEMO.readiness, 0);
  const st = plain(items.map((i) => i.state));
  assert.deepEqual(st, ['wait', 'todo', 'todo', 'done', 'done', 'done']);
  const ready = NE.checklist({ ready: true, blockers: [], warnings: ['Valuta'], draft_count: 0, unexplained_voucher_gap_count: 0, trial_balance_balanced: true }, null);
  assert.deepEqual(plain(ready.map((i) => i.state)), ['done', 'done', 'done', 'done', 'done', 'info']);
});

test('exemplet är påhittat och går ihop', () => {
  assert.equal(DEMO.kind, 'demo');
  const b = NE.build(DEMO.base, DEMO.period, DEMO.inputs);
  assert.equal(b.rutor.R32, 32000, 'fonden från 2020 ska tas upp 2026');
  assert.equal(b.fonder.find((f) => f.cohort_year === 2023).status, 'optional');
});

// ---------- servern ----------
const { readinessFrom } = require('./server.js');

test('servern: motorns egna meddelanden och de kodade blir en punkt var', () => {
  const r = readinessFrom({ ready: false, findings: [
    { severity: 'blocker', code: 'YEAR_END_BLOCKER', message: '2 utkast måste bokföras eller raderas innan bokslut' },
    { severity: 'blocker', code: 'YEAR_END_BLOCKER', message: 'Oförklarat verifikationsnummerglapp i serie A: 14-15' },
    { severity: 'blocker', code: 'YEAR_END_BLOCKER', message: 'Råbalansen balanserar inte: debet=10, kredit=9' },
    { severity: 'blocker', code: 'YEAR_END_BLOCKER', message: 'Perioden är redan stängd' },
    { severity: 'blocker', code: 'YEAR_END_DRAFTS_PRESENT', message: '2 draft journal entries', details: { draft_count: 2 } },
    { severity: 'blocker', code: 'YEAR_END_UNEXPLAINED_VOUCHER_GAPS', message: '1 gap', details: { gaps: [1] } },
    { severity: 'blocker', code: 'YEAR_END_TRIAL_BALANCE_UNBALANCED', message: 'Trial balance does not balance' },
  ] });
  assert.deepEqual(r.blockers.map((b) => b.kind), ['draft_entries', 'unexplained_voucher_gap', 'trial_balance_unbalanced', 'other']);
  assert.equal(r.blockers[1].message, 'Oförklarat verifikationsnummerglapp i serie A: 14-15');
  assert.equal(r.draft_count, 2);
  assert.equal(r.trial_balance_balanced, false);
  const items = NE.checklist(r, null);
  assert.equal(items.filter((i) => /utkast/i.test(i.title)).length, 1);
  assert.equal(items.at(-1).text, 'Perioden är redan stängd');
});

test('servern: bokslutskollen i REST blir samma form som i MCP', () => {
  const r = readinessFrom({ ready: false, findings: [
    { severity: 'blocker', code: 'YEAR_END_BLOCKER', message: 'Perioden kan inte stängas: slutdatumet har inte passerat ännu' },
    { severity: 'blocker', code: 'YEAR_END_DRAFTS_PRESENT', message: '2 draft journal entries', details: { draft_count: 2 } },
    { severity: 'blocker', code: 'YEAR_END_UNEXPLAINED_VOUCHER_GAPS', message: 'x', details: { gaps: [1, 2, 3] } },
    { severity: 'warning', code: 'YEAR_END_WARNING', message: 'Valutaposter' },
  ] });
  assert.equal(r.draft_count, 2);
  assert.equal(r.unexplained_voucher_gap_count, 3);
  assert.deepEqual(r.blockers.map((b) => b.kind), ['period_not_ended', 'draft_entries', 'unexplained_voucher_gap']);
  assert.deepEqual(r.warnings, ['Valutaposter']);
  assert.deepEqual(plain(NE.checklist(r, null).map((i) => i.state)), ['wait', 'info', 'todo', 'todo', 'done', 'info']);
});

test('servern läser bara: mot bokföringen bara GET, POST bara för inloggningen', () => {
  const src = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  const calls = src.match(/fetch\([^,]+/g) || [];
  assert.deepEqual(calls, ['fetch(`${AUTH}/api/mcp-oauth/token`', 'fetch(`${AUTH}/api/mcp-oauth/revoke`', 'fetch(url']);
  assert.match(src, /fetch\(url, \{ method: 'GET'/);
});

function fakeAccounted() {
  const seen = [];
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    seen.push(`${req.method} ${u.pathname}${u.search}`);
    const ok = (data) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ data }));
    if (u.pathname === '/api/mcp-oauth/token' && req.method === 'POST') {
      let body = ''; req.on('data', (c) => body += c); req.on('end', () => {
        const f = new URLSearchParams(body); seen.push('TOKEN ' + f.get('grant_type'));
        const ch = require('crypto').createHash('sha256').update(f.get('code_verifier') || '').digest('base64url');
        if (f.get('grant_type') !== 'authorization_code' || f.get('code') !== 'kod123' || ch !== fake.challenge || !/^http:\/\/localhost:\d+\/callback$/.test(f.get('redirect_uri'))) return res.writeHead(400).end(JSON.stringify({ error: 'invalid_grant' }));
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ access_token: 'gnubok_sk_oauthoauth', token_type: 'Bearer', expires_in: 3600, refresh_token: 'r1' }));
      });
      return;
    }
    if (u.pathname === '/api/mcp-oauth/revoke' && req.method === 'POST') { seen.push('REVOKE'); return res.writeHead(200).end(); }
    if (!['Bearer gnubok_sk_testtesttest', 'Bearer gnubok_sk_oauthoauth'].includes(req.headers.authorization)) return res.writeHead(401).end(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Fel nyckel' } }));
    if (u.pathname === '/api-key') return ok({ mode: 'test', companies: [{ id: 'c1', name: 'Testfirman' }] });
    if (u.pathname === '/companies/c1/fiscal-periods') return ok([{ id: '11111111-1111-1111-1111-111111111111', name: '2026', period_start: '2026-01-01', period_end: '2026-12-31' }]);
    if (u.pathname === '/companies/c1/reports/ne-bilaga') {
      if ([...u.searchParams.keys()].join() !== 'period_id') return res.writeHead(400).end(JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'Okänd parameter' } }));
      return ok({ rutor: { R1: 300000, R11: 210000 }, sida2: { R12: 210000, R13: 1500, R14: 0 }, companyInfo: { companyName: 'Testfirman NE', orgNumber: '19800101-XXXX' } });
    }
    if (u.pathname === '/companies/c1/compliance/check') {
      if (u.searchParams.get('type') !== 'year_end_readiness' || !u.searchParams.get('fiscal_period_id')) return res.writeHead(400).end('{}');
      return ok({ ready: false, findings: [{ severity: 'blocker', code: 'YEAR_END_TRIAL_BALANCE_UNBALANCED', message: 'x' }] });
    }
    res.writeHead(404).end('{}');
  });
  const fake = { srv, seen };
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(Object.assign(fake, { url: `http://127.0.0.1:${srv.address().port}` }))));
}

test('servern mot ett låtsas-Accounted', async () => {
  const fake = await fakeAccounted();
  const port = 5600 + Math.floor(Math.random() * 300);
  const child = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...process.env, PORT: String(port), NO_OPEN: '1', ACCOUNTED_API_URL: fake.url, ACCOUNTED_AUTH_URL: fake.url, ACCOUNTED_API_KEY: '' }, stdio: 'pipe' });
  try {
    await new Promise((r, j) => { child.stdout.on('data', (d) => /körs på/.test(d) && r()); child.on('exit', j); });
    const at = (p, o) => fetch(`http://localhost:${port}/api/accounted/${p}`, o).then(async (r) => ({ status: r.status, body: await r.json() }));
    assert.deepEqual((await at('status')).body, { connected: false, reason: 'no_key' });
    const post = (p, body) => at(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal((await post('key', { key: 'inte-en-nyckel' })).status, 400);
    assert.equal((await post('key', { key: 'gnubok_sk_fel_nyckel_123' })).status, 401);
    const k = await post('key', { key: 'gnubok_sk_testtesttest' });
    assert.equal(k.status, 200);
    assert.equal(k.body.company_name, 'Testfirman');
    assert.ok(!JSON.stringify(k.body).includes('gnubok_sk_'), 'nyckeln skickas aldrig tillbaka');
    const pid = '11111111-1111-1111-1111-111111111111';
    assert.equal((await at('periods')).body.periods[0].id, pid);
    assert.deepEqual((await at(`base?period_id=${pid}`)).body, { R12: 210000, R13: 1500, R14: 0, company_name: 'Testfirman NE' });
    const r = (await at(`readiness?period_id=${pid}`)).body;
    assert.equal(r.trial_balance_balanced, false);
    assert.equal((await at('base?period_id=x')).status, 400);
    const other = await fetch(`http://localhost:${port}/api/accounted/status`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(other.status, 403);
    assert.equal((await fetch(`http://localhost:${port}/server.js`)).status, 403);
    assert.equal((await post('logout', {})).body.connected, false);
    assert.equal((await at('periods')).status, 400);
    // Logga in med Accounted: PKCE, state och en kod som byts mot en nyckel i servern
    const login = await fetch(`http://localhost:${port}/login`, { redirect: 'manual' });
    assert.equal(login.status, 302);
    const auth = new URL(login.headers.get('location'));
    assert.equal(auth.origin + auth.pathname, `${fake.url}/api/mcp-oauth/authorize`);
    assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(auth.searchParams.get('scope'), 'reports:read compliance:read');
    assert.equal(auth.searchParams.get('redirect_uri'), `http://localhost:${port}/callback`);
    fake.challenge = auth.searchParams.get('code_challenge');
    const wrong = await fetch(`http://localhost:${port}/callback?code=kod123&state=fel`, { redirect: 'manual' });
    assert.match(wrong.headers.get('location'), /^\/#koppla-fel=/);
    assert.equal((await at('status')).body.connected, false);
    const again = new URL((await fetch(`http://localhost:${port}/login`, { redirect: 'manual' })).headers.get('location'));
    fake.challenge = again.searchParams.get('code_challenge');
    const cb = await fetch(`http://localhost:${port}/callback?code=kod123&state=${again.searchParams.get('state')}`, { redirect: 'manual' });
    assert.equal(cb.headers.get('location'), '/#inloggad');
    const st = (await at('status')).body;
    assert.equal(st.connected, true);
    assert.ok(!JSON.stringify(st).includes('gnubok_sk_'));
    assert.equal((await at('periods')).body.periods.length, 1);
    await post('logout', {});
    assert.ok(fake.seen.includes('REVOKE'), 'utloggning återkallar inloggningen');
    const apiCalls = fake.seen.filter((s) => !/^(TOKEN|REVOKE)|\/api\/mcp-oauth\//.test(s));
    assert.ok(apiCalls.every((s) => s.startsWith('GET ')), 'bara GET mot bokföringen');
  } finally { child.kill(); fake.srv.close(); }
});

test('skillen: rätt format och samma sida som i roten', () => {
  const md = fs.readFileSync(path.join(__dirname, 'skills/arsskiftet/SKILL.md'), 'utf8');
  const fm = md.match(/^---\n([\s\S]*?)\n---/)[1];
  const get = (k) => (fm.match(new RegExp(`^${k}: (.*)$`, 'm')) || [])[1];
  assert.equal(get('name'), 'arsskiftet');
  assert.ok(get('description').length < 1024);
  assert.equal(get('author'), 'XRay89');
  for (const tool of ['accounted_list_fiscal_periods', 'accounted_get_agent_briefing', 'accounted_year_end_readiness', 'accounted_propose_accruals', 'accounted_preview_ef_declaration']) {
    assert.ok(md.includes(tool), tool);
    assert.ok(html.includes(`'${tool}'`), `sidan använder ${tool}`);
  }
  assert.equal(fs.readFileSync(path.join(__dirname, 'skills/arsskiftet/index.html'), 'utf8'), html, 'kör: cp index.html skills/arsskiftet/index.html');
});
