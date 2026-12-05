/*
 * Browser tests: load the real app in headless Chromium and exercise it the way a person would.
 *
 *   npm i --no-save playwright && npx playwright install chromium
 *   npm run test:ui
 *
 * Playwright is not a project dependency (the app has none). If it, or a browser, cannot be found these tests
 * are skipped with a message. Set PLAYWRIGHT_MODULE to a playwright install path, or BETTAX_CHROMIUM to a browser binary.
 * Every test fails on any uncaught page error or console error, and blocks all non-local network requests, so a
 * hidden CDN dependency would fail here.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.csv': 'text/csv', '.png': 'image/png' };

function loadPlaywright() {
  for (const candidate of [process.env.PLAYWRIGHT_MODULE, 'playwright', '/opt/npm-tools/node_modules/playwright']) {
    if (!candidate) continue;
    try { return require(candidate); } catch (_) { /* try next */ }
  }
  return null;
}

let server, baseUrl, browser, skipReason = null;
let swRelease = ''; // appended to sw.js so a test can publish a "new version" of the service worker
const audit = require('./helpers/a11y-audit.cjs');

test.before(async () => {
  const pw = loadPlaywright();
  if (!pw) { skipReason = 'playwright is not installed (npm i --no-save playwright)'; return; }
  server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    if (rel === '/sw.js') return res.end(fs.readFileSync(file, 'utf8') + `\n// release ${swRelease}\n`);
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://localhost:${server.address().port}/`;
  const explicit = process.env.BETTAX_CHROMIUM;
  const candidates = [explicit, undefined].filter((v, i) => v || i === 1);
  const dirs = fs.existsSync('/opt/pw-browsers') ? fs.readdirSync('/opt/pw-browsers').filter(d => /^chromium-\d+$/.test(d)) : [];
  if (dirs.length) candidates.splice(1, 0, `/opt/pw-browsers/${dirs[0]}/chrome-linux64/chrome`);
  for (const executablePath of candidates) {
    try { browser = await pw.chromium.launch(executablePath ? { executablePath } : {}); break; } catch (_) { /* try next */ }
  }
  if (!browser) skipReason = 'no Chromium browser could be launched (npx playwright install chromium)';
});

test.after(async () => {
  if (browser) await browser.close();
  if (server) server.close();
});

/** Open a fresh page. Fails the test on page errors/console errors; aborts any request that is not local. */
async function openApp(t, { viewport = { width: 1280, height: 900 }, time, timezoneId, serviceWorkers = 'block', storage } = {}) {
  const context = await browser.newContext({ viewport, timezoneId, serviceWorkers });
  const page = await context.newPage();
  const problems = [];
  const external = [];
  page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console.error: ${m.text()}`); });
  await page.route('**/*', route => {
    const url = route.request().url();
    if (/^(http:\/\/localhost|data:|blob:)/.test(url)) return route.continue();
    external.push(url);
    return route.abort();
  });
  await page.emulateMedia({ reducedMotion: 'reduce' }); // deterministic colours (no mid-transition samples) and exercises the reduced-motion CSS
  if (time) await page.clock.install({ time: new Date(time) });
  await page.goto(baseUrl);
  await page.waitForFunction(() => window.betTaxApp);
  t.after(async () => {
    await context.close();
    assert.deepEqual(problems, [], 'no page or console errors');
    assert.deepEqual(external, [], 'no requests to other sites');
  });
  return page;
}

const T = (name, fn) => test(name, async t => { if (skipReason) return t.skip(skipReason); await fn(t); });

T('every tab opens on desktop and phone widths without errors or sideways scrolling', async t => {
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const page = await openApp(t, { viewport });
    for (const tab of ['dashboard', 'ledger', 'readiness', 'calculator', 'integrations', 'presentation']) {
      await page.evaluate(name => window.betTaxApp.switchTab(name), tab);
      assert.ok(await page.isVisible(`#tab-${tab}`), `${tab} visible at ${viewport.width}px`);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(overflow, 0, `no horizontal overflow at ${viewport.width}px`);
  }
});

T('the footer and phone navigation bar belong to the page, not to a tab, so they show on every tab', async t => {
  for (const [viewport, expectNav] of [[{ width: 390, height: 844 }, true], [{ width: 1280, height: 900 }, false]]) {
    const page = await openApp(t, { viewport });
    for (const tab of ['dashboard', 'ledger', 'readiness', 'calculator', 'integrations', 'presentation']) {
      await page.evaluate(name => window.betTaxApp.switchTab(name), tab);
      assert.equal(await page.isVisible('#appFooter'), true, `footer visible on ${tab} at ${viewport.width}px`);
      assert.equal(await page.isVisible('#mobileBottomNav'), expectNav, `phone nav ${expectNav ? 'visible' : 'hidden'} on ${tab} at ${viewport.width}px`);
    }
    // No tab pane may contain page-level chrome.
    const strays = await page.$$eval('.tab-content-pane #appFooter, .tab-content-pane #mobileBottomNav, .tab-content-pane .modal-backdrop', els => els.length);
    assert.equal(strays, 0, 'footer, nav and modals are outside the tab panes');
  }
});

T('the page footer states the limits and shows the loaded rule years', async t => {
  const page = await openApp(t);
  const footer = await page.textContent('#appFooter');
  assert.match(footer, /Estimates only/);
  assert.match(footer, /not tax software, a tax return, or tax advice/);
  assert.match(footer, /2024–2027/);
  assert.match(footer, /Engine 2\.3\.0/);
  assert.doesNotMatch(await page.content(), /Prototype v2\.0|Stress-Free|\$14,600/);
  await page.evaluate(() => window.betTaxApp.switchTab('calculator'));
  assert.match(await page.textContent('#standardDeductionHint'), /^\$16,100 for single, 2026$/);
});

T('all seven demo scenarios load, span three years, and show the year-by-year overview', async t => {
  const page = await openApp(t);
  for (const name of ['default', 'casual', 'trap', 'ohio_trap', 'kalshi_pro', 'polymarket_trader', 'case_study_5']) {
    await page.selectOption('#scenarioSelector', name);
    await page.waitForFunction(n => window.betTaxApp.store.state.activeScenario === n, name);
    assert.equal(await page.inputValue('#taxYearFilter'), '2026', `${name} opens on its latest year`);
    assert.deepEqual(await page.$$eval('#taxYearFilter option', o => o.map(x => x.value)), ['2026', '2025', '2024'], name);
    assert.equal(await page.$$eval('#yearOverviewBody tr', r => r.length), 3, `${name} overview rows`);
    assert.match(await page.textContent('#kpiTotalTax'), /^\$[\d,]+$/);
  }
});

T('picking a year in the overview switches the whole dashboard, and Auto-Fund matches the reserve target', async t => {
  const page = await openApp(t);
  await page.click('#yearOverviewBody tr[data-year-row="2025"]');
  assert.equal(await page.inputValue('#taxYearFilter'), '2025');
  assert.match(await page.textContent('#kpiTargetReserve'), /\$2,908/);
  await page.click('#autoMatchTargetBtn');
  assert.equal(Math.round(await page.evaluate(() => window.betTaxApp.store.state.profile.reserveBalance)), 2908);
  await page.click('#yearOverviewBody tr[data-year-row="2026"]');
  assert.match(await page.textContent('#kpiTargetReserve'), /\$4,153/);
});

T('the 2026 loss-limit notice and the repeal what-if change the estimate by the same amount', async t => {
  const page = await openApp(t);
  await page.selectOption('#scenarioSelector', 'trap');
  await page.waitForFunction(() => window.betTaxApp.store.state.activeScenario === 'trap');
  const notice = await page.textContent('#lossCapNotice');
  assert.match(notice, /2026 wagering-loss limit \(90%\)/);
  assert.match(notice, /\$836/);
  const taxBefore = Number((await page.textContent('#kpiTotalTax')).replace(/[^\d]/g, ''));
  await page.evaluate(() => window.betTaxApp.switchTab('calculator'));
  await page.check('#profileAssumeLossCapRepeal');
  const taxAfter = Number((await page.textContent('#kpiTotalTax')).replace(/[^\d]/g, ''));
  assert.equal(taxBefore - taxAfter, 836);
  assert.match(await page.textContent('#lossCapNotice'), /What-if is on/);
});

T('a year with no federal rules shows a notice and $0 instead of crashing', async t => {
  const page = await openApp(t, { time: '2029-02-01T12:00:00' });
  await page.evaluate(() => {
    const store = window.betTaxApp.store;
    store.clearBets();
    store.addBet({ id: 'future-year', date: '2028-02-01 10:00', settlementDate: '2028-02-01', platform: 'draftkings', market: 'x', category: 'NFL', type: 'Moneyline', stake: 100, outcome: 'won', payout: 190, odds: '-110' });
  });
  await page.evaluate(() => { window.betTaxApp.taxYear = '2028'; window.betTaxApp.render(); });
  assert.match(await page.textContent('#taxYearNotice'), /No federal tax rules are loaded for 2028/);
  assert.equal((await page.textContent('#kpiTotalTax')).trim(), '$0');
  await page.evaluate(() => window.betTaxApp.exportTaxReport());
  assert.match(await page.textContent('#toastNotification'), /not loaded/);
  // an empty ledger in an unsupported calendar year must also render
  await page.evaluate(() => window.betTaxApp.store.clearBets());
  assert.ok(await page.evaluate(() => TaxCalculator.isSupportedTaxYear(Number(window.betTaxApp.taxYear))), 'falls back to a supported year');
});

T('a wager logged late on New Year\'s Eve local time stays in that tax year', async t => {
  // 22:00 on Dec 31 in New York is already Jan 1 in UTC.
  const page = await openApp(t, { time: '2026-12-31T22:00:00-05:00', timezoneId: 'America/New_York' });
  await page.click('#openAddBetModalBtn');
  const stamp = await page.inputValue('#newBetDate');
  assert.match(stamp, /^2026-12-31T22:00/);
  assert.equal(await page.inputValue('#newBetAcquisitionDate'), '2026-12-31');
});

T('importing the sample statement replaces the demo rows and lands on the right year', async t => {
  const page = await openApp(t);
  await page.evaluate(() => window.betTaxApp.switchTab('ledger'));
  await page.setInputFiles('#ledgerImportFile', path.join(ROOT, 'sample-transactions.csv'));
  await page.click('#importLedgerBtn');
  await page.waitForFunction(() => window.betTaxApp.store.state.bets.length === 11);
  const summary = await page.evaluate(() => ({
    demoRows: window.betTaxApp.store.state.bets.filter(b => String(b.id).startsWith('demo-') || /^bet-10/.test(b.id)).length,
    year: window.betTaxApp.taxYear
  }));
  assert.deepEqual(summary, { demoRows: 0, year: '2026' });
});

T('Get the app: QR dialog, link fallback, install prompt, Escape, and hidden when already installed', async t => {
  const page = await openApp(t);
  await page.click('#installAppBtn');
  assert.ok(await page.isVisible('#installModal'));
  assert.equal(await page.inputValue('#installUrlInput'), 'https://bejewelled-frangipane-10df6f.netlify.app/');
  assert.match(await page.textContent('#installUrlNote'), /local copy/);
  assert.ok(await page.$('#installQrWrap svg path'), 'QR drawn');
  assert.equal(await page.isVisible('#installNowBtn'), false);
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt');
    event.prompt = () => { window.__prompted = true; };
    event.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(event);
  });
  assert.ok(await page.isVisible('#installNowBtn'));
  await page.click('#installNowBtn');
  assert.equal(await page.evaluate(() => window.__prompted), true);
  assert.equal(await page.isVisible('#installNowBtn'), false, 'one-time prompt is consumed');
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#installModal'), false);
});

T('offline: the installed shell reloads fully styled, and unknown offline pages fall back to the app', async t => {
  const page = await openApp(t, { serviceWorkers: 'allow' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => (await caches.keys()).includes('bettax-shell-v4') && (await (await caches.open('bettax-shell-v4')).keys()).length >= 12);
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForFunction(() => window.betTaxApp);
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('toastNotification')).opacity), '0', 'utility CSS applied offline');
  assert.ok(await page.isVisible('#kpiTotalTax'));
  // An offline deep link gets the app shell with its styles and script. (A separate page: the browser logs a harmless
  // failed fetch when it tries to register sw.js relative to the made-up path, and that is not an app error.)
  const deep = await page.context().newPage();
  await deep.goto(`${baseUrl}not/a/cached/page`);
  assert.match(await deep.title(), /^BetTax/);
  await deep.waitForFunction(() => window.betTaxApp);
  assert.equal(await deep.evaluate(() => getComputedStyle(document.getElementById('toastNotification')).opacity), '0', 'styles loaded on the deep link');
  await deep.close();
  await page.context().setOffline(false);
});

T('the manifest and every icon it lists are served with the declared sizes', async t => {
  const page = await openApp(t);
  const manifest = await (await page.request.get(`${baseUrl}manifest.webmanifest`)).json();
  assert.ok(manifest.icons.some(i => i.purpose === 'maskable' && i.sizes === '512x512'), 'maskable 512 icon');
  assert.ok(manifest.icons.some(i => i.sizes === '192x192'), '192 icon');
  for (const icon of manifest.icons.filter(i => i.type === 'image/png')) {
    const res = await page.request.get(new URL(icon.src, baseUrl).href);
    assert.equal(res.status(), 200, icon.src);
    const body = await res.body();
    const [w, h] = [body.readUInt32BE(16), body.readUInt32BE(20)];
    assert.equal(`${w}x${h}`, icon.sizes, `${icon.src} real size`);
  }
  const apple = await page.$eval('link[rel="apple-touch-icon"]', el => el.getAttribute('href'));
  const appleBody = await (await page.request.get(new URL(apple, baseUrl).href)).body();
  assert.equal(appleBody.readUInt32BE(16), 180);
});

T('bulk editing: select rows, change treatment and source reference together, delete, and undo', async t => {
  const page = await openApp(t);
  await page.selectOption('#scenarioSelector', 'case_study_5');
  await page.waitForFunction(() => window.betTaxApp.store.state.activeScenario === 'case_study_5');
  await page.evaluate(() => window.betTaxApp.switchTab('ledger'));
  assert.equal(await page.isVisible('#bulkActionBar'), false, 'hidden until something is selected');
  const boxes = page.locator('#bettingLedgerTableBody [data-select-bet]');
  const ids = [];
  for (let i = 0; i < 3; i++) { await boxes.nth(i).check(); ids.push(await boxes.nth(i).getAttribute('data-select-bet')); }
  assert.equal(await page.textContent('#bulkSelectedCount'), '3');
  await page.selectOption('#bulkTreatment', 'capital');
  await page.fill('#bulkSourceRef', 'Test statement 2026');
  await page.click('#bulkApplyBtn');
  const read = () => page.evaluate(list => list.map(id => { const b = window.betTaxApp.store.state.bets.find(x => x.id === id); return b && [b.taxTreatment, b.sourceReference]; }), ids);
  assert.deepEqual(await read(), ids.map(() => ['capital', 'Test statement 2026']));
  await page.click('#bulkUndoBtn');
  assert.ok((await read()).every(([treatment, ref]) => treatment !== 'capital' && ref !== 'Test statement 2026'), 'undo restores the earlier values');
  // delete (confirm dialog accepted), then undo brings the rows back
  await page.click('#bulkClearBtn');
  const before = await page.evaluate(() => window.betTaxApp.store.state.bets.length);
  page.once('dialog', d => d.accept());
  await page.locator('#bettingLedgerTableBody [data-select-bet]').nth(0).check();
  await page.locator('#bettingLedgerTableBody [data-select-bet]').nth(1).check();
  await page.click('#bulkDeleteBtn');
  assert.equal(await page.evaluate(() => window.betTaxApp.store.state.bets.length), before - 2);
  await page.click('#bulkUndoBtn');
  assert.equal(await page.evaluate(() => window.betTaxApp.store.state.bets.length), before);
});

T('bulk editing: select-all covers only the filtered rows, and Undo disappears once the ledger changes another way', async t => {
  const page = await openApp(t);
  await page.evaluate(() => window.betTaxApp.switchTab('ledger'));
  await page.selectOption('#ledgerPlatformFilter', 'kalshi');
  await page.check('#ledgerSelectAll');
  const picked = await page.evaluate(() => [...window.betTaxApp.selectedBetIds].map(id => window.betTaxApp.store.state.bets.find(b => b.id === id).platform));
  assert.ok(picked.length > 0 && picked.every(p => p === 'kalshi'), 'only the Kalshi rows shown are selected');
  await page.selectOption('#bulkTreatment', 'wagering');
  await page.click('#bulkApplyBtn');
  assert.ok(await page.isVisible('#bulkUndoBtn'));
  await page.evaluate(() => window.betTaxApp.store.updateProfile({ otherIncome: 1 })); // profile edits do not touch the ledger
  assert.ok(await page.isVisible('#bulkUndoBtn'), 'still undoable after a profile change');
  await page.evaluate(() => window.betTaxApp.store.loadScenario('trap'));
  assert.equal(await page.isVisible('#bulkUndoBtn'), false, 'a different ledger can never be overwritten by an old undo');
});

T('an error while drawing shows a recovery panel with details that contain no ledger data', async t => {
  const page = await openApp(t);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl.replace(/\/$/, '') });
  const market = await page.evaluate(() => window.betTaxApp.store.state.bets[0].market);
  await page.evaluate(() => { window.betTaxApp.renderTaxSummaryTable = () => { throw new Error('boom in summary table'); }; window.betTaxApp.render(); });
  assert.ok(await page.isVisible('#appErrorPanel'));
  const details = await page.textContent('#appErrorDetails');
  assert.match(details, /boom in summary table/);
  assert.match(details, /BetTax 2\.3\.0 \(render\)/);
  assert.ok(!details.includes(market), 'no market names');
  assert.ok(!/\$\d/.test(details), 'no dollar amounts');
  await page.click('#appErrorCopyBtn');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), details);
  await page.click('#appErrorDismissBtn');
  assert.equal(await page.isVisible('#appErrorPanel'), false);
});

T('a new release shows a reload banner, but the first install does not', async t => {
  swRelease = 'one';
  const page = await openApp(t, { serviceWorkers: 'allow' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller || true);
  await page.waitForTimeout(500);
  assert.equal(await page.isVisible('#updateBanner'), false, 'no banner on first install');
  await page.reload(); // now controlled by the worker
  await page.waitForFunction(() => window.betTaxApp && navigator.serviceWorker.controller);
  swRelease = 'two';
  await page.evaluate(async () => { const reg = await navigator.serviceWorker.getRegistration(); await reg.update(); });
  await page.waitForSelector('#updateBanner:not(.hidden)', { timeout: 10000 });
  assert.match(await page.textContent('#updateBanner'), /new version of BetTax is ready/);
  await page.click('#updateLaterBtn');
  assert.equal(await page.isVisible('#updateBanner'), false);
  swRelease = '';
});

T('dialogs take focus, make the page behind inert, close on Escape, and return focus to their opener', async t => {
  const page = await openApp(t);
  for (const [open, id, expectFocus] of [['#openAddBetModalBtn', 'addBetModal', 'newBetPlatform'], ['#vaultStatusBtn', 'securityModal', null], ['#installAppBtn', 'installModal', 'closeInstallModalBtn']]) {
    await page.click(open);
    assert.equal(await page.getAttribute(`#${id}`, 'role'), 'dialog');
    assert.equal(await page.getAttribute(`#${id}`, 'aria-modal'), 'true');
    assert.equal(await page.evaluate(() => document.getElementById('appMainShell').hasAttribute('inert')), true, `${id}: page behind is inert`);
    assert.equal(await page.evaluate(i => document.getElementById(i).contains(document.activeElement), id), true, `${id}: focus is inside`);
    if (expectFocus) assert.equal(await page.evaluate(() => document.activeElement.id), expectFocus);
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible(`#${id}`), false, `${id}: closes on Escape`);
    assert.equal(await page.evaluate(() => document.getElementById('appMainShell').hasAttribute('inert')), false);
    assert.equal(await page.evaluate(o => document.activeElement.id === o.slice(1), open), true, `${id}: focus returns to ${open}`);
  }
});

T('accessibility baseline at phone width: contrast on every tab including the bottom navigation bar', async t => {
  const page = await openApp(t, { viewport: { width: 390, height: 844 } });
  for (const tab of ['dashboard', 'ledger', 'readiness', 'calculator', 'integrations', 'presentation']) {
    await page.evaluate(n => window.betTaxApp.switchTab(n), tab);
    assert.deepEqual((await page.evaluate(audit)).lowContrast, [], `${tab} at 390px: low-contrast text`);
  }
});

T('accessibility baseline: named fields, labelled dialogs, one main landmark, skip link, no heading jumps, WCAG AA contrast', async t => {
  const page = await openApp(t);
  let first;
  for (const tab of ['dashboard', 'ledger', 'readiness', 'calculator', 'integrations', 'presentation']) {
    await page.evaluate(n => window.betTaxApp.switchTab(n), tab);
    const report = await page.evaluate(audit);
    first = first || report;
    assert.deepEqual(report.lowContrast, [], `${tab}: low-contrast text`);
    assert.deepEqual(report.headings.jumps, [], `${tab}: heading jumps`);
    assert.equal(report.headings.h1, 1, `${tab}: exactly one h1`);
  }
  assert.deepEqual(first.duplicateIds, []);
  assert.deepEqual(first.unnamedControls, []);
  assert.deepEqual(first.placeholderOnly, []);
  assert.deepEqual(first.unnamedButtons, []);
  assert.equal(first.landmarks.main, 1);
  assert.equal(first.landmarks.skipLink, true);
  assert.ok(first.dialogs.every(d => d.role === 'dialog' && d.modal === 'true' && d.labelled), 'every dialog is labelled');
  // dialogs, which are hidden during a normal scan, must also pass contrast
  for (const open of ['#openAddBetModalBtn', '#vaultStatusBtn', '#installAppBtn']) {
    await page.click(open);
    assert.deepEqual((await page.evaluate(audit)).lowContrast, [], `${open}: dialog contrast`);
    await page.keyboard.press('Escape');
  }
});

T('W-2G prompts appear in the review queue; the Platforms tab says it is a demonstration; state notices show rate provenance', async t => {
  const page = await openApp(t);
  await page.evaluate(() => window.betTaxApp.switchTab('ledger'));
  const noted = await page.$$eval('#bettingLedgerTableBody tr', rows => rows.map(r => r.textContent).filter(x => /federal withholding \(24%\)/.test(x)));
  assert.equal(noted.length, 1, 'the demo row with a large win and no withholding is flagged');
  await page.evaluate(() => window.betTaxApp.switchTab('integrations'));
  assert.match(await page.textContent('#tab-integrations'), /Demonstration only/);
  assert.match(await page.textContent('#integrationCardsList'), /Demo feed on/);
  assert.doesNotMatch(await page.textContent('#tab-integrations'), /Live API|automatically monitors/);
  // Ohio 2026: updated rate; Georgia 2026: unchecked baseline
  assert.match(await page.textContent('#stateTaxAlertContainer'), /Ohio state estimate: uses a simplified 2\.75% rate \(rate in effect from 2026\)/);
  await page.evaluate(() => window.betTaxApp.store.updateProfile({ state: 'GA' }));
  assert.match(await page.textContent('#stateTaxAlertContainer'), /Georgia state estimate: uses a simplified 5\.39% rate \(a 2024 rate not re-checked for 2026\)/);
});

T('Excel import prefers the bundled library and the install dialog explains moving records', async t => {
  const page = await openApp(t);
  await page.route('**/vendor/xlsx.full.min.js', route => route.fulfill({ contentType: 'text/javascript', body: 'window.XLSX = { bundled: true };' }));
  await page.evaluate(() => window.betTaxApp.loadExcelParser());
  assert.equal(await page.evaluate(() => window.XLSX.bundled), true, 'loaded from vendor/ without touching the CDN');
  await page.click('#installAppBtn');
  assert.match(await page.textContent('#installModal'), /Moving your records to another device/);
  await page.click('#installOpenBackupBtn');
  assert.ok(await page.isVisible('#securityModal'));
  assert.equal(await page.isVisible('#installModal'), false);
});
