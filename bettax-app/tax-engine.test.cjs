const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { TaxCalculator, BetTaxStore, BetTaxApp, DataIntegrationService, VaultCrypto, buildDemoScenario, QrEncoder, W2G_RULES, STATE_RATE_CHANGES, getInstallLink, APP_PUBLIC_URL, FEDERAL_TAX_YEAR_RULES } = require('./app.js');

const profile = overrides => ({
  state: 'FL', filingStatus: 'single', otherIncome: 100000,
  gamblingWinnings: 0, gamblingLosses: 0, federalWithholding: 0,
  otherItemizedDeductions: 0, reserveBalance: 0, taxYear: 2026,
  ...overrides
});

test('federal marginal brackets use the requested tax year', () => {
  assert.equal(TaxCalculator.computeBracketsTax(50000, 'single', 2024), 6053);
  assert.equal(TaxCalculator.computeBracketsTax(50000, 'single', 2025), 5914);
  assert.equal(TaxCalculator.computeBracketsTax(50000, 'single', 2026), 5752);
  assert.equal(TaxCalculator.computeBracketsTax(100000, 'mfj', 2026), 11504);
  assert.equal(TaxCalculator.computeBracketsTax(70000, 'hoh', 2026), 8301);
});

test('unsupported tax years fail closed instead of reusing a stale table', () => {
  assert.throws(() => TaxCalculator.calculate(profile({ taxYear: 2023 })), /not loaded/);
});

test('IRC 165(d) loss allowance changes from 100% in 2025 to 90% in 2026', () => {
  const common = { otherIncome: 100000, otherItemizedDeductions: 30000, gamblingWinnings: 20000, gamblingLosses: 10000 };
  const result2025 = TaxCalculator.calculate(profile({ ...common, taxYear: 2025 }));
  const result2026 = TaxCalculator.calculate(profile({ ...common, taxYear: 2026 }));
  assert.equal(result2025.deductibleGamblingLosses, 10000);
  assert.equal(result2026.deductibleGamblingLosses, 9000);
  assert.equal(result2026.federalTaxableWithGambling - result2025.federalTaxableWithGambling, 1000);
});

test('wagering loss deduction is capped by gross wagering gains', () => {
  const result = TaxCalculator.calculate(profile({ gamblingWinnings: 5000, gamblingLosses: 20000, otherItemizedDeductions: 40000 }));
  assert.equal(result.deductibleGamblingLosses, 5000);
});

test('losses do not reduce federal taxable income unless itemizing beats the standard deduction', () => {
  const result = TaxCalculator.calculate(profile({ gamblingWinnings: 10000, gamblingLosses: 8000, otherItemizedDeductions: 0 }));
  assert.equal(result.takesItemized, false);
  assert.equal(result.actualDeductionUsed, 16100);
  assert.equal(result.lossSwallowedByStandardDeduction, true);
});

test('federal withholding reduces the estimated balance due but not tax liability', () => {
  const noCredit = TaxCalculator.calculate(profile({ gamblingWinnings: 10000 }));
  const withCredit = TaxCalculator.calculate(profile({ gamblingWinnings: 10000, federalWithholding: 700 }));
  assert.equal(withCredit.totalGamblingTax, noCredit.totalGamblingTax);
  assert.equal(noCredit.netTaxDueAtFiling - withCredit.netTaxDueAtFiling, 700);
});

test('ledger aggregation assigns settled records by settlement year and preserves classification provenance', () => {
  const ledger = [
    { id: 'w26', platform: 'draftkings', type: 'Parlay', taxTreatment: 'wagering', outcome: 'won', settlementDate: '2026-01-02', stake: 100, payout: 250, withholding: 10 },
    { id: 'w26-loss', platform: 'fanduel', type: 'Straight', taxTreatment: 'wagering', outcome: 'lost', settlementDate: '2026-02-02', stake: 25, payout: 0, fees: 2 },
    { id: 'w25', platform: 'fanduel', taxTreatment: 'wagering', outcome: 'lost', settlementDate: '2025-12-31', stake: 90, payout: 0 },
    { id: 'p26', platform: 'polymarket', type: 'Binary Option (USDC)', taxTreatment: 'review', outcome: 'won', settlementDate: '2026-03-01', stake: 50, payout: 80 }
  ];
  const annual = TaxCalculator.calculateAnnualLedger(profile(), ledger, 2026);
  assert.equal(annual.totals.gamblingWinnings, 150);
  assert.equal(annual.totals.gamblingLosses, 27);
  assert.equal(annual.totals.federalWithholding, 10);
  assert.equal(annual.totals.predictionNetGain, 30);
  assert.equal(annual.auditRecords.length, 3);
  assert.equal(annual.warnings.length, 1);
  assert.equal(annual.combined.auditTrail[0].step, 'ledger-aggregation');
});

test('future-dated settled rows are excluded from the tax estimate and called out in the audit warnings', () => {
  const tomorrow = new Date(Date.now() + 86400000);
  const date = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  const annual = TaxCalculator.calculateAnnualLedger(profile(), [
    { id: 'future', platform: 'draftkings', taxTreatment: 'wagering', outcome: 'won', settlementDate: date, stake: 100, payout: 250 }
  ], tomorrow.getFullYear());
  assert.equal(annual.totals.gamblingWinnings, 0);
  assert.equal(annual.auditRecords.length, 0);
  assert.match(annual.warnings[0], /future settlement date/);
});

test('calculation result contains formula, inputs, result, rule source IDs, and state-proxy limitation', () => {
  const result = TaxCalculator.calculate(profile({ state: 'OH', gamblingWinnings: 10000, gamblingLosses: 5000 }));
  assert.equal(result.taxEngineVersion, '2.3.0');
  assert.equal(result.baseStateTax, result.baseGrossIncome * result.stateInfo.rate);
  assert.equal(Number.isFinite(result.baseStateTax + result.incrementalStateTax), true);
  assert.equal(result.grossWinnings, 10000);
  assert.equal(result.grossLosses, 5000);
  assert.ok(result.auditTrail.some(step => step.step === 'wagering-loss-cap' && step.inputs.lossDeductionRate === 0.9));
  const stateStep = result.auditTrail.find(step => step.step === 'state-estimate');
  assert.match(stateStep.limitation, /not a state return calculation/);
});

test('every scenario loads a three-year ledger whose 2026 totals match the scenario\'s stated figures', () => {
  const values = new Map();
  global.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  // [scenario, state, wagering wins, wagering losses, W-2G withholding, prediction net]
  const scenarios = [
    ['casual', 'NV', 3200, 1800, 0, 0],
    ['trap', 'CA', 40000, 38000, 1248, 0],
    ['ohio_trap', 'OH', 25000, 24000, 1248, 0],
    ['kalshi_pro', 'FL', 0, 0, 0, 19300],
    ['polymarket_trader', 'NY', 0, 0, 0, 18300],
    ['case_study_5', 'OH', 30000, 28000, 0, 0],
    ['default', 'OH', 22400, 19900, 1320, 8600]
  ];
  for (const [name, state, wins, losses, withholding, predictionNet] of scenarios) {
    const store = new BetTaxStore();
    store.loadScenario(name);
    assert.equal(store.state.activeScenario, name, `${name} active scenario`);
    assert.equal(store.state.profile.state, state, `${name} state`);
    assert.equal(store.state.autoSyncWinnings, true, `${name} is ledger-driven`);
    const years = [...new Set(store.state.bets.map(b => String(b.settlementDate || b.date).slice(0, 4)))].sort();
    assert.deepEqual(years, ['2024', '2025', '2026'], `${name} spans three tax years`);
    const ledger = TaxCalculator.calculateAnnualLedger(store.state.profile, store.state.bets, 2026);
    assert.equal(Math.round(ledger.totals.gamblingWinnings * 100) / 100, wins, `${name} 2026 wagering wins`);
    assert.equal(Math.round(ledger.totals.gamblingLosses * 100) / 100, losses, `${name} 2026 wagering losses`);
    assert.equal(ledger.totals.federalWithholding, withholding, `${name} 2026 withholding`);
    assert.equal(Math.round(ledger.totals.predictionNetGain * 100) / 100, predictionNet, `${name} 2026 prediction net`);
    for (const bet of store.state.bets) {
      assert.ok(String(bet.date).slice(0, 10) <= '2026-11-30', `${name} ${bet.id} is not future-dated`);
      if (bet.outcome === 'won') assert.ok(bet.payout > bet.stake, `${name} ${bet.id} winner pays more than its stake`);
    }
    assert.equal(new Set(store.state.bets.map(b => b.id)).size, store.state.bets.length, `${name} ids are unique`);
    assert.doesNotThrow(() => TaxCalculator.calculateMultiYearSummary(store.state.profile, store.state.bets), `${name} summarizes`);
  }
  delete global.localStorage;
});

test('demo ledgers are deterministic', () => {
  const a = JSON.stringify(buildDemoScenario('trap').bets);
  const b = JSON.stringify(buildDemoScenario('trap').bets);
  assert.equal(a, b);
});

test('capital-loss carryforward chains across ledger years and honors the manual-only switch', () => {
  const { profile, bets } = buildDemoScenario('kalshi_pro');
  const chain = TaxCalculator.calculateCarryforwardChain(profile, bets, 2026);
  assert.deepEqual(chain.years, [2024, 2025, 2026]);
  assert.equal(chain.byYear[2024].carryOut, 0);
  assert.equal(chain.byYear[2025].carryIn, 0);
  assert.equal(chain.byYear[2025].carryOut, 4400, '2025 loss of $7,400 less the $3,000 MFJ offset');
  assert.equal(chain.byYear[2026].carryIn, 4400);
  assert.equal(chain.byYear[2026].carryOut, 0, 'fully absorbed by 2026 gains');
  const summary = TaxCalculator.calculateMultiYearSummary(profile, bets);
  const withChain = summary.find(r => r.taxYear === 2026).estimatedTax;
  const manual = TaxCalculator.calculateMultiYearSummary({ ...profile, autoCarryforward: false }, bets).find(r => r.taxYear === 2026).estimatedTax;
  assert.ok(withChain < manual, 'carrying the 2025 loss lowers the 2026 estimate');
  const entering = TaxCalculator.calculateCarryforwardChain({ ...profile, capitalLossCarryforwardIn: 1000 }, bets, 2026);
  assert.equal(entering.byYear[2024].carryIn, 1000, 'manual figure enters the earliest ledger year');
});

test('an unused carryover keeps being used in a year with no contract activity', () => {
  const bets = [
    { id: 'a', date: '2024-03-01', settlementDate: '2024-03-01', platform: 'polymarket', outcome: 'lost', stake: 10000, payout: 0, taxTreatment: 'capital' },
    { id: 'b', date: '2026-03-01', settlementDate: '2026-03-01', platform: 'draftkings', outcome: 'lost', stake: 100, payout: 0, taxTreatment: 'wagering' }
  ].map(b => ({ costBasis: b.stake, proceeds: b.payout, fees: 0, ...b }));
  const chain = TaxCalculator.calculateCarryforwardChain(profile({ taxYear: 2024 }), bets, 2026);
  assert.deepEqual(chain.years, [2024, 2025, 2026]);
  assert.equal(chain.byYear[2024].carryOut, 7000);
  assert.equal(chain.byYear[2025].carryOut, 4000, 'gap year still absorbs $3,000');
  assert.equal(chain.byYear[2026].carryIn, 4000);
});

test('long-term contract holdings are taxed in the long-term bucket', () => {
  const { profile: p, bets } = buildDemoScenario('polymarket_trader');
  const ledger = TaxCalculator.calculateAnnualLedger(p, bets, 2026);
  assert.equal(ledger.totals.longTermNet, 6000);
  assert.ok(ledger.prediction.predictionBreakdown.longTermCapitalTax >= 0);
});

test('the 2026 wagering-loss limit has a measurable cost and a what-if switch that is off by default', () => {
  const inputs = { otherIncome: 100000, otherItemizedDeductions: 30000, gamblingWinnings: 20000, gamblingLosses: 10000 };
  const impact = TaxCalculator.calculateLossCapImpact(profile({ ...inputs, taxYear: 2026 }));
  assert.equal(impact.applies, true);
  assert.equal(impact.lostDeduction, 1000);
  assert.ok(impact.extraFederalTax > 0);
  assert.equal(TaxCalculator.calculateLossCapImpact(profile({ ...inputs, taxYear: 2025 })).applies, false);
  const law = TaxCalculator.calculate(profile({ ...inputs, taxYear: 2026 }));
  const whatIf = TaxCalculator.calculate(profile({ ...inputs, taxYear: 2026, assumeLossCapRepeal: true }));
  assert.equal(law.deductibleGamblingLosses, 9000);
  assert.equal(whatIf.deductibleGamblingLosses, 10000);
  assert.equal(whatIf.lossCapRepealAssumed, true);
  assert.equal(law.lossCapRepealAssumed, false);
  assert.ok(whatIf.auditTrail.find(s => s.step === 'wagering-loss-cap').sourceIds.includes('APP-SCENARIO-LOSS-CAP-REPEAL'));
  assert.equal(TaxCalculator.calculate(profile({ ...inputs, taxYear: 2025, assumeLossCapRepeal: true })).lossCapRepealAssumed, false, 'no effect where law is already 100%');
  const ledger = TaxCalculator.calculateAnnualLedger(profile({ ...inputs, taxYear: 2026, assumeLossCapRepeal: true }), [], 2026);
  assert.ok(ledger.warnings.some(w => /not current law|proposal/.test(w)));
});

test('unsupported years are detectable and never reach the chain or the engine silently', () => {
  assert.equal(TaxCalculator.isSupportedTaxYear(2026), true);
  assert.equal(TaxCalculator.isSupportedTaxYear(2027), true);
  assert.equal(TaxCalculator.isSupportedTaxYear(2023), false);
  assert.equal(TaxCalculator.isSupportedTaxYear(2028), false);
  assert.deepEqual(TaxCalculator.getSupportedTaxYears(), [2024, 2025, 2026, 2027]);
  assert.equal(TaxCalculator.getLatestSupportedTaxYear(), 2027);
  const old = { id: 'x', date: '2023-05-01', settlementDate: '2023-05-01', platform: 'draftkings', outcome: 'won', stake: 100, payout: 190, costBasis: 100, proceeds: 190, fees: 0 };
  assert.deepEqual(TaxCalculator.calculateCarryforwardChain(profile({}), [old]).years, []);
  assert.throws(() => TaxCalculator.calculateAnnualLedger(profile({}), [old], 2023), /not loaded/);
  assert.throws(() => TaxCalculator.calculate(profile({ taxYear: 2028 })), /not loaded/);
});

test('2027 federal tables reproduce the base-tax figures printed in Rev. Proc. 2026-35', () => {
  const tax = (income, status) => TaxCalculator.computeBracketsTax(income, status, 2027);
  const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 0.005, `${label}: ${actual} vs ${expected}`);
  near(tax(264550, 'single'), 60349, 'single, start of 35%');
  near(tax(264550, 'mfs'), 60349, 'MFS, start of 35%');
  near(tax(396825, 'mfs'), 106645.25, 'MFS, start of 37%');
  near(tax(218250, 'mfj'), 37098, 'MFJ, start of 24%');
  near(tax(416650, 'mfj'), 84714, 'MFJ, start of 32%');
  near(tax(529100, 'mfj'), 120698, 'MFJ, start of 35%');
  near(tax(264550, 'hoh'), 58480, 'HOH, start of 35%');
  assert.deepEqual(FEDERAL_TAX_YEAR_RULES[2027].standardDeductions, { single: 16600, mfs: 16600, mfj: 33200, hoh: 24925 });
  assert.equal(FEDERAL_TAX_YEAR_RULES[2027].lossDeductionRate, 0.9);
  // Long-term gain stacked on $0 of ordinary income: 0% to $51,050, then 15%.
  near(TaxCalculator.computeStackedLongTermTax(0, 60000, 'single', 2027), (60000 - 51050) * 0.15, '2027 LTCG single');
  near(TaxCalculator.computeStackedLongTermTax(0, 110000, 'mfj', 2027), (110000 - 102100) * 0.15, '2027 LTCG MFJ');
});

test('2027 activity flows through the ledger, the carryforward chain, and the 90% limit', (t) => {
  // Rows dated in the future are excluded by design, so pin the clock to after the activity.
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-09-01T12:00:00') });
  const mk = (id, date, platform, outcome, stake, payout, treatment) => ({ id, date, settlementDate: date, platform, outcome, stake, payout, costBasis: stake, proceeds: payout, fees: 0, taxTreatment: treatment, acquisitionDate: date, sourceReference: id });
  const bets = [
    mk('a', '2026-06-01', 'kalshi', 'lost', 9000, 0, 'capital'),
    mk('b', '2027-03-01', 'kalshi', 'won', 5000, 8000, 'capital'),
    mk('c', '2027-04-01', 'draftkings', 'won', 100, 20100, 'wagering'),
    mk('d', '2027-05-01', 'draftkings', 'lost', 10000, 0, 'wagering')
  ];
  const p = profile({ taxYear: 2027, otherIncome: 100000, otherItemizedDeductions: 30000, state: 'FL' });
  const chain = TaxCalculator.calculateCarryforwardChain(p, bets, 2027);
  assert.deepEqual(chain.years, [2026, 2027]);
  assert.equal(chain.byYear[2026].carryOut, 6000, '$9,000 loss less the $3,000 limit');
  assert.equal(chain.byYear[2027].carryIn, 6000);
  const y = chain.byYear[2027].ledger;
  assert.equal(y.totals.gamblingWinnings, 20000);
  assert.equal(y.combined.deductibleGamblingLosses, 9000, '2027 keeps the 90% wagering-loss limit');
  assert.equal(y.lossCapImpact.applies, true);
  assert.equal(y.combined.taxYear, 2027);
});

test('calendar dates are normalized without time-zone shifts and invalid dates are rejected', () => {
  const { execFileSync } = require('node:child_process');
  const script = "const {DataIntegrationService:D}=require('./app.js');console.log(JSON.stringify([D.normalizeDate('1/1/2026'),D.normalizeDate('12/31/2025'),D.normalizeDate('2026-01-01 23:59'),D.normalizeDate('2/30/2026'),D.normalizeDate('7/4/26'),D.normalizeDate('2026/03/09'),D.normalizeDate(46035)]))";
  for (const tz of ['Asia/Tokyo', 'America/New_York', 'Pacific/Auckland', 'UTC']) {
    const out = JSON.parse(execFileSync(process.execPath, ['-e', script], { cwd: __dirname, env: { ...process.env, TZ: tz } }).toString());
    assert.deepEqual(out, ['2026-01-01', '2025-12-31', '2026-01-01', '', '2026-07-04', '2026-03-09', '2026-01-13'], tz);
  }
  assert.equal(DataIntegrationService.normalizeDate(1768478400), DataIntegrationService.normalizeDate(1768478400 * 1000), 'epoch seconds and milliseconds agree');
});

test('bundled demo rows are replaced when real statement rows are saved, and recognized by id', () => {
  const values = new Map();
  global.localStorage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  const store = new BetTaxStore();
  assert.equal(store.hasUserLedgerData(), false);
  store.addBet({ id: 'real-1', date: '2026-02-01 10:00', platform: 'draftkings', market: 'Real', stake: 10, payout: 20, outcome: 'won', sourceReference: 'DK-REAL-1' });
  assert.equal(store.hasUserLedgerData(), true);
  const reloaded = new BetTaxStore();
  assert.deepEqual(reloaded.state.bets.map(b => b.id), ['real-1']);
  delete global.localStorage;
});

test('year-end statement totals are pre-filled for demo years and one year shows a deliberate difference', () => {
  const { reconciliation } = buildDemoScenario('default');
  assert.ok(reconciliation['2024'].sportsbookWins > 0 && reconciliation['2025'].contractBasis > 0);
  assert.deepEqual(Object.keys(reconciliation['2026']), ['sportsbookWins']);
});

test('generated stylesheet is current and every utility class used by the app resolves', () => {
  const { execFileSync } = require('node:child_process');
  assert.doesNotThrow(() => execFileSync(process.execPath, [path.join(__dirname, 'tools', 'build-css.cjs'), '--check'], { cwd: __dirname, stdio: 'pipe' }));
});

test('statement import validates rows, avoids filename-based duplicates, and preserves totals', () => {
  const rows = Array.from({ length: 11 }, (_, index) => {
    const profit = index === 10 ? 1540.54 : 1000;
    return {
      Date: '2026-01-15', Platform: 'DraftKings', Market: `Test wager ${index + 1}`,
      Stake: 100, Payout: 100 + profit, Outcome: 'won', Withholding: index < 10 ? 192 : 0
    };
  });
  const originalName = DataIntegrationService.validateAndTransform(rows, 'statement.csv');
  const freshName = DataIntegrationService.validateAndTransform(rows, 'renamed-statement.csv');
  assert.equal(originalName.accepted.length, 11);
  assert.equal(originalName.exceptions.length, 0);
  assert.equal(freshName.accepted.length, 11);
  assert.equal(freshName.exceptions.length, 0);
  assert.deepEqual(
    DataIntegrationService.identityKeys(originalName.accepted[0]).filter(key => key.startsWith('row:')),
    DataIntegrationService.identityKeys(freshName.accepted[0]).filter(key => key.startsWith('row:'))
  );

  const annual = TaxCalculator.calculateAnnualLedger(profile(), originalName.accepted, 2026);
  assert.equal(annual.totals.gamblingWinnings, 11540.54);
  assert.equal(annual.totals.federalWithholding, 1920);

  const values = new Map();
  global.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const app = new BetTaxApp();
  assert.doesNotThrow(() => app.getBetReviewIssues(originalName.accepted[0]));
  app.store.state.bets = originalName.accepted;
  app.taxYear = '2026';
  const downloads = [];
  app.downloadTaxFile = (content, name, type) => downloads.push({ content, name, type });
  assert.doesNotThrow(() => app.exportCsv());
  assert.doesNotThrow(() => app.exportTaxReport());
  assert.equal(downloads.length, 2);
  assert.match(downloads[0].content, /1540\.54/);
  assert.match(downloads[1].content, /\$11,540\.54/);
  delete global.localStorage;
});

test('the supplied 11-row sample imports with the referenced totals and export data', async () => {
  const csv = fs.readFileSync(path.join(__dirname, 'sample-transactions.csv'), 'utf8');
  const rows = DataIntegrationService.parseCsv(csv);
  const result = DataIntegrationService.validateAndTransform(rows, 'sample-transactions.csv');
  assert.equal(result.accepted.length, 11);
  assert.deepEqual(result.exceptions, []);
  const annual = TaxCalculator.calculateAnnualLedger(profile(), result.accepted, 2026);
  const netProfit = Number((annual.totals.gamblingWinnings - annual.totals.gamblingLosses + annual.totals.predictionNetGain).toFixed(2));
  assert.equal(netProfit, 14643.63);
  assert.equal(annual.totals.federalWithholding, 2400);

  const values = new Map();
  global.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const app = new BetTaxApp();
  const importResult = { innerHTML: '', classList: { remove() {} }, querySelector: () => null };
  const reconciliation = { innerHTML: '' };
  let importFileName = 'sample-transactions.csv';
  global.document = {
    getElementById: id => id === 'ledgerImportFile'
      ? { files: [{ name: importFileName, text: async () => csv }], value: importFileName }
      : id === 'importResult' ? importResult : id === 'reconciliationPanel' ? reconciliation : null
  };
  app.showNotification = () => {};
  app.switchTab = () => {};
  await app.importLedgerFile();
  assert.match(importResult.innerHTML, /11 added · 0 rows skipped or flagged/);
  assert.equal(app.store.state.bets.length, 11);
  assert.equal(app.taxYear, '2026');
  assert.equal(app.store.state.autoSyncWinnings, true);
  assert.doesNotThrow(() => app.getBetReviewIssues(app.store.state.bets[0]));

  const importedAnnual = TaxCalculator.calculateAnnualLedger(app.store.state.profile, app.store.state.bets, 2026);
  const importedNetProfit = Number((importedAnnual.totals.gamblingWinnings - importedAnnual.totals.gamblingLosses + importedAnnual.totals.predictionNetGain).toFixed(2));
  assert.equal(importedNetProfit, 14643.63);
  assert.equal(importedAnnual.totals.federalWithholding, 2400);
  const dashboardEstimate = TaxCalculator.calculate({
    ...app.store.state.profile,
    taxYear: 2026,
    gamblingWinnings: importedAnnual.totals.gamblingWinnings,
    gamblingLosses: importedAnnual.totals.gamblingLosses,
    federalWithholding: importedAnnual.totals.federalWithholding,
    predictionNetGain: importedAnnual.totals.predictionNetGain
  });
  assert.ok(dashboardEstimate.totalGamblingTax > 0);
  app.renderReconciliation();
  assert.match(reconciliation.innerHTML, /App \$13323\.63/);
  assert.match(reconciliation.innerHTML, /App \$500\.00/);
  assert.match(reconciliation.innerHTML, /App \$2400\.00/);
  importFileName = 'renamed-sample-transactions.csv';
  await app.importLedgerFile();
  assert.match(importResult.innerHTML, /0 added · 11 rows skipped or flagged/);
  assert.equal(app.store.state.bets.length, 11);
  const downloads = [];
  app.downloadTaxFile = (content, name, type) => downloads.push({ content, name, type });
  assert.doesNotThrow(() => app.exportCsv());
  assert.doesNotThrow(() => app.exportTaxReport());
  assert.equal(downloads.length, 2);
  assert.match(downloads[0].content, /2400/);
  assert.match(downloads[1].content, /\$14,643\.63/);
  delete global.localStorage;
  delete global.document;
});

test('ForecastEx, Robinhood, and PredictIt import and default to the prediction bucket', () => {
  const rows = [
    { Date: '2026-04-01', Platform: 'ForecastEx', Market: 'US CPI > 2.8%', Stake: 100, Payout: 180, Outcome: 'won' },
    { Date: '2026-04-02', Platform: 'Robinhood', Market: 'Fed holds rates', Stake: 75, Payout: 0, Outcome: 'lost' },
    { Date: '2026-04-03', Platform: 'PredictIt', Market: 'Senate Control (Yes)', Stake: 50, Payout: 90, Fees: 4, Outcome: 'won' }
  ];
  const result = DataIntegrationService.validateAndTransform(rows, 'prediction-markets.csv');
  assert.equal(result.accepted.length, 3);
  assert.deepEqual(result.exceptions, []);
  assert.deepEqual(result.accepted.map(r => r.platform), ['forecastex', 'robinhood', 'predictit']);

  const annual = TaxCalculator.calculateAnnualLedger(profile(), result.accepted, 2026);
  assert.equal(annual.totals.gamblingWinnings, 0);
  assert.equal(annual.totals.gamblingLosses, 0);
  assert.equal(annual.totals.predictionNetGain, 41);

  const values = new Map();
  global.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const store = new BetTaxStore();
  assert.ok(store.state.connectedPlatforms.forecastex);
  assert.ok(store.state.connectedPlatforms.robinhood);
  assert.ok(store.state.connectedPlatforms.predictit);
  delete global.localStorage;
});

test('VaultCrypto and BetTaxStore encrypt local storage, lock on reload, and round-trip encrypted backups', async () => {
  if (!VaultCrypto.isSupported()) {
    const nodeCrypto = require('node:crypto');
    if (nodeCrypto.webcrypto) global.crypto = nodeCrypto.webcrypto;
  }
  const values = new Map();
  global.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };

  await assert.rejects(() => VaultCrypto.encryptPayload({ a: 1 }, 'short'), /at least 8 characters/);

  const store = new BetTaxStore();
  store.updateProfile({ otherIncome: 195000, state: 'NY' });
  await store.enableVaultLock('correct-horse-battery');

  assert.equal(values.get('bettax_app_state_v2'), undefined);
  const storedEnvelope = JSON.parse(values.get('bettax_encrypted_vault_v1'));
  assert.equal(storedEnvelope.format, 'bettax-vault-v1');
  assert.equal(storedEnvelope.cipher, 'AES-256-GCM');
  assert.equal(storedEnvelope.iterations, 210000);

  const backup = await store.exportEncryptedBackup('backup-passphrase-123');
  assert.equal(backup.format, 'bettax-vault-v1');

  const reloaded = new BetTaxStore();
  assert.equal(reloaded.isLocked, true);
  assert.equal(reloaded.state.profile.otherIncome, 0);
  assert.equal(reloaded.state.bets.length, 0);

  await assert.rejects(() => reloaded.unlockVault('wrong-passphrase'), /Incorrect passphrase/);
  assert.equal(reloaded.isLocked, true);

  await reloaded.unlockVault('correct-horse-battery');
  assert.equal(reloaded.isLocked, false);
  assert.equal(reloaded.state.profile.otherIncome, 195000);
  assert.equal(reloaded.state.profile.state, 'NY');

  reloaded.eraseEncryptedVaultAndReset();
  assert.equal(reloaded.hasEncryptedVault(), false);
  await reloaded.importEncryptedBackup(backup, 'backup-passphrase-123');
  assert.equal(reloaded.state.profile.otherIncome, 195000);

  delete global.localStorage;
});

test('prediction contracts model LTCG, NIIT, $3k loss limit with carryforward, and optional IRC 1256 60/40 split', () => {
  // Long-term contract held > 365 days stacked on $100k ordinary income (15% LTCG vs 22%/24% ordinary)
  const ltLedger = [
    { id: 'lt-1', platform: 'polymarket', taxTreatment: 'capital', outcome: 'won', acquisitionDate: '2025-01-01', settlementDate: '2026-03-01', stake: 1000, payout: 5000 }
  ];
  const ltAnnual = TaxCalculator.calculateAnnualLedger(profile({ otherIncome: 100000 }), ltLedger, 2026);
  assert.equal(ltAnnual.totals.longTermNet, 4000);
  assert.equal(ltAnnual.prediction.predictionBreakdown.longTermCapitalTax, 600);
  assert.equal(ltAnnual.prediction.incrementalFederalTax, 600);

  // Net capital loss of $5,000 -> $3,000 ordinary offset + $2,000 carryforward out
  const lossLedger = [
    { id: 'loss-1', platform: 'robinhood', taxTreatment: 'capital', outcome: 'lost', acquisitionDate: '2026-02-01', settlementDate: '2026-03-01', stake: 5000, payout: 0 }
  ];
  const lossAnnual = TaxCalculator.calculateAnnualLedger(profile({ otherIncome: 100000 }), lossLedger, 2026);
  assert.equal(lossAnnual.prediction.predictionBreakdown.capitalLossOrdinaryOffset, 3000);
  assert.equal(lossAnnual.prediction.predictionBreakdown.capitalLossCarryforwardOut, 2000);
  assert.ok(lossAnnual.prediction.incrementalFederalTax < 0);

  // IRC 1256 60/40 split on Kalshi gain ($10,000 -> $4k ST, $6k LT) + NIIT above $200k MAGI
  const sec1256Ledger = [
    { id: 'k-1', platform: 'kalshi', taxTreatment: 'capital', outcome: 'won', acquisitionDate: '2026-02-01', settlementDate: '2026-03-01', stake: 5000, payout: 15000 }
  ];
  const sec1256Annual = TaxCalculator.calculateAnnualLedger(
    profile({ otherIncome: 220000, useSection1256ForRegulated: true }),
    sec1256Ledger,
    2026
  );
  assert.equal(sec1256Annual.prediction.predictionBreakdown.shortTermNet, 4000);
  assert.equal(sec1256Annual.prediction.predictionBreakdown.longTermNet, 6000);
  assert.equal(sec1256Annual.prediction.predictionBreakdown.niitTax, 380);
});

test('session comparison and quarterly 1040-ES schedule compute expected values', () => {
  const bets = [
    { id: 's1', platform: 'draftkings', taxTreatment: 'wagering', outcome: 'won', settlementDate: '2026-01-10', stake: 100, payout: 300 },
    { id: 's2', platform: 'draftkings', taxTreatment: 'wagering', outcome: 'lost', settlementDate: '2026-01-10', stake: 150, payout: 0 }
  ];
  const comp = TaxCalculator.calculateSessionComparison(bets, 2026, profile({ otherIncome: 75000 }));
  assert.equal(comp.sessionCount, 1);
  assert.equal(comp.ticketWins, 200);
  assert.equal(comp.ticketLosses, 150);
  assert.equal(comp.sessionWins, 50);
  assert.equal(comp.sessionLosses, 0);
  assert.ok(comp.ticketTax > comp.sessionTax);

  const schedule = TaxCalculator.calculateQuarterlySchedule({ targetTaxReserve: 2000, currentVault: 750 }, 2026);
  assert.equal(schedule.length, 4);
  assert.equal(schedule[0].installment, 500);
  assert.equal(schedule[0].shortfall, 0);
  assert.equal(schedule[1].covered, 250);
  assert.equal(schedule[1].shortfall, 250);
});

test('CSV preset detection, custom mapping, and Polymarket wallet validation work as expected', async () => {
  const preset = DataIntegrationService.detectPreset(['Ticker', 'Contracts', 'Executed At', 'Stake', 'Payout', 'Outcome'], 'kalshi-2026.csv');
  assert.equal(preset.defaultPlatform, 'kalshi');

  const mapped = DataIntegrationService.validateAndTransform([
    { 'Executed At': '2026-05-01', 'Custom Title': 'Fed Cut', Stake: '100', Payout: '160', Outcome: 'won' }
  ], 'kalshi-2026.csv', { customMapping: { market: 'Custom Title' } });
  assert.equal(mapped.accepted.length, 1);
  assert.equal(mapped.accepted[0].platform, 'kalshi');
  assert.equal(mapped.accepted[0].market, 'Fed Cut');

  await assert.rejects(() => DataIntegrationService.fetchPolymarketWalletHistory('invalid-address'), /42-character Polygon/);
});

test('QR encoder builds structurally valid codes (finders, timing, BCH format info, version sizing)', () => {
  const bch = (value, poly, bitsLen) => { let rem = value; for (let i = 0; i < bitsLen; i++) rem = (rem << 1) ^ ((rem >>> (bitsLen - 1)) * poly); return rem; };
  for (const [text, version] of [['1', 1], ['x'.repeat(30), 3], [APP_PUBLIC_URL, 4], ['y'.repeat(110), 7], ['z'.repeat(213), 10]]) {
    const qr = QrEncoder.encode(text);
    assert.equal(qr.version, version, `${text.length} bytes -> v${version}`);
    assert.equal(qr.size, 17 + 4 * version);
    const m = qr.modules;
    for (const [ox, oy] of [[0, 0], [qr.size - 7, 0], [0, qr.size - 7]]) {
      for (let d = 0; d < 7; d++) {
        assert.ok(m[oy][ox + d] && m[oy + 6][ox + d] && m[oy + d][ox] && m[oy + d][ox + 6], 'finder outer ring');
      }
      assert.ok(m[oy + 3][ox + 3], 'finder centre');
      assert.ok(!m[oy + 1][ox + 1] && !m[oy + 5][ox + 5], 'finder light ring');
    }
    for (let i = 8; i < qr.size - 8; i++) assert.equal(m[6][i], i % 2 === 0, 'horizontal timing');
    for (let i = 8; i < qr.size - 8; i++) assert.equal(m[i][6], i % 2 === 0, 'vertical timing');
    assert.ok(m[qr.size - 8][8], 'dark module');
    // Format information (first copy): 15 bits, BCH(15,5) valid, ECC level M (00), mask matches.
    const bits = [];
    for (let i = 0; i <= 5; i++) bits[i] = m[i][8];
    bits[6] = m[7][8]; bits[7] = m[8][8]; bits[8] = m[8][7];
    for (let i = 9; i < 15; i++) bits[i] = m[8][14 - i];
    const raw = bits.reduce((n, b, i) => n | ((b ? 1 : 0) << i), 0) ^ 0x5412;
    assert.equal(raw >>> 13, 0, 'ECC level M');
    assert.equal((raw >>> 10) & 7, qr.mask, 'mask in format bits');
    assert.equal(bch(raw >>> 10, 0x537, 10) & 0x3FF, raw & 0x3FF, 'format BCH check bits');
  }
});

test('QR output for the published app URL is stable (golden hash; decoded with an independent reader when generated)', () => {
  const qr = QrEncoder.encode(APP_PUBLIC_URL);
  const digest = require('node:crypto').createHash('sha256').update(qr.modules.map(r => r.map(b => (b ? 1 : 0)).join('')).join('\n')).digest('hex');
  assert.equal(digest, '85fab250ec78a9422add50178b953cb4fb49fc60b133d4a6ff0cb82867b2945f');
  const svg = QrEncoder.toSvg(APP_PUBLIC_URL);
  assert.match(svg, /^<svg[^>]+viewBox="0 0 41 41"/, 'v4 (33 modules) plus a 4-module quiet zone on each side');
  assert.ok(svg.includes('fill="#ffffff"') && svg.includes('fill="#000000"'));
});

test('QR encoder rejects text beyond its capacity and handles non-ASCII text', () => {
  assert.equal(QrEncoder.capacityBytes(10), 213);
  assert.throws(() => QrEncoder.encode('a'.repeat(214)), /too long/);
  assert.equal(QrEncoder.encode('é'.repeat(100)).version, 10, 'UTF-8 byte length (200) decides the version');
});

test('install link uses the public page address, and the published address when running locally', () => {
  const at = (protocol, hostname, pathname = '/', origin = `${protocol}//${hostname}`) => getInstallLink({ protocol, hostname, pathname, origin });
  assert.deepEqual(at('https:', 'example.netlify.app'), { url: 'https://example.netlify.app/', source: 'current' });
  assert.equal(at('https:', 'example.org', '/bettax/index.html').url, 'https://example.org/bettax/');
  for (const local of [at('http:', 'localhost'), at('https:', 'localhost'), at('https:', '192.168.1.20'), at('https:', '10.0.0.5'), at('https:', 'mac.local'), at('file:', '', '/Users/x/index.html', 'null')]) {
    assert.deepEqual(local, { url: APP_PUBLIC_URL, source: 'configured' });
  }
});

test('W-2G expectations follow the 2026 $2,000 test, the 300x test, and the $5,000 / 24% withholding test', () => {
  const win = (date, stake, payout, extra = {}) => ({ id: 'w', date, settlementDate: date, platform: 'draftkings', outcome: 'won', stake, costBasis: stake, payout, proceeds: payout, fees: 0, taxTreatment: 'wagering', ...extra });
  const exp = bet => TaxCalculator.getW2gExpectation(bet);
  // 2026: $5,500 net on a $10 stake (551x): reportable, withholding required at 24%.
  assert.deepEqual(exp(win('2026-03-08', 10, 5510)), { threshold: 2000, net: 5500, reportable: true, withholdingRequired: true, expectedWithholding: 1320 });
  // $2,500 net on a $5 stake (501x): reportable, but $5,000 withholding test not met.
  const mid = exp(win('2026-05-17', 5, 2505));
  assert.equal(mid.reportable, true); assert.equal(mid.withholdingRequired, false); assert.equal(mid.expectedWithholding, 0);
  // $2,490 net on a $10 stake is only 250x: not reportable. $1,500 net is under the 2026 dollar test.
  assert.equal(exp(win('2026-05-17', 10, 2500)).reportable, false);
  assert.equal(exp(win('2026-05-17', 2, 1502)).reportable, false);
  // The same $1,500 win on a $2 stake WAS reportable in 2025 ($600 test), and 2024.
  assert.equal(exp(win('2025-05-17', 2, 1502)).reportable, true);
  assert.equal(exp(win('2024-05-17', 2, 1502)).threshold, 600);
  // Not wagering, not a win, or no usable year: no expectation.
  assert.equal(exp(win('2026-03-08', 10, 5510, { platform: 'kalshi', taxTreatment: 'review' })), null);
  assert.equal(exp(win('2026-03-08', 10, 0, { outcome: 'lost' })), null);
  assert.equal(exp(win('2030-03-08', 10, 5510)), null);
  assert.equal(W2G_RULES.reportingThreshold[2026], 2000);
});

test('the review queue flags missing W-2G withholding and possible W-2Gs, and stays quiet when the data is complete', () => {
  const issues = bet => BetTaxApp.prototype.getBetReviewIssues.call({ getBetBucket: b => (['kalshi', 'polymarket'].includes(b.platform) ? 'prediction' : 'wagering') }, bet);
  const win = extra => ({ id: 'w', date: '2026-03-08', settlementDate: '2026-03-08', platform: 'fanduel', outcome: 'won', stake: 10, costBasis: 10, payout: 5510, proceeds: 5510, sourceReference: 'ref', taxTreatment: 'wagering', ...extra });
  assert.ok(issues(win({ withholding: 0 })).some(i => /Expected about \$1,320 federal withholding \(24%\); none recorded/.test(i)));
  assert.ok(issues(win({ withholding: 500 })).some(i => /\$500 recorded/.test(i)));
  assert.deepEqual(issues(win({ withholding: 1320, w2g: true })), []);
  assert.ok(issues(win({ stake: 5, costBasis: 5, payout: 2505, proceeds: 2505, withholding: 0 })).some(i => /may have a W-2G/.test(i)));
  assert.deepEqual(issues(win({ stake: 5, costBasis: 5, payout: 2505, proceeds: 2505, withholding: 0, w2g: true })), []);
});

test('the default demo shows one correct W-2G row and one with withholding missing', () => {
  const { bets } = buildDemoScenario('default');
  const flagged = bets.filter(b => String(b.settlementDate).startsWith('2026') && (TaxCalculator.getW2gExpectation(b) || {}).withholdingRequired && (b.withholding || 0) < 1);
  assert.equal(flagged.length, 1);
  assert.deepEqual(bets.filter(b => b.w2g && b.withholding > 0).map(b => b.date.slice(0, 4)).sort(), ['2024', '2026'], 'one correct W-2G row in 2024 and one in 2026');
});

test('state rates are versioned by tax year, and each rate says whether it was updated or is the unchecked 2024 baseline', () => {
  const info = (code, year) => TaxCalculator.getStateInfo(code, year);
  // Ohio: 3.5% (2024 snapshot) -> 3.125% (2025) -> flat 2.75% (2026, HB 96).
  assert.deepEqual([2024, 2025, 2026, 2027].map(y => info('OH', y).rate), [0.035, 0.03125, 0.0275, 0.0275]);
  assert.equal(info('OH', 2024).rateStatus, 'baseline');
  assert.equal(info('OH', 2026).rateStatus, 'updated');
  assert.equal(info('OH', 2026).allowsLosses, false, 'Ohio still allows no state loss deduction');
  assert.deepEqual([2025, 2026, 2027].map(y => info('MT', y).rate), [0.059, 0.0565, 0.054]);
  assert.deepEqual([2024, 2025].map(y => info('IA', y).rate), [0.057, 0.038]);
  // A state with no verified change keeps the 2024 value and says so for later years.
  assert.equal(info('GA', 2026).rate, 0.0539);
  assert.equal(info('GA', 2026).rateStatus, 'baseline-unchecked');
  assert.equal(info('GA', 2024).rateStatus, 'baseline');
  // No-income-tax states stay at zero in every year.
  for (const y of [2024, 2025, 2026, 2027]) { assert.equal(info('FL', y).rate, 0); assert.equal(info('FL', y).rateStatus, 'no-tax'); }
  assert.ok(Object.keys(STATE_RATE_CHANGES).every(code => TaxCalculator.getStateInfo(code, 2024).name !== TaxCalculator.getStateInfo('OH', 2024).name || code === 'OH'), 'every changed state exists in the table');
  // The estimate uses the year's rate: $10,000 of OH wagering winnings, no losses.
  const run = year => TaxCalculator.calculate(profile({ state: 'OH', taxYear: year, gamblingWinnings: 10000 }));
  assert.ok(Math.abs(run(2026).incrementalStateTax - 275) < 0.01, '2.75% of $10,000');
  assert.ok(Math.abs(run(2024).incrementalStateTax - 350) < 0.01, '3.5% of $10,000');
  assert.equal(run(2026).stateInfo.rateStatus, 'updated');
  const trail = run(2026).auditTrail.find(step => step.step === 'state-estimate');
  assert.equal(trail.inputs.rateStatus, 'updated');
  assert.equal(trail.inputs.rateEffectiveYear, 2026);
});
