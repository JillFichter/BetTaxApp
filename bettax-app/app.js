/**
 * BetTax - Betting & Event Contract Tax Estimator
 * Tax engine, ledger, imports/exports and UI. Estimates only; not tax advice.
 */

// ==========================================
// 1. TAX DATA STRUCTURES & 50-STATE RULES
// ==========================================

const TAX_CONSTANTS = {
  // 2024 Federal Standard Deductions
  standardDeductions: {
    single: 14600,
    mfj: 29200,      // Married Filing Jointly
    mfs: 14600,      // Married Filing Separately
    hoh: 21900       // Head of Household
  },

  // 2024 Federal Tax Brackets
  federalBrackets: {
    single: [
      { upTo: 11600, rate: 0.10 },
      { upTo: 47150, rate: 0.12 },
      { upTo: 100525, rate: 0.22 },
      { upTo: 191950, rate: 0.24 },
      { upTo: 243725, rate: 0.32 },
      { upTo: 609350, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 }
    ],
    mfj: [
      { upTo: 23200, rate: 0.10 },
      { upTo: 94300, rate: 0.12 },
      { upTo: 201050, rate: 0.22 },
      { upTo: 383900, rate: 0.24 },
      { upTo: 487450, rate: 0.32 },
      { upTo: 731200, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 }
    ],
    hoh: [
      { upTo: 16550, rate: 0.10 },
      { upTo: 63100, rate: 0.12 },
      { upTo: 100500, rate: 0.22 },
      { upTo: 191950, rate: 0.24 },
      { upTo: 243700, rate: 0.32 },
      { upTo: 609350, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 }
    ],
    mfs: [
      { upTo: 11600, rate: 0.10 },
      { upTo: 47150, rate: 0.12 },
      { upTo: 100525, rate: 0.22 },
      { upTo: 191950, rate: 0.24 },
      { upTo: 243725, rate: 0.32 },
      { upTo: 609350, rate: 0.35 },
      { upTo: Infinity, rate: 0.37 }
    ]
  },

  // Legacy state proxy inputs (50 states + DC), not verified year-specific jurisdiction rules.
  // They are shown as simplified planning estimates and must not be treated as state return math.
  states: {
    AL: { name: 'Alabama', rate: 0.05, allowsLosses: true, notes: 'Allows itemized gambling loss deductions up to winnings.' },
    AK: { name: 'Alaska', rate: 0.00, allowsLosses: true, notes: 'No state personal income tax!' },
    AZ: { name: 'Arizona', rate: 0.025, allowsLosses: true, notes: 'Flat 2.5% tax rate; allows itemized loss deductions.' },
    AR: { name: 'Arkansas', rate: 0.044, allowsLosses: true, notes: 'Allows itemized gambling losses.' },
    CA: { name: 'California', rate: 0.093, allowsLosses: true, notes: 'Graduated brackets up to 13.3%; allows Schedule CA loss deductions.' },
    CO: { name: 'Colorado', rate: 0.044, allowsLosses: true, notes: 'Flat 4.4% tax on federal taxable income.' },
    CT: { name: 'Connecticut', rate: 0.0699, allowsLosses: false, notes: '⚠️ TRAP: Connecticut personal income tax starts with federal AGI and does NOT allow Schedule A loss deductions!' },
    DE: { name: 'Delaware', rate: 0.066, allowsLosses: true, notes: 'Allows itemized deductions for losses.' },
    FL: { name: 'Florida', rate: 0.00, allowsLosses: true, notes: 'No state personal income tax!' },
    GA: { name: 'Georgia', rate: 0.0539, allowsLosses: true, notes: 'Flat 5.39% rate.' },
    HI: { name: 'Hawaii', rate: 0.0825, allowsLosses: true, notes: 'Allows itemized loss deduction.' },
    ID: { name: 'Idaho', rate: 0.05695, allowsLosses: true, notes: 'Flat tax on federal taxable income.' },
    IL: { name: 'Illinois', rate: 0.0495, allowsLosses: false, notes: '⚠️ TRAP: Flat 4.95% on federal AGI. Illinois strictly DISALLOWS gambling loss deductions!' },
    IN: { name: 'Indiana', rate: 0.0305, allowsLosses: false, notes: '⚠️ TRAP: Flat rate based on federal AGI with no loss deduction for recreational bettors.' },
    IA: { name: 'Iowa', rate: 0.057, allowsLosses: true, notes: 'Allows loss deductions. Flat rate from 2025.' },
    KS: { name: 'Kansas', rate: 0.057, allowsLosses: true, notes: 'Allows loss itemization.' },
    KY: { name: 'Kentucky', rate: 0.04, allowsLosses: true, notes: 'Flat rate.' },
    LA: { name: 'Louisiana', rate: 0.0425, allowsLosses: true, notes: 'Allows itemized deductions.' },
    ME: { name: 'Maine', rate: 0.0715, allowsLosses: true, notes: 'Allows itemized deductions.' },
    MD: { name: 'Maryland', rate: 0.0575, allowsLosses: true, notes: 'Allows loss deduction if itemizing at state level.' },
    MA: { name: 'Massachusetts', rate: 0.05, allowsLosses: false, notes: '⚠️ TRAP: Flat 5%. Losses only allowed against MA licensed facility winnings, not out-of-state or generic apps!' },
    MI: { name: 'Michigan', rate: 0.0425, allowsLosses: false, notes: '⚠️ Flat 4.25%; historically disallows losses, limited wagering loss relief under specific recent rules.' },
    MN: { name: 'Minnesota', rate: 0.0785, allowsLosses: true, notes: 'Allows itemized loss deductions with state caps.' },
    MS: { name: 'Mississippi', rate: 0.047, allowsLosses: false, notes: 'Charges 3% non-refundable withholding tax on casino winnings; restricted loss netting.' },
    MO: { name: 'Missouri', rate: 0.048, allowsLosses: true, notes: 'Allows itemized deductions.' },
    MT: { name: 'Montana', rate: 0.059, allowsLosses: true, notes: 'Allows itemized deductions.' },
    NE: { name: 'Nebraska', rate: 0.0584, allowsLosses: true, notes: 'Allows loss deductions.' },
    NV: { name: 'Nevada', rate: 0.00, allowsLosses: true, notes: 'No state personal income tax! Sports betting haven.' },
    NH: { name: 'New Hampshire', rate: 0.00, allowsLosses: true, notes: 'No state personal income tax on earned or gambling income.' },
    NJ: { name: 'New Jersey', rate: 0.0637, allowsLosses: true, notes: 'Allows netting of gambling losses directly against gambling winnings within the tax year!' },
    NM: { name: 'New Mexico', rate: 0.059, allowsLosses: true, notes: 'Allows loss deductions.' },
    NY: { name: 'New York', rate: 0.0685, allowsLosses: true, notes: 'Allows itemized deductions subject to NY itemized deduction phaseouts.' },
    NC: { name: 'North Carolina', rate: 0.045, allowsLosses: false, notes: '⚠️ Flat rate. Uses federal AGI and does NOT allow federal itemized deductions for gambling losses!' },
    ND: { name: 'North Dakota', rate: 0.025, allowsLosses: true, notes: 'Low bracket rates.' },
    OH: { name: 'Ohio', rate: 0.035, allowsLosses: false, notes: '⚠️ TRAP: Ohio income tax uses federal AGI (flat 2.75% above $26,050 from 2026). Ohio law DOES NOT allow a deduction for gambling losses on the state return!' },
    OK: { name: 'Oklahoma', rate: 0.0475, allowsLosses: true, notes: 'Allows itemized deductions.' },
    OR: { name: 'Oregon', rate: 0.0875, allowsLosses: true, notes: 'Allows itemized deductions.' },
    PA: { name: 'Pennsylvania', rate: 0.0307, allowsLosses: false, notes: '⚠️ TRAP: PA personal income tax is flat 3.07% on gross gambling winnings; NO loss deductions allowed!' },
    RI: { name: 'Rhode Island', rate: 0.0599, allowsLosses: true, notes: 'Uses federal AGI with standard deductions.' },
    SC: { name: 'South Carolina', rate: 0.064, allowsLosses: true, notes: 'Allows itemized deductions.' },
    SD: { name: 'South Dakota', rate: 0.00, allowsLosses: true, notes: 'No state personal income tax!' },
    TN: { name: 'Tennessee', rate: 0.00, allowsLosses: true, notes: 'No state personal income tax!' },
    TX: { name: 'Texas', rate: 0.00, allowsLosses: true, notes: 'No state personal income tax!' },
    UT: { name: 'Utah', rate: 0.0465, allowsLosses: true, notes: 'Flat 4.65% with taxpayer tax credit.' },
    VT: { name: 'Vermont', rate: 0.066, allowsLosses: true, notes: 'Allows itemized deductions.' },
    VA: { name: 'Virginia', rate: 0.0575, allowsLosses: true, notes: 'Allows itemized deductions up to winnings.' },
    WA: { name: 'Washington', rate: 0.00, allowsLosses: true, notes: 'No state personal income tax!' },
    WV: { name: 'West Virginia', rate: 0.0512, allowsLosses: false, notes: '⚠️ Historically restrictive on loss deductions.' },
    WI: { name: 'Wisconsin', rate: 0.053, allowsLosses: false, notes: '⚠️ TRAP: Wisconsin does not allow gambling loss deductions on Schedule A against gross income.' },
    WY: { name: 'Wyoming', rate: 0.00, allowsLosses: true, notes: 'No state personal income tax!' },
    DC: { name: 'District of Columbia', rate: 0.085, allowsLosses: true, notes: 'Allows itemized loss deduction.' }
  }
};

// State rates: the table above is a 2024 snapshot of each state's flat or typical marginal rate. These are the later
// changes that were checked against the Tax Foundation's "State Tax Changes Taking Effect" summaries and several
// state-specific sources: [first tax year, rate]. A state with no entry is still the 2024 value and has NOT been
// re-checked for later years; the app labels it that way instead of implying it is current.
const STATE_RATE_CHANGES = {
  IA: [[2025, 0.038]],
  LA: [[2025, 0.03]],
  ID: [[2025, 0.053]],
  MS: [[2025, 0.044], [2026, 0.04]],
  NC: [[2025, 0.0425], [2026, 0.0399]],
  KY: [[2026, 0.035]],
  OH: [[2025, 0.03125], [2026, 0.0275]],
  IN: [[2025, 0.03], [2026, 0.0295]],
  MT: [[2026, 0.0565], [2027, 0.054]],
  NE: [[2025, 0.052], [2026, 0.0455]],
  OK: [[2026, 0.045]]
};
const STATE_RATE_BASELINE_YEAR = 2024;

// Federal rules are keyed to the tax year in which the activity is realized.
// Source IDs below are repeated in each calculation's audit trail.
const FEDERAL_TAX_YEAR_RULES = {
  2024: {
    effectiveFrom: '2024-01-01', effectiveThrough: '2024-12-31',
    standardDeductions: { single: 14600, mfs: 14600, mfj: 29200, hoh: 21900 },
    lossDeductionRate: 1,
    sources: ['IRS-2023-48-IRB', 'IRC-165d-pre-2026']
  },
  2025: {
    effectiveFrom: '2025-01-01', effectiveThrough: '2025-12-31',
    standardDeductions: { single: 15750, mfs: 15750, mfj: 31500, hoh: 23625 },
    lossDeductionRate: 1,
    sources: ['IRS-2024-45-IRB', 'IRS-2025-103', 'IRS-2025-45-IRB', 'IRC-165d-pre-2026']
  },
  2026: {
    effectiveFrom: '2026-01-01', effectiveThrough: '2026-12-31',
    standardDeductions: { single: 16100, mfs: 16100, mfj: 32200, hoh: 24150 },
    lossDeductionRate: 0.90,
    sources: ['IRS-2025-103', 'IRS-2026-19-IRB', 'IRC-165d-effective-2026']
  },
  2027: {
    effectiveFrom: '2027-01-01', effectiveThrough: '2027-12-31',
    standardDeductions: { single: 16600, mfs: 16600, mfj: 33200, hoh: 24925 },
    lossDeductionRate: 0.90, // IRC 165(d) as amended for taxable years beginning after 2025; no scheduled change for 2027
    sources: ['IRS-REV-PROC-2026-35', 'IRC-165d-effective-2026']
  }
};

const FEDERAL_BRACKETS_BY_YEAR = {
  2024: {
    single: [[11600, .10], [47150, .12], [100525, .22], [191950, .24], [243725, .32], [609350, .35], [Infinity, .37]],
    mfs: [[11600, .10], [47150, .12], [100525, .22], [191950, .24], [243725, .32], [365600, .35], [Infinity, .37]],
    mfj: [[23200, .10], [94300, .12], [201050, .22], [383900, .24], [487450, .32], [731200, .35], [Infinity, .37]],
    hoh: [[16550, .10], [63100, .12], [100500, .22], [191950, .24], [243700, .32], [609350, .35], [Infinity, .37]]
  },
  2025: {
    single: [[11925, .10], [48475, .12], [103350, .22], [197300, .24], [250525, .32], [626350, .35], [Infinity, .37]],
    mfs: [[11925, .10], [48475, .12], [103350, .22], [197300, .24], [250525, .32], [375800, .35], [Infinity, .37]],
    mfj: [[23850, .10], [96950, .12], [206700, .22], [394600, .24], [501050, .32], [751600, .35], [Infinity, .37]],
    hoh: [[17000, .10], [64850, .12], [103350, .22], [197300, .24], [250500, .32], [626350, .35], [Infinity, .37]]
  },
  2026: {
    single: [[12400, .10], [50400, .12], [105700, .22], [201775, .24], [256225, .32], [640600, .35], [Infinity, .37]],
    mfs: [[12400, .10], [50400, .12], [105700, .22], [201775, .24], [256225, .32], [384350, .35], [Infinity, .37]],
    mfj: [[24800, .10], [100800, .12], [211400, .22], [403550, .24], [512450, .32], [768700, .35], [Infinity, .37]],
    hoh: [[17700, .10], [67450, .12], [105700, .22], [201750, .24], [256200, .32], [640600, .35], [Infinity, .37]]
  },
  // Rev. Proc. 2026-35 § 3.01 (released 2026-11-05). Checked against the IRS base-tax column for each bracket.
  2027: {
    single: [[12800, .10], [52025, .12], [109125, .22], [208325, .24], [264550, .32], [661375, .35], [Infinity, .37]],
    mfs: [[12800, .10], [52025, .12], [109125, .22], [208325, .24], [264550, .32], [396825, .35], [Infinity, .37]],
    mfj: [[25600, .10], [104050, .12], [218250, .22], [416650, .24], [529100, .32], [793650, .35], [Infinity, .37]],
    hoh: [[18250, .10], [69650, .12], [109100, .22], [208300, .24], [264550, .32], [661350, .35], [Infinity, .37]]
  }
};

const LTCG_BRACKETS_BY_YEAR = {
  2024: {
    single: [[47025, 0], [518900, 0.15], [Infinity, 0.20]],
    mfs: [[47025, 0], [291850, 0.15], [Infinity, 0.20]],
    mfj: [[94050, 0], [583750, 0.15], [Infinity, 0.20]],
    hoh: [[63000, 0], [551350, 0.15], [Infinity, 0.20]]
  },
  2025: {
    single: [[48350, 0], [533400, 0.15], [Infinity, 0.20]],
    mfs: [[48350, 0], [300000, 0.15], [Infinity, 0.20]],
    mfj: [[96700, 0], [600050, 0.15], [Infinity, 0.20]],
    hoh: [[64750, 0], [566700, 0.15], [Infinity, 0.20]]
  },
  2026: {
    single: [[49450, 0], [545500, 0.15], [Infinity, 0.20]],
    mfs: [[49450, 0], [306850, 0.15], [Infinity, 0.20]],
    mfj: [[98900, 0], [613700, 0.15], [Infinity, 0.20]],
    hoh: [[66200, 0], [579600, 0.15], [Infinity, 0.20]]
  },
  // Rev. Proc. 2026-35 § 3.03
  2027: {
    single: [[51050, 0], [563200, 0.15], [Infinity, 0.20]],
    mfs: [[51050, 0], [316800, 0.15], [Infinity, 0.20]],
    mfj: [[102100, 0], [633600, 0.15], [Infinity, 0.20]],
    hoh: [[68350, 0], [598400, 0.15], [Infinity, 0.20]]
  }
};

const NIIT_THRESHOLDS = {
  single: 200000,
  hoh: 200000,
  mfj: 250000,
  mfs: 125000
};

const SECTION_1256_PLATFORMS = ['kalshi', 'forecastex'];

const TAX_ENGINE_VERSION = '2.3.0';
const FEDERAL_RULES_REVIEWED = 'December 2026';

// Form W-2G rules for sports betting and other wagering (IRS Instructions for Forms W-2G and 5754, rev. January 2026).
// The reporting dollar test rose from $600 to $2,000 for payments made in 2026 and is indexed for inflation afterwards;
// 2027 is carried at $2,000 until the next instructions are published. The 300x-the-wager test and the $5,000 / 24%
// withholding test are unchanged. Slot machines, bingo, keno and poker have different tests and are not modeled.
const W2G_RULES = {
  reportingThreshold: { 2024: 600, 2025: 600, 2026: 2000, 2027: 2000 },
  wagerMultiple: 300,
  withholdingOver: 5000,
  withholdingRate: 0.24
};

/** e.g. "2024–2027": the tax years whose federal tables are loaded. */
function describeSupportedYears() {
  const years = Object.keys(FEDERAL_TAX_YEAR_RULES).map(Number).sort((a, b) => a - b);
  return years.length > 1 ? `${years[0]}–${years[years.length - 1]}` : String(years[0]);
}

// Where the hosted app lives. The "Get the app" QR code encodes the page's own address when it is served from a
// public HTTPS site, and falls back to this address when the app is opened from localhost or a file (which a phone cannot reach).
const EXCEL_LOCAL_PATH = './vendor/xlsx.full.min.js';
const EXCEL_CDN_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
const APP_PUBLIC_URL = 'https://bejewelled-frangipane-10df6f.netlify.app/';

function getInstallLink(loc) {
  const l = loc || (typeof location !== 'undefined' ? location : null);
  if (l && l.protocol === 'https:') {
    const host = String(l.hostname || '');
    const unreachableFromPhone = host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.includes(':') ||
      /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
    if (host && !unreachableFromPhone) return { url: `${l.origin}${String(l.pathname || '/').replace(/index\.html$/, '')}`, source: 'current' };
  }
  return { url: APP_PUBLIC_URL, source: 'configured' };
}

// ==========================================
// 2. DEFAULT STATE & SEED DATA
// ==========================================

const DEFAULT_PROFILE = {
  state: 'OH',                    // Default sample jurisdiction; state tax is a simplified proxy.
  filingStatus: 'single',
  otherIncome: 75000,             // W-2 wage
  gamblingWinnings: 15450,        // Gross winnings
  gamblingLosses: 11200,          // Gross losses
  federalWithholding: 1200,       // Pre-paid W-2G box 4
  otherItemizedDeductions: 4500,  // e.g. state taxes, mortgage interest, donations
  capitalLossCarryforwardIn: 0,   // Capital loss carryforward entering the earliest ledger year
  autoCarryforward: true,         // Carry unused capital losses forward between ledger years
  assumeLossCapRepeal: false,     // What-if: restore a 100% wagering-loss deduction (NOT current law)
  useSection1256ForRegulated: false,
  reserveBalance: 1500,           // Cash already sitting in the tax vault
  reserveStrategy: 'conservative' // 'conservative' (top marginal) or 'effective'
};

const DEFAULT_BETS_2024 = [
  {
    id: 'bet-101',
    date: '2024-10-14 20:15',
    platform: 'kalshi',
    market: 'Fed cuts interest rates by 25+ bps in November',
    category: 'Economics & Fed',
    type: 'Event Contract',
    stake: 450,
    odds: '+140',
    outcome: 'won',
    payout: 1080,
    netProfit: 630,
    withholding: 0,
    w2g: false,
    recommendedReserve: 176.40,
    notes: 'CFTC Regulated Event Contract'
  },
  {
    id: 'bet-102',
    date: '2024-10-20 13:00',
    platform: 'draftkings',
    market: 'Detroit Lions -2.5 @ Minnesota Vikings',
    category: 'NFL Football',
    type: 'Point Spread',
    stake: 500,
    odds: '-110',
    outcome: 'won',
    payout: 954.55,
    netProfit: 454.55,
    withholding: 0,
    w2g: false,
    recommendedReserve: 127.27,
    notes: 'Straight bet win'
  },
  {
    id: 'bet-103',
    date: '2024-10-27 16:25',
    platform: 'fanduel',
    market: '4-Leg Anytime Touchdown Parlay (NFL Week 8)',
    category: 'NFL Football',
    type: 'Parlay',
    stake: 50,
    odds: '+1800',
    outcome: 'won',
    payout: 950,
    netProfit: 900,
    withholding: 0,
    w2g: false,
    recommendedReserve: 252.00,
    notes: 'Under W-2G threshold ($600 & 300x)'
  },
  {
    id: 'bet-104',
    date: '2024-11-03 13:00',
    platform: 'draftkings',
    market: 'Buffalo Bills -6.5 vs Miami Dolphins',
    category: 'NFL Football',
    type: 'Point Spread',
    stake: 600,
    odds: '-110',
    outcome: 'lost',
    payout: 0,
    netProfit: -600,
    withholding: 0,
    w2g: false,
    recommendedReserve: 0,
    notes: 'Loss - deductible only if itemizing'
  },
  {
    id: 'bet-105',
    date: '2024-11-05 22:30',
    platform: 'kalshi',
    market: 'US Presidential Electoral College Margin > 50 EV',
    category: 'Politics',
    type: 'Event Contract',
    stake: 1200,
    odds: '+180',
    outcome: 'won',
    payout: 3360,
    netProfit: 2160,
    withholding: 0,
    w2g: false,
    recommendedReserve: 604.80,
    notes: 'Settled Yes at $1.00 per contract'
  },
  {
    id: 'bet-106',
    date: '2024-11-12 19:30',
    platform: 'betmgm',
    market: 'Mega Parlay: 8 NBA Moneylines',
    category: 'NBA Basketball',
    type: 'Parlay',
    stake: 25,
    odds: '+32000',
    outcome: 'won',
    payout: 8025,
    netProfit: 8000,
    withholding: 1920, // 24% mandatory W-2G withholding!
    w2g: true,
    recommendedReserve: 2240.00,
    notes: 'Triggered Form W-2G ($8,000 > $5,000 and 300x wager). 24% ($1,920) withheld!'
  },
  {
    id: 'bet-107',
    date: '2024-11-17 16:05',
    platform: 'fanduel',
    market: 'Kansas City Chiefs vs Buffalo Bills (Over 46.5)',
    category: 'NFL Football',
    type: 'Game Total',
    stake: 750,
    odds: '-110',
    outcome: 'lost',
    payout: 0,
    netProfit: -750,
    withholding: 0,
    w2g: false,
    recommendedReserve: 0,
    notes: 'Session loss'
  },
  {
    id: 'bet-108',
    date: '2024-11-24 13:00',
    platform: 'draftkings',
    market: 'Philadelphia Eagles -3.0 @ LA Rams',
    category: 'NFL Football',
    type: 'Spread',
    stake: 1500,
    odds: '-110',
    outcome: 'won',
    payout: 2863.64,
    netProfit: 1363.64,
    withholding: 0,
    w2g: false,
    recommendedReserve: 381.82,
    notes: 'Win on Sunday Night Football'
  },
  {
    id: 'bet-109',
    date: '2024-12-01 13:00',
    platform: 'kalshi',
    market: 'Will US CPI YoY for November be below 2.7%?',
    category: 'Economics & Fed',
    type: 'Event Contract',
    stake: 500,
    odds: '-150',
    outcome: 'lost',
    payout: 0,
    netProfit: -500,
    withholding: 0,
    w2g: false,
    recommendedReserve: 0,
    notes: 'Inflation contracted slightly higher'
  },
  {
    id: 'bet-110',
    date: '2024-12-05 18:45',
    platform: 'polymarket',
    market: 'Will the US Federal Reserve cut rates by 25+ bps in December?',
    category: 'Macro & Fed',
    type: 'Binary Option (USDC)',
    stake: 600,
    odds: '68¢ (Yes)',
    outcome: 'won',
    payout: 882.35,
    netProfit: 282.35,
    withholding: 0,
    w2g: false,
    recommendedReserve: 79.06,
    notes: 'Polygon Web3 settlement (USDC) - capital gains / Form 8949'
  },
  {
    id: 'bet-111',
    date: '2024-12-10 14:10',
    platform: 'polymarket',
    market: 'Will Bitcoin trade above $100,000 before 2025?',
    category: 'Crypto Markets',
    type: 'Binary Option (USDC)',
    stake: 400,
    odds: '42¢ (Yes)',
    outcome: 'lost',
    payout: 0,
    netProfit: -400,
    withholding: 0,
    w2g: false,
    recommendedReserve: 0,
    notes: 'USDC binary contract expired at 0¢'
  }
];

function getRealizedNet(bet) {
  if (bet.outcome === 'pending') return 0;
  const proceeds = Number(bet.proceeds ?? bet.payout) || 0;
  const basis = Number(bet.costBasis ?? bet.stake) || 0;
  const fees = Number(bet.fees) || 0;
  return proceeds - basis - fees;
}

const PREDICTION_PLATFORMS = ['kalshi', 'polymarket', 'forecastex', 'robinhood', 'predictit'];

const PLATFORM_SYNC_STATUS = {
  kalshi: 'Demo feed', polymarket: 'Demo feed', forecastex: 'Demo feed', robinhood: 'Demo feed',
  predictit: 'Demo feed', draftkings: 'Demo feed', fanduel: 'Demo feed', betmgm: 'Demo feed'
};

const DEFAULT_CONNECTED_PLATFORMS = {
  kalshi: { connected: true, lastSync: 'sample data', status: PLATFORM_SYNC_STATUS.kalshi },
  polymarket: { connected: true, lastSync: 'sample data', status: PLATFORM_SYNC_STATUS.polymarket },
  forecastex: { connected: true, lastSync: 'sample data', status: PLATFORM_SYNC_STATUS.forecastex },
  robinhood: { connected: true, lastSync: 'sample data', status: PLATFORM_SYNC_STATUS.robinhood },
  predictit: { connected: true, lastSync: 'sample data', status: PLATFORM_SYNC_STATUS.predictit },
  draftkings: { connected: true, lastSync: 'sample data', status: PLATFORM_SYNC_STATUS.draftkings },
  fanduel: { connected: true, lastSync: 'sample data', status: PLATFORM_SYNC_STATUS.fanduel },
  betmgm: { connected: true, lastSync: 'sample data', status: PLATFORM_SYNC_STATUS.betmgm }
};

function getBetBucketForRecord(bet) {
  if (bet.taxTreatment === 'wagering') return 'wagering';
  if (bet.taxTreatment === 'capital') return 'prediction';
  return PREDICTION_PLATFORMS.includes(bet.platform) ? 'prediction' : 'wagering';
}

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Local wall-clock "YYYY-MM-DDTHH:MM" (what <input type="datetime-local"> expects). Never derive a
// ledger date from toISOString(): that is UTC, so an evening wager on Dec 31 would land in the next tax year.
function getLocalDateTimeString(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${getLocalDateString(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function isSettledForTax(bet) {
  if (!['won', 'lost'].includes(bet.outcome)) return false;
  const settlementDate = String(bet.settlementDate || bet.date || '').slice(0, 10);
  return !/^\d{4}-\d{2}-\d{2}$/.test(settlementDate) || settlementDate <= getLocalDateString();
}

// ==========================================
// 2b. DEMO LEDGER GENERATOR (illustrative sample data across tax years)
// ==========================================
// Every demo ledger is deterministic (seeded) and built so its totals match the scenario's stated figures exactly.
// All activity is fictional sample data; markets and outcomes are not real results.

function createSeededRandom(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEMO_ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const demoMarket = (market, category, type, months = DEMO_ALL_MONTHS) => ({ market, category, type, months });
const DEMO_NFL = [9, 10, 11, 12, 1];
const DEMO_NBA = [10, 11, 12, 1, 2, 3, 4];
const DEMO_MLB = [4, 5, 6, 7, 8, 9];
const DEMO_MARKET_POOLS = {
  draftkings: [
    demoMarket('Kansas City Chiefs -3.5 vs Buffalo Bills', 'NFL Football', 'Point Spread', DEMO_NFL),
    demoMarket('Philadelphia Eagles Moneyline vs Dallas Cowboys', 'NFL Football', 'Moneyline', DEMO_NFL),
    demoMarket('Bengals vs Ravens Over 47.5', 'NFL Football', 'Game Total', DEMO_NFL),
    demoMarket('Boston Celtics -6.5 vs New York Knicks', 'NBA Basketball', 'Point Spread', DEMO_NBA),
    demoMarket('Los Angeles Dodgers Moneyline vs San Diego Padres', 'MLB Baseball', 'Moneyline', DEMO_MLB),
    demoMarket('Edmonton Oilers Moneyline vs Vegas Golden Knights', 'NHL Hockey', 'Moneyline', DEMO_NBA),
    demoMarket('UFC Main Event: Fight Ends Inside 2.5 Rounds', 'UFC / MMA', 'Prop Bet')
  ],
  fanduel: [
    demoMarket('Texas Longhorns -10.5 vs Oklahoma Sooners', 'College Football', 'Point Spread', [9, 10, 11, 12]),
    demoMarket('4-Leg Anytime Touchdown Parlay', 'NFL Football', 'Parlay', DEMO_NFL),
    demoMarket('5-Leg MLB Home Run Parlay', 'MLB Baseball', 'Parlay', DEMO_MLB),
    demoMarket('Duke vs North Carolina Under 151.5', 'College Basketball', 'Game Total', [11, 12, 1, 2, 3]),
    demoMarket('Scottie Scheffler Top-5 Finish', 'Golf', 'Prop Bet', [4, 5, 6, 7, 8]),
    demoMarket('Jannik Sinner to Win Match', 'Tennis', 'Moneyline', [1, 5, 6, 7, 8, 9])
  ],
  betmgm: [
    demoMarket('Golden State Warriors vs LA Lakers Over 228.5', 'NBA Basketball', 'Game Total', DEMO_NBA),
    demoMarket('Miami Dolphins +2.5 vs New York Jets', 'NFL Football', 'Point Spread', DEMO_NFL),
    demoMarket('New York Yankees Run Line -1.5', 'MLB Baseball', 'Point Spread', DEMO_MLB),
    demoMarket('Tournament Upset Special: 11-Seed Moneyline', 'College Basketball', 'Moneyline', [3]),
    demoMarket('Arsenal Draw No Bet vs Chelsea', 'Soccer', 'Moneyline')
  ],
  kalshi: [
    demoMarket('Will the Fed cut rates at the next FOMC meeting?', 'Economics & Fed', 'Event Contract'),
    demoMarket('Will CPI YoY print below 3.0%?', 'Economics & Fed', 'Event Contract'),
    demoMarket('Will the unemployment rate exceed 4.5%?', 'Economics & Fed', 'Event Contract'),
    demoMarket('Will the S&P 500 close above 6,000 on Friday?', 'Financials', 'Event Contract'),
    demoMarket('Will NYC hit 90°F this week?', 'Weather', 'Event Contract', [5, 6, 7, 8, 9]),
    demoMarket('Will the 10-year Treasury yield close above 4.5%?', 'Financials', 'Event Contract')
  ],
  polymarket: [
    demoMarket('Will Bitcoin exceed $120,000 this quarter?', 'Crypto Markets', 'Binary Option (USDC)'),
    demoMarket('Will Ethereum exceed $5,000 before year-end?', 'Crypto Markets', 'Binary Option (USDC)'),
    demoMarket('Will Republicans control the House after the midterms?', 'Politics', 'Binary Option (USDC)', [6, 7, 8, 9, 10, 11]),
    demoMarket('Will the presidential race be decided by under 3 points?', 'Politics', 'Binary Option (USDC)', [8, 9, 10, 11]),
    demoMarket('Will a new frontier AI model launch before July?', 'Tech & AI', 'Binary Option (USDC)', [1, 2, 3, 4, 5]),
    demoMarket('Will the Fed cut rates in December?', 'Economics & Fed', 'Binary Option (USDC)', [10, 11, 12])
  ],
  forecastex: [
    demoMarket('Will US GDP growth exceed 2% this quarter?', 'Economics & Fed', 'Event Contract'),
    demoMarket('Will the Fed hold rates steady?', 'Economics & Fed', 'Event Contract'),
    demoMarket('Will core PCE come in below 2.8%?', 'Economics & Fed', 'Event Contract')
  ],
  robinhood: [
    demoMarket('Will Tesla close above $300 on Friday?', 'Financials', 'Event Contract'),
    demoMarket('Will Nvidia beat earnings estimates?', 'Financials', 'Event Contract', [2, 5, 8, 11]),
    demoMarket('Will the NBA finals go to 7 games?', 'Sports Contracts', 'Event Contract', [6])
  ],
  predictit: [
    demoMarket('Will the Senate confirm the nominee by month end?', 'Politics', 'Event Contract'),
    demoMarket('Will the party win the special election?', 'Politics', 'Event Contract', [2, 4, 6, 9, 11])
  ]
};
const DEMO_SOURCE_CODES = { draftkings: 'DK', fanduel: 'FD', betmgm: 'MGM', kalshi: 'KALSHI', polymarket: '0x', forecastex: 'FEX', robinhood: 'RH', predictit: 'PI' };

/** Split a whole-dollar total (in cents) into `count` whole-dollar pieces that sum exactly to the total. */
function splitDemoCents(totalCents, count, rand, floorCents = 2500) {
  if (count <= 0) {
    if (totalCents !== 0) throw new Error('Demo spec has a non-zero total with no rows.');
    return [];
  }
  const floor = Math.max(100, Math.min(floorCents, Math.floor(totalCents / count / 100) * 100));
  if (totalCents < count * floor) throw new Error('Demo spec total is too small for its row count.');
  const weights = Array.from({ length: count }, () => 0.45 + rand() * 1.1);
  const sum = weights.reduce((a, b) => a + b, 0);
  const pieces = weights.map(w => Math.max(floor, Math.floor((totalCents * w) / sum / 100) * 100));
  const idx = pieces.indexOf(Math.max(...pieces));
  pieces[idx] += totalCents - pieces.reduce((a, b) => a + b, 0);
  if (pieces[idx] < floor) throw new Error('Demo spec could not be balanced.');
  return pieces;
}

function pickDemoMarket(platform, month, rand) {
  const pool = DEMO_MARKET_POOLS[platform] || DEMO_MARKET_POOLS.draftkings;
  const inSeason = pool.filter(item => item.months.includes(month));
  const choices = inSeason.length ? inSeason : pool;
  return choices[Math.floor(rand() * choices.length)];
}

function demoOdds(platform, stake, net, won, rand) {
  if (platform === 'polymarket') {
    return won ? `${Math.max(1, Math.round((stake / (stake + net)) * 100))}¢ (Yes)` : `${30 + Math.floor(rand() * 50)}¢ (${rand() < 0.7 ? 'Yes' : 'No'})`;
  }
  if (won && stake > 0) {
    const dec = net / stake;
    return dec >= 1 ? `+${Math.round(dec * 100)}` : `-${Math.round(100 / dec)}`;
  }
  const losing = PREDICTION_PLATFORMS.includes(platform) ? ['+120', '-130', '+150', '+190'] : ['-110', '-110', '+120', '+150', '-125', '+200'];
  return losing[Math.floor(rand() * losing.length)];
}

function addDemoDays(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/** Build one tax year of demo rows. Group totals are inclusive of any hand-authored `extras` with the same key. */
function buildDemoYear(scenarioKey, spec, rand, stateRate) {
  const year = spec.year;
  const rows = [];
  const startMonth = spec.startMonth || 1;
  const startMs = Date.UTC(year, startMonth - 1, startMonth === 1 ? 4 : 2);
  const endMs = year >= 2026 ? Date.UTC(year, 10, 24) : Date.UTC(year, 11, 22);
  const pickDay = () => new Date(startMs + Math.floor((rand() * (endMs - startMs)) / 86400000) * 86400000).toISOString().slice(0, 10);
  const hhmm = () => `${String(10 + Math.floor(rand() * 12)).padStart(2, '0')}:${String(Math.floor(rand() * 12) * 5).padStart(2, '0')}`;
  const cents = n => Math.round(n * 100);
  const round2 = n => Math.round(n * 100) / 100;

  const baseRow = (bucket, platform, ymd, time) => ({
    date: `${ymd} ${time}`, platform, withholding: 0, w2g: false, fees: 0,
    acquisitionDate: bucket === 'prediction' ? addDemoDays(ymd, -(1 + Math.floor(rand() * 45))) : ymd,
    settlementDate: ymd, notes: 'Illustrative sample data', _bucket: bucket
  });

  for (const group of spec.groups) {
    const won = group.result === 'won';
    const extras = (spec.extras || []).filter(e => e.key === group.key);
    const extrasCents = extras.reduce((n, e) => n + cents(won ? e.payout - e.stake - (e.fees || 0) : e.stake + (e.fees || 0)), 0);
    const pieces = splitDemoCents(cents(group.total) - extrasCents, group.count, rand);
    for (const pieceCents of pieces) {
      const ymd = pickDay();
      const platform = group.platforms[Math.floor(rand() * group.platforms.length)];
      const market = pickDemoMarket(platform, Number(ymd.slice(5, 7)), rand);
      const row = { ...baseRow(group.bucket, platform, ymd, hhmm()), market: market.market, category: market.category, type: market.type, outcome: group.result };
      const net = pieceCents / 100;
      if (won) {
        const mult = [0.5, 0.9, 1, 1.5, 2, 3, 6][Math.floor(rand() * 7)];
        row.stake = Math.max(10, Math.round(net / mult / 5) * 5);
        row.fees = platform === 'predictit' ? round2(net * 0.10) : 0;
        row.payout = round2(row.stake + net + row.fees);
      } else {
        row.stake = net;
        row.payout = 0;
      }
      row.odds = demoOdds(platform, row.stake, net, won, rand);
      rows.push(row);
    }
    for (const extra of extras) {
      const { key, ...rest } = extra;
      const ymd = rest.date.slice(0, 10);
      rows.push({
        ...baseRow(group.bucket, rest.platform, ymd, rest.date.slice(11)), fees: 0, ...rest,
        outcome: group.result, settlementDate: rest.settlementDate || ymd, notes: rest.notes || 'Illustrative sample data'
      });
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));

  rows.forEach((row, index) => {
    const bucket = row._bucket; delete row._bucket;
    const realized = row.outcome === 'won' ? round2(row.payout - row.stake - row.fees) : -round2(row.stake + row.fees);
    row.id = `demo-${scenarioKey}-${year}-${String(index + 1).padStart(3, '0')}`;
    row.costBasis = row.stake; row.proceeds = row.payout;
    row.netProfit = realized;
    row.recommendedReserve = row.outcome === 'won' ? round2(Math.max(0, realized) * (0.22 + stateRate)) : 0;
    row.taxTreatment = bucket === 'prediction' ? 'capital' : 'wagering';
    const code = DEMO_SOURCE_CODES[row.platform] || 'REF';
    row.sourceReference = row.platform === 'polymarket'
      ? `0x${Math.floor(rand() * 0xffffffff).toString(16).padStart(8, '0')}${Math.floor(rand() * 0xffff).toString(16).padStart(4, '0')}`
      : `${code}-${year}-${row.date.slice(5, 7)}-${String(index + 1).padStart(3, '0')}`;
    if (spec.reviewEvery && (index + 1) % spec.reviewEvery === 0) row.taxTreatment = 'review';
    if (spec.missingSourceEvery && (index + 3) % spec.missingSourceEvery === 0) row.sourceReference = '';
  });

  (spec.pending || []).forEach((p, i) => {
    const bucket = PREDICTION_PLATFORMS.includes(p.platform) ? 'prediction' : 'wagering';
    rows.push({
      id: `demo-${scenarioKey}-${year}-p${i + 1}`, ...p, outcome: 'pending', payout: 0, proceeds: 0, costBasis: p.stake, fees: 0,
      netProfit: 0, withholding: 0, w2g: false, recommendedReserve: 0, acquisitionDate: p.date.slice(0, 10), settlementDate: '',
      sourceReference: `${DEMO_SOURCE_CODES[p.platform] || 'REF'}-${year}-open-${i + 1}`,
      taxTreatment: bucket === 'prediction' ? 'capital' : 'wagering', notes: 'Open position; excluded until it settles'
    });
  });
  return rows;
}

/** Statement totals per tax year, for pre-filling the reconciliation panel in demos. */
function buildDemoReconciliation(bets) {
  const round2 = n => Math.round(n * 100) / 100;
  const byYear = {};
  for (const bet of bets) {
    if (!['won', 'lost'].includes(bet.outcome)) continue;
    const year = String(bet.settlementDate || bet.date).slice(0, 4);
    const t = byYear[year] || (byYear[year] = { sportsbookWins: 0, sportsbookLosses: 0, sportsbookWithholding: 0, contractProceeds: 0, contractBasis: 0, _w: false, _p: false });
    if (getBetBucketForRecord(bet) === 'wagering') {
      t._w = true;
      if (bet.outcome === 'won') t.sportsbookWins += Math.max(0, getRealizedNet(bet)); else t.sportsbookLosses += Number(bet.costBasis) || 0;
      t.sportsbookWithholding += Number(bet.withholding) || 0;
    } else {
      t._p = true;
      t.contractProceeds += Number(bet.proceeds) || 0;
      t.contractBasis += (Number(bet.costBasis) || 0) + (Number(bet.fees) || 0);
    }
  }
  const years = Object.keys(byYear).sort();
  const out = {};
  years.forEach((year, i) => {
    const t = byYear[year]; const entry = {};
    if (t._w) Object.assign(entry, { sportsbookWins: round2(t.sportsbookWins), sportsbookLosses: round2(t.sportsbookLosses), sportsbookWithholding: round2(t.sportsbookWithholding) });
    if (t._p) Object.assign(entry, { contractProceeds: round2(t.contractProceeds), contractBasis: round2(t.contractBasis) });
    if (i === years.length - 1) { // current year: in progress, one deliberate difference to show the variance flow
      const only = {};
      if (entry.sportsbookWins !== undefined) only.sportsbookWins = round2(entry.sportsbookWins + 37.5);
      else if (entry.contractProceeds !== undefined) only.contractProceeds = round2(entry.contractProceeds - 112.4);
      out[year] = only;
    } else out[year] = entry;
  });
  return out;
}

const DEMO_PENDING_FED = { date: '2026-11-28 18:00', platform: 'kalshi', market: 'Will the Fed cut rates at the January 2027 meeting?', category: 'Economics & Fed', type: 'Event Contract', stake: 600, odds: '+120' };
const DEMO_PENDING_NFL = { date: '2026-11-29 12:00', platform: 'draftkings', market: 'Futures: AFC Champion to win the title', category: 'NFL Football', type: 'Futures', stake: 100, odds: '+700' };
const demoWagerPlatforms = ['draftkings', 'fanduel', 'betmgm'];

// Scenario definitions. `total` is inclusive of same-key extras; stated headline totals are for the 2026 tax year.
const DEMO_SCENARIO_DEFS = {
  default: {
    label: 'Standard Demo', seed: 1101, profile: {},
    years: [
      { year: 2025, groups: [
        { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 14200, count: 9 },
        { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 9800, count: 10 },
        { key: 'pw', bucket: 'prediction', result: 'won', platforms: ['kalshi', 'polymarket'], total: 3100, count: 4 },
        { key: 'pl', bucket: 'prediction', result: 'lost', platforms: ['kalshi', 'polymarket', 'predictit'], total: 8700, count: 7 }
      ] },
      { year: 2026, reviewEvery: 6, missingSourceEvery: 9, pending: [DEMO_PENDING_FED, DEMO_PENDING_NFL],
        extras: [
          { key: 'ww', date: '2026-03-08 14:20', platform: 'fanduel', market: '8-Leg College Basketball Parlay', category: 'College Basketball', type: 'Parlay', stake: 10, payout: 5510, odds: '+55000', withholding: 1320, w2g: true, notes: 'W-2G: win over $5,000 and at least 300x the wager; 24% withheld' },
          { key: 'ww', date: '2026-08-23 17:10', platform: 'betmgm', market: '10-Leg Same-Game Parlay', category: 'NFL Football', type: 'Parlay', stake: 15, payout: 6015, odds: '+40000', withholding: 0, w2g: false, notes: 'Demo: large win with no withholding recorded; check the W-2G' },
          { key: 'pw', date: '2026-02-10 11:05', platform: 'polymarket', market: 'Will Bitcoin exceed $100,000 by March 2026?', category: 'Crypto Markets', type: 'Binary Option (USDC)', stake: 2500, payout: 4900, odds: '51¢ (Yes)', acquisitionDate: '2025-01-20', notes: 'Held more than one year: long-term treatment' }
        ],
        groups: [
          { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 22400, count: 12 },
          { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 19900, count: 14 },
          { key: 'pw', bucket: 'prediction', result: 'won', platforms: ['kalshi', 'polymarket', 'robinhood'], total: 11200, count: 8 },
          { key: 'pl', bucket: 'prediction', result: 'lost', platforms: ['kalshi', 'polymarket', 'predictit'], total: 2600, count: 5 }
        ] }
    ]
  },
  casual: {
    label: 'Casual Winner', seed: 2202,
    profile: { state: 'NV', otherIncome: 65000, otherItemizedDeductions: 2000, reserveBalance: 500 },
    years: [
      { year: 2024, groups: [
        { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 1400, count: 4 },
        { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 900, count: 5 }] },
      { year: 2025, groups: [
        { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 2100, count: 5 },
        { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 2600, count: 9 }] },
      { year: 2026, reviewEvery: 5, missingSourceEvery: 8, groups: [
        { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 3200, count: 7 },
        { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 1800, count: 8 }] }
    ]
  },
  trap: {
    label: 'Standard Deduction Trap', seed: 3303,
    profile: { state: 'CA', otherIncome: 85000, otherItemizedDeductions: 3000, reserveBalance: 1200 },
    years: [
      { year: 2024, groups: [
        { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 18000, count: 14 },
        { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 16500, count: 17 }] },
      { year: 2025, groups: [
        { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 31500, count: 20 },
        { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 33200, count: 27 }] },
      { year: 2026, reviewEvery: 8, missingSourceEvery: 11,
        extras: [{ key: 'ww', date: '2026-05-17 19:40', platform: 'draftkings', market: '9-Leg Same-Game Parlay', category: 'MLB Baseball', type: 'Parlay', stake: 10, payout: 5210, odds: '+52000', withholding: 1248, w2g: true, notes: 'W-2G: win over $5,000 and at least 300x the wager; 24% withheld' }],
        groups: [
          { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 40000, count: 26 },
          { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 38000, count: 31 }] }
    ]
  },
  ohio_trap: {
    label: 'Ohio Estimate Demo', seed: 4404,
    profile: { state: 'OH', otherIncome: 70000, otherItemizedDeductions: 1000, reserveBalance: 400 },
    years: [
      { year: 2024, groups: [
        { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 9500, count: 8 },
        { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 9900, count: 11 }] },
      { year: 2025, groups: [
        { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 14000, count: 11 },
        { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 13200, count: 13 }] },
      { year: 2026, reviewEvery: 7, missingSourceEvery: 10,
        extras: [{ key: 'ww', date: '2026-10-04 16:15', platform: 'betmgm', market: '7-Leg NFL Parlay', category: 'NFL Football', type: 'Parlay', stake: 10, payout: 5210, odds: '+52000', withholding: 1248, w2g: true, notes: 'W-2G: win over $5,000 and at least 300x the wager; 24% withheld' }],
        groups: [
          { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 25000, count: 16 },
          { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 24000, count: 20 }] }
    ]
  },
  kalshi_pro: {
    label: 'Kalshi Trader', seed: 5505,
    profile: { state: 'FL', filingStatus: 'mfj', otherIncome: 140000, otherItemizedDeductions: 12000, reserveBalance: 4800 },
    years: [
      { year: 2024, startMonth: 10, groups: [
        { key: 'pw', bucket: 'prediction', result: 'won', platforms: ['kalshi'], total: 5100, count: 5 },
        { key: 'pl', bucket: 'prediction', result: 'lost', platforms: ['kalshi'], total: 3400, count: 4 }] },
      { year: 2025, groups: [
        { key: 'pw', bucket: 'prediction', result: 'won', platforms: ['kalshi', 'forecastex'], total: 9600, count: 13 },
        { key: 'pl', bucket: 'prediction', result: 'lost', platforms: ['kalshi', 'forecastex'], total: 17000, count: 19 }] },
      { year: 2026, reviewEvery: 5, missingSourceEvery: 9, pending: [DEMO_PENDING_FED], groups: [
        { key: 'pw', bucket: 'prediction', result: 'won', platforms: ['kalshi', 'forecastex'], total: 28500, count: 19 },
        { key: 'pl', bucket: 'prediction', result: 'lost', platforms: ['kalshi', 'forecastex'], total: 9200, count: 12 }] }
    ]
  },
  polymarket_trader: {
    label: 'Polymarket Trader', seed: 6606,
    profile: { state: 'NY', otherIncome: 115000, otherItemizedDeductions: 8500, reserveBalance: 4600 },
    years: [
      { year: 2024, startMonth: 8, groups: [
        { key: 'pw', bucket: 'prediction', result: 'won', platforms: ['polymarket'], total: 7200, count: 6 },
        { key: 'pl', bucket: 'prediction', result: 'lost', platforms: ['polymarket'], total: 2300, count: 5 }] },
      { year: 2025, groups: [
        { key: 'pw', bucket: 'prediction', result: 'won', platforms: ['polymarket'], total: 12500, count: 10 },
        { key: 'pl', bucket: 'prediction', result: 'lost', platforms: ['polymarket'], total: 17900, count: 14 }] },
      { year: 2026, reviewEvery: 6, missingSourceEvery: 10,
        extras: [{ key: 'pw', date: '2026-02-10 09:30', platform: 'polymarket', market: 'Will Ethereum exceed $4,000 by February 2026?', category: 'Crypto Markets', type: 'Binary Option (USDC)', stake: 4000, payout: 10000, odds: '40¢ (Yes)', acquisitionDate: '2025-01-20', notes: 'Held more than one year: long-term treatment' }],
        groups: [
          { key: 'pw', bucket: 'prediction', result: 'won', platforms: ['polymarket', 'robinhood'], total: 34500, count: 14 },
          { key: 'pl', bucket: 'prediction', result: 'lost', platforms: ['polymarket', 'robinhood'], total: 16200, count: 13 }] }
    ]
  },
  case_study_5: {
    label: 'Case Study 5', seed: 7707,
    profile: { state: 'OH', otherIncome: 75000, otherItemizedDeductions: 4500, reserveBalance: 1500 },
    years: [
      { year: 2024, groups: [
        { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 12500, count: 10 },
        { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 13400, count: 14 }] },
      { year: 2025, groups: [
        { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 22000, count: 15 },
        { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 21500, count: 20 }] },
      { year: 2026, reviewEvery: 7, groups: [
        { key: 'ww', bucket: 'wagering', result: 'won', platforms: demoWagerPlatforms, total: 30000, count: 20 },
        { key: 'wl', bucket: 'wagering', result: 'lost', platforms: demoWagerPlatforms, total: 28000, count: 24 }] }
    ]
  }
};

/** Upgrade the original 11 hand-written 2024 rows so they carry dates, treatments and references like the new rows. */
function upgradeLegacyDemoRows(rows) {
  return rows.map((bet, index) => {
    const ymd = String(bet.date).slice(0, 10);
    const open = index === 2 || index === 7; // leave two for the review queue
    return {
      ...bet, acquisitionDate: ymd, settlementDate: ymd, costBasis: bet.stake, proceeds: bet.payout, fees: 0,
      sourceReference: open ? '' : `${DEMO_SOURCE_CODES[bet.platform] || 'REF'}-2024-${ymd.slice(5, 7)}-${String(index + 1).padStart(3, '0')}`,
      taxTreatment: open ? 'review' : (PREDICTION_PLATFORMS.includes(bet.platform) ? 'capital' : 'wagering')
    };
  });
}

function buildDemoScenario(key) {
  const def = DEMO_SCENARIO_DEFS[key];
  if (!def) return null;
  const profile = { ...DEFAULT_PROFILE, ...def.profile };
  const stateRate = (TAX_CONSTANTS.states[profile.state] || { rate: 0 }).rate;
  const rand = createSeededRandom(def.seed);
  const generated = def.years.flatMap(spec => buildDemoYear(key, spec, rand, stateRate));
  const base = key === 'default' ? upgradeLegacyDemoRows(DEFAULT_BETS_2024) : [];
  const bets = [...base, ...generated].sort((a, b) => b.date.localeCompare(a.date));
  return { key, label: def.label, profile, bets, reconciliation: buildDemoReconciliation(bets) };
}

const DEFAULT_DEMO = buildDemoScenario('default');
const DEFAULT_BETS = DEFAULT_DEMO.bets;
const DEFAULT_RECONCILIATION = DEFAULT_DEMO.reconciliation;
const DEFAULT_BET_IDS = new Set(DEFAULT_BETS_2024.map(b => String(b.id)));
function isDemoBetId(id) {
  const value = String(id);
  return value.startsWith('demo-') || DEFAULT_BET_IDS.has(value);
}

function computeWageringTotals(bets) {
  let winnings = 0, losses = 0, withholding = 0;
  bets.filter(b => getBetBucketForRecord(b) === 'wagering').forEach(b => {
    if (b.outcome === 'won') { winnings += Math.max(0, getRealizedNet(b)); withholding += (b.withholding || 0); }
    else if (b.outcome === 'lost') losses += Math.abs(Number(b.costBasis ?? b.stake) || 0);
  });
  const r = n => Math.round(n * 100) / 100;
  return { gamblingWinnings: r(winnings), gamblingLosses: r(losses), federalWithholding: r(withholding) };
}

function escapeTaxText(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

// Import boundary: normalize external statement schemas before they reach the tax ledger.
class DataIntegrationService {
  static aliases = {
    id: ['id', 'transaction id', 'bet id', 'trade id', 'ticket id', 'reference id', 'order id'],
    date: ['date', 'transaction date', 'placed at', 'bet date', 'activity date', 'trade date', 'executed at', 'created at', 'timestamp'],
    platform: ['platform', 'sportsbook', 'exchange', 'provider', 'operator', 'venue'],
    market: ['market', 'event', 'description', 'bet description', 'contract', 'selection', 'market title', 'ticker', 'question', 'contract name', 'title'],
    category: ['category', 'sport', 'league', 'topic'], type: ['type', 'bet type', 'wager type', 'side', 'action'],
    stake: ['stake', 'wager', 'amount wagered', 'cost basis', 'basis', 'buy amount', 'cost', 'entry cost', 'total bought', 'risk'],
    payout: ['payout', 'gross proceeds', 'proceeds', 'return', 'gross winnings', 'settlement amount', 'settled amount', 'total payout', 'usdc received'],
    outcome: ['outcome', 'result', 'status'], odds: ['odds', 'price', 'avg price', 'entry price'],
    withholding: ['withholding', 'tax withheld', 'w-2g withholding'], fees: ['fees', 'commission', 'transaction fees', 'fee', 'fees paid'],
    acquisitionDate: ['acquisition date', 'purchase date', 'opened at', 'created at'], settlementDate: ['settlement date', 'settled date', 'close date', 'settled at', 'expiration date'],
    sourceReference: ['source reference', 'statement reference', 'transaction reference', 'wallet hash', 'tx hash', 'transaction hash'], notes: ['notes', 'memo']
  };

  static detectPreset(headers, fileName = '') {
    const normalizedHeaders = (headers || []).map(DataIntegrationService.normalizeHeader);
    const has = (...keys) => keys.some(k => normalizedHeaders.includes(k));
    const lowerName = String(fileName || '').toLowerCase();

    if (lowerName.includes('kalshi') || (has('ticker', 'contracts') && !has('platform'))) {
      return { key: 'kalshi', label: 'Kalshi Statement', defaultPlatform: 'kalshi' };
    }
    if (lowerName.includes('polymarket') || has('tx hash', 'transaction hash', 'usdc received')) {
      return { key: 'polymarket', label: 'Polymarket Activity / Wallet Export', defaultPlatform: 'polymarket' };
    }
    if (lowerName.includes('forecastex') || lowerName.includes('ibkr')) {
      return { key: 'forecastex', label: 'ForecastEx / IBKR Export', defaultPlatform: 'forecastex' };
    }
    if (lowerName.includes('robinhood')) {
      return { key: 'robinhood', label: 'Robinhood Event Contracts', defaultPlatform: 'robinhood' };
    }
    if (lowerName.includes('predictit') || has('contract name', 'fees paid')) {
      return { key: 'predictit', label: 'PredictIt Trade History', defaultPlatform: 'predictit' };
    }
    if (lowerName.includes('draftkings') || has('wager amount', 'amount won')) {
      return { key: 'draftkings', label: 'DraftKings Statement', defaultPlatform: 'draftkings' };
    }
    if (lowerName.includes('fanduel')) {
      return { key: 'fanduel', label: 'FanDuel Statement', defaultPlatform: 'fanduel' };
    }
    if (lowerName.includes('betmgm')) {
      return { key: 'betmgm', label: 'BetMGM Statement', defaultPlatform: 'betmgm' };
    }
    return { key: 'generic', label: 'Standard BetTax / Auto-Mapped CSV', defaultPlatform: '' };
  }

  static normalizeHeader(value) { return String(value ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' '); }
  static parseCsv(text) {
    const rows = []; let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch; }
      else if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); if (row.some(v => String(v).trim())) rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    row.push(cell); if (row.some(v => String(v).trim())) rows.push(row);
    if (rows.length < 2) throw new Error('The file has no transaction rows.');
    const headers = rows.shift().map(DataIntegrationService.normalizeHeader);
    return rows.map(values => Object.fromEntries(headers.map((header, i) => [header, values[i] ?? ''])));
  }

  static mapRow(row, customMapping = {}, defaultPlatform = '') {
    const normalized = Object.fromEntries(Object.entries(row).map(([key, value]) => [DataIntegrationService.normalizeHeader(key), value]));
    const result = {};
    Object.entries(DataIntegrationService.aliases).forEach(([field, names]) => {
      const overrideHeader = customMapping[field] ? DataIntegrationService.normalizeHeader(customMapping[field]) : '';
      if (overrideHeader && normalized[overrideHeader] !== undefined && String(normalized[overrideHeader]).trim() !== '') {
        result[field] = normalized[overrideHeader];
        return;
      }
      const found = names.find(name => normalized[name] !== undefined && String(normalized[name]).trim() !== '');
      if (found) result[field] = normalized[found];
    });
    if (!result.platform && defaultPlatform) result.platform = defaultPlatform;
    // BetTax's own export has separate acquisition/settlement dates and remains re-importable.
    if (!result.date) result.date = result.settlementDate || result.acquisitionDate;
    return result;
  }

  static parseAmount(value, field, rowNumber, issues, required = false) {
    if (value === undefined || String(value).trim() === '') { if (required) issues.push(`Row ${rowNumber}: ${field} is required.`); return null; }
    const parsed = Number(String(value).replace(/[,$\s]/g, '').replace(/^\((.*)\)$/, '-$1'));
    if (!Number.isFinite(parsed) || parsed < 0) { issues.push(`Row ${rowNumber}: ${field} must be a valid non-negative amount.`); return null; }
    return Math.round(parsed * 100) / 100;
  }

  static normalizeDate(value) {
    const pad = n => String(n).padStart(2, '0');
    const fromLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    // Validate a calendar date without any time-zone conversion.
    const ymd = (y, m, d) => {
      const year = Number(y), month = Number(m), day = Number(d);
      const probe = new Date(Date.UTC(year, month - 1, day));
      const ok = probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
      return ok ? `${year}-${pad(month)}-${pad(day)}` : '';
    };
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : '';
    if (typeof value === 'number') {
      if (value > 20000 && value < 80000) return new Date(Date.UTC(1899, 11, 30) + value * 86400000).toISOString().slice(0, 10); // Excel serial
      if (value >= 1e9 && value < 1e11) return fromLocal(new Date(value * 1000)); // epoch seconds
      if (value >= 1e11) return fromLocal(new Date(value)); // epoch milliseconds
      return '';
    }
    const text = String(value ?? '').trim();
    if (!text) return '';
    if (/^\d{9,13}$/.test(text)) return DataIntegrationService.normalizeDate(Number(text));
    // Parse calendar text explicitly. new Date('1/1/2026') is local midnight, and reading it back through
    // toISOString() shifts it to 2025-12-31 for anyone east of UTC, moving the record into the wrong tax year.
    let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T\s])/);
    if (m) return ymd(m[1], m[2], m[3]);
    m = text.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})(?:$|\s)/);
    if (m) return ymd(m[1], m[2], m[3]);
    m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?:$|[,\s])/);
    if (m) return ymd(m[3].length === 2 ? 2000 + Number(m[3]) : m[3], m[1], m[2]);
    const date = new Date(text);
    return Number.isFinite(date.getTime()) ? fromLocal(date) : '';
  }

  static identityKeys(bet) {
    const platform = String(bet.platform || '').trim().toLowerCase();
    const reference = String(bet.sourceReference || bet.id || '').trim().toLowerCase();
    const date = String(bet.settlementDate || bet.date || '').slice(0, 10);
    const market = String(bet.market || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const cents = value => Math.round((Number(value) || 0) * 100);
    const keys = [];
    if (reference) keys.push(`ref:${platform}|${reference}`);
    if (platform && date && market) {
      keys.push(`row:${platform}|${date}|${market}|${cents(bet.costBasis ?? bet.stake)}|${cents(bet.proceeds ?? bet.payout)}|${bet.outcome}`);
    }
    return keys;
  }

  static validateAndTransform(rawRows, fileName, options = {}) {
    const accepted = [], exceptions = [], seen = new Set();
    const detectedPreset = rawRows.length ? DataIntegrationService.detectPreset(Object.keys(rawRows[0]), fileName) : { defaultPlatform: '' };
    const defaultPlatform = options.defaultPlatform ?? detectedPreset.defaultPlatform ?? '';
    const customMapping = options.customMapping || {};
    const platforms = {
      dk: 'draftkings', draftkings: 'draftkings', 'draft kings': 'draftkings',
      fd: 'fanduel', fanduel: 'fanduel', 'fan duel': 'fanduel',
      betmgm: 'betmgm', 'bet mgm': 'betmgm',
      kalshi: 'kalshi',
      polymarket: 'polymarket',
      forecastex: 'forecastex', 'forecast ex': 'forecastex', 'interactive brokers forecastex': 'forecastex', 'ibkr forecastex': 'forecastex',
      robinhood: 'robinhood', 'robinhood event contracts': 'robinhood', rh: 'robinhood',
      predictit: 'predictit', 'predict it': 'predictit'
    };
    rawRows.forEach((source, index) => {
      const line = index + 2, issues = [], row = DataIntegrationService.mapRow(source, customMapping, defaultPlatform);
      const platform = platforms[String(row.platform ?? '').trim().toLowerCase()];
      if (!platform) issues.push(`Row ${line}: platform is missing or unsupported.`);
      const date = DataIntegrationService.normalizeDate(row.date);
      if (!date) issues.push(`Row ${line}: date is missing or invalid.`);
      const settlementDate = DataIntegrationService.normalizeDate(row.settlementDate) || date;
      const settlementYear = Number(String(settlementDate).slice(0, 4));
      const outcomeValue = String(row.outcome ?? '').trim().toLowerCase();
      if (date && ['won', 'win', 'winner', 'settled win', 'lost', 'loss', 'loser', 'settled loss'].includes(outcomeValue) && !FEDERAL_TAX_YEAR_RULES[settlementYear]) {
        issues.push(`Row ${line}: tax-year rules are not loaded for ${settlementYear}; import settled activity from ${describeSupportedYears()} only.`);
      }
      if (!String(row.market ?? '').trim()) issues.push(`Row ${line}: market/description is required.`);
      const stake = DataIntegrationService.parseAmount(row.stake, 'stake', line, issues, true);
      const payout = DataIntegrationService.parseAmount(row.payout ?? (['lost', 'loss', 'loser'].includes(String(row.outcome ?? '').trim().toLowerCase()) ? 0 : undefined), 'payout/proceeds', line, issues, true);
      const outcomeInput = String(row.outcome ?? '').trim().toLowerCase();
      let outcome = ({ win: 'won', won: 'won', winner: 'won', 'settled win': 'won', loss: 'lost', lost: 'lost', loser: 'lost', 'settled loss': 'lost', pending: 'pending', open: 'pending', unsettled: 'pending' })[outcomeInput];
      if (!outcome && Number.isFinite(stake) && Number.isFinite(payout)) {
        outcome = payout > stake ? 'won' : payout === 0 ? 'lost' : 'won';
      }
      if (!outcome) issues.push(`Row ${line}: outcome must be won, lost, or pending.`);
      const withholding = DataIntegrationService.parseAmount(row.withholding ?? 0, 'withholding', line, issues);
      const fees = DataIntegrationService.parseAmount(row.fees ?? 0, 'fees', line, issues);
      if (issues.length) { exceptions.push({ line, issues }); return; }
      const sourceReference = String(row.sourceReference || row.id || `Imported ${platform}:${date}:${String(row.market).trim().toLowerCase()}:${stake}:${payout}:${outcome}`).trim();
      const bet = {
        id: String(row.id || `import-${Date.now()}-${line}-${Math.random().toString(36).slice(2, 7)}`), date,
        platform, market: String(row.market).trim(), category: String(row.category || 'Imported activity').trim(), type: String(row.type || 'Imported').trim(),
        stake, costBasis: stake, payout, proceeds: payout, fees: fees ?? 0,
        acquisitionDate: DataIntegrationService.normalizeDate(row.acquisitionDate) || date, settlementDate: DataIntegrationService.normalizeDate(row.settlementDate) || (outcome === 'pending' ? '' : date),
        sourceReference, taxTreatment: 'review', odds: String(row.odds || ''), outcome,
        netProfit: outcome === 'pending' ? 0 : payout - stake - (fees ?? 0), withholding: withholding ?? 0, w2g: (withholding ?? 0) > 0,
        recommendedReserve: 0, notes: String(row.notes || `Imported from ${fileName}; confirm tax treatment.`).trim()
      };
      const today = getLocalDateString();
      if (outcome !== 'pending' && (settlementDate || date) > today) {
        bet.taxTreatment = 'review';
        bet.notes += ' Future settlement date; verify before including in tax-year totals.';
        exceptions.push({ line, issues: ['Future settlement date accepted but flagged for review.'] });
      }
      const identityKeys = DataIntegrationService.identityKeys(bet);
      if (identityKeys.some(key => seen.has(key))) {
        exceptions.push({ line, issues: ['Duplicate transaction in this file; row skipped.'] });
        return;
      }
      identityKeys.forEach(key => seen.add(key));
      accepted.push(bet);
    });
    return { accepted, exceptions };
  }

  static async fetchPolymarketWalletHistory(address) {
    const clean = String(address || '').trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(clean)) {
      throw new Error('Enter a valid 42-character Polygon wallet address starting with 0x.');
    }
    if (typeof fetch !== 'function') {
      throw new Error('Network fetch is unavailable in this environment.');
    }
    const url = `https://data-api.polymarket.com/closed-positions?user=${encodeURIComponent(clean)}&limit=50`;
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      throw new Error(`Polymarket API returned HTTP ${response.status}. Try exporting a CSV from Polymarket instead.`);
    }
    const items = await response.json();
    if (!Array.isArray(items) || !items.length) return [];
    const today = getLocalDateString();
    return items.map((pos, idx) => {
      const stake = Math.max(0, Number(pos.totalBought ?? pos.initialValue ?? pos.costBasis) || 0);
      const realizedPnl = Number(pos.realizedPnl ?? pos.pnl);
      const rawPayout = Number.isFinite(Number(pos.currentValue ?? pos.payout))
        ? Math.max(0, Number(pos.currentValue ?? pos.payout))
        : Number.isFinite(realizedPnl)
          ? Math.max(0, stake + realizedPnl)
          : 0;
      const settledDate = DataIntegrationService.normalizeDate(pos.timestamp ? Number(pos.timestamp) * 1000 : (pos.closedAt || pos.endDate)) || today;
      const outcome = rawPayout > stake ? 'won' : 'lost';
      const sourceReference = String(pos.transactionHash || pos.conditionId || `polymarket-${clean.slice(0, 8)}-${idx + 1}`).trim();
      return {
        id: `poly-${sourceReference.slice(0, 16)}-${idx}`,
        date: settledDate,
        platform: 'polymarket',
        market: String(pos.title || pos.question || pos.slug || 'Polymarket closed position').trim(),
        category: String(pos.category || 'Web3 Prediction').trim(),
        type: `Binary Option (${pos.outcome || 'USDC'})`,
        stake: Math.round(stake * 100) / 100,
        costBasis: Math.round(stake * 100) / 100,
        payout: Math.round(rawPayout * 100) / 100,
        proceeds: Math.round(rawPayout * 100) / 100,
        fees: 0,
        acquisitionDate: settledDate,
        settlementDate: settledDate,
        sourceReference,
        taxTreatment: 'review',
        odds: pos.avgPrice ? `${Math.round(Number(pos.avgPrice) * 100)}¢` : '',
        outcome,
        netProfit: Math.round((rawPayout - stake) * 100) / 100,
        withholding: 0,
        w2g: false,
        recommendedReserve: 0,
        notes: `Read-only Polygon import (${clean.slice(0, 6)}…${clean.slice(-4)})`
      };
    }).filter(row => row.stake > 0 || row.proceeds > 0);
  }
}

// Future providers implement these boundaries; no provider-specific credentials are stored here.
class TaxEngineAdapter { calculate() { throw new Error('Tax engine adapter must implement calculate().'); } }
class TaxRateProviderAdapter { getRates() { throw new Error('Tax rate provider must implement getRates().'); } }

// ==========================================
// 3. CLIENT-SIDE VAULT CRYPTO & STATE STORE
// ==========================================

const VAULT_FORMAT = 'bettax-vault-v1';
const VAULT_KDF_ITERATIONS = 210000;
const VAULT_MIN_PASSPHRASE_LENGTH = 8;

class VaultCrypto {
  static isSupported() {
    return Boolean(
      typeof globalThis !== 'undefined' &&
      globalThis.crypto &&
      globalThis.crypto.subtle &&
      typeof globalThis.crypto.getRandomValues === 'function' &&
      typeof TextEncoder !== 'undefined' &&
      typeof TextDecoder !== 'undefined'
    );
  }

  static assertSupported() {
    if (!VaultCrypto.isSupported()) {
      throw new Error('Browser encryption requires HTTPS, localhost, or a local file context with Web Crypto API support.');
    }
  }

  static validatePassphrase(passphrase) {
    if (typeof passphrase !== 'string' || passphrase.length < VAULT_MIN_PASSPHRASE_LENGTH) {
      throw new Error(`Passphrase must be at least ${VAULT_MIN_PASSPHRASE_LENGTH} characters.`);
    }
  }

  static randomBytes(length) {
    VaultCrypto.assertSupported();
    const bytes = new Uint8Array(length);
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }

  static toBase64(bytes) {
    const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (typeof Buffer !== 'undefined') return Buffer.from(view).toString('base64');
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < view.length; i += chunkSize) {
      binary += String.fromCharCode(...view.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  static fromBase64(base64) {
    if (typeof base64 !== 'string' || !base64.trim()) {
      throw new Error('Invalid encoded vault field.');
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(base64, 'base64'));
    }
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  static async deriveKey(passphrase, saltBytes, iterations = VAULT_KDF_ITERATIONS) {
    VaultCrypto.assertSupported();
    if (typeof passphrase !== 'string' || !passphrase.length) {
      throw new Error('Passphrase is required.');
    }
    const encoder = new TextEncoder();
    const keyMaterial = await globalThis.crypto.subtle.importKey(
      'raw',
      encoder.encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return globalThis.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  static async encryptWithKey(data, key, saltBytes, iterations = VAULT_KDF_ITERATIONS) {
    VaultCrypto.assertSupported();
    const iv = VaultCrypto.randomBytes(12);
    const encoded = new TextEncoder().encode(JSON.stringify(data));
    const cipherBuffer = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encoded
    );
    return {
      format: VAULT_FORMAT,
      kdf: 'PBKDF2-SHA256',
      iterations,
      salt: VaultCrypto.toBase64(saltBytes),
      cipher: 'AES-256-GCM',
      iv: VaultCrypto.toBase64(iv),
      ciphertext: VaultCrypto.toBase64(new Uint8Array(cipherBuffer)),
      updatedAt: new Date().toISOString()
    };
  }

  static async encryptPayload(data, passphrase) {
    VaultCrypto.validatePassphrase(passphrase);
    const saltBytes = VaultCrypto.randomBytes(16);
    const key = await VaultCrypto.deriveKey(passphrase, saltBytes, VAULT_KDF_ITERATIONS);
    return VaultCrypto.encryptWithKey(data, key, saltBytes, VAULT_KDF_ITERATIONS);
  }

  static async decryptPayload(envelope, passphrase) {
    VaultCrypto.assertSupported();
    if (!envelope || typeof envelope !== 'object' || envelope.format !== VAULT_FORMAT || envelope.cipher !== 'AES-256-GCM' || envelope.kdf !== 'PBKDF2-SHA256') {
      throw new Error('Unrecognized vault or backup file format.');
    }
    if (typeof passphrase !== 'string' || !passphrase.length) {
      throw new Error('Enter your passphrase to decrypt.');
    }
    const iterations = Number(envelope.iterations);
    if (!Number.isInteger(iterations) || iterations < 100000) {
      throw new Error('Invalid vault key-derivation settings.');
    }
    const saltBytes = VaultCrypto.fromBase64(envelope.salt);
    const iv = VaultCrypto.fromBase64(envelope.iv);
    const ciphertext = VaultCrypto.fromBase64(envelope.ciphertext);
    const key = await VaultCrypto.deriveKey(passphrase, saltBytes, iterations);
    let plainBuffer;
    try {
      plainBuffer = await globalThis.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        key,
        ciphertext
      );
    } catch (_) {
      throw new Error('Incorrect passphrase or corrupted encrypted data.');
    }
    let data;
    try {
      data = JSON.parse(new TextDecoder().decode(plainBuffer));
    } catch (_) {
      throw new Error('Decrypted payload is not valid JSON.');
    }
    return { data, session: { key, saltBytes, iterations } };
  }
}

class BetTaxStore {
  constructor() {
    this.storageKey = 'bettax_app_state_v2';
    this.vaultStorageKey = 'bettax_encrypted_vault_v1';
    this.vaultSession = null;
    this.isLocked = false;
    this.saveQueue = Promise.resolve();
    this.listeners = [];
    this.state = this.loadState();
  }

  removeStorageKey(key) {
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') {
        localStorage.removeItem(key);
      } else if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
        localStorage.setItem(key, '');
      }
    } catch (_) { /* ignore */ }
  }

  hasEncryptedVault() {
    try {
      return Boolean(localStorage.getItem(this.vaultStorageKey));
    } catch (_) {
      return false;
    }
  }

  createDefaultState() {
    const bets = DEFAULT_BETS.map(b => this.normalizeBet(b));
    return {
      profile: { ...DEFAULT_PROFILE, ...computeWageringTotals(bets) },
      bets,
      autoSyncWinnings: true,
      profileReviewed: false,
      activeScenario: 'default',
      reconciliation: JSON.parse(JSON.stringify(DEFAULT_RECONCILIATION)),
      connectedPlatforms: Object.fromEntries(
        Object.entries(DEFAULT_CONNECTED_PLATFORMS).map(([key, value]) => [key, { ...value }])
      )
    };
  }

  createLockedPlaceholderState() {
    return {
      profile: {
        state: DEFAULT_PROFILE.state,
        filingStatus: DEFAULT_PROFILE.filingStatus,
        otherIncome: 0,
        gamblingWinnings: 0,
        gamblingLosses: 0,
        federalWithholding: 0,
        otherItemizedDeductions: 0,
        reserveBalance: 0,
        reserveStrategy: DEFAULT_PROFILE.reserveStrategy
      },
      bets: [],
      autoSyncWinnings: true,
      profileReviewed: false,
      activeScenario: 'custom',
      reconciliation: {},
      connectedPlatforms: Object.fromEntries(
        Object.entries(DEFAULT_CONNECTED_PLATFORMS).map(([key, value]) => [key, { ...value }])
      )
    };
  }

  normalizeLoadedState(parsed, allowPlaintextCleanupWrite = false) {
    if (!parsed || typeof parsed !== 'object' || !parsed.profile || !Array.isArray(parsed.bets)) {
      throw new Error('Saved BetTax state is missing profile or ledger data.');
    }
    parsed.profile = { ...DEFAULT_PROFILE, ...parsed.profile };
    parsed.bets = (parsed.bets || []).map(b => this.normalizeBet(b));
    parsed.reconciliation = parsed.reconciliation || {};
    parsed.profileReviewed = parsed.profileReviewed === true;
    const hasImportedRows = parsed.bets.some(b => !isDemoBetId(b.id) && String(b.sourceReference || '').trim());
    if (hasImportedRows && parsed.bets.some(b => isDemoBetId(b.id))) {
      parsed.bets = parsed.bets.filter(b => !isDemoBetId(b.id));
      if (allowPlaintextCleanupWrite) {
        // Persist this one-time cleanup so the bundled example ledger does not
        // reappear beside a user's imported statement activity.
        localStorage.setItem(this.storageKey, JSON.stringify(parsed));
      }
    }
    if (parsed.connectedPlatforms) {
      Object.entries(DEFAULT_CONNECTED_PLATFORMS).forEach(([key, fallback]) => {
        if (!parsed.connectedPlatforms[key]) {
          parsed.connectedPlatforms[key] = { ...fallback };
        }
      });
    } else {
      parsed.connectedPlatforms = Object.fromEntries(
        Object.entries(DEFAULT_CONNECTED_PLATFORMS).map(([key, value]) => [key, { ...value }])
      );
    }
    const usesManualPredictionTotals = ['kalshi_pro', 'polymarket_trader'].includes(parsed.activeScenario);
    if (parsed.autoSyncWinnings === false && parsed.profile && !usesManualPredictionTotals) {
      const legacyTotals = parsed.bets.reduce((totals, b) => {
        if (b.outcome === 'won') totals.wins += Math.max(0, Number(b.netProfit) || 0);
        if (b.outcome === 'lost') totals.losses += Math.abs(Number(b.stake) || 0);
        if (b.outcome === 'won') totals.withholding += Number(b.withholding) || 0;
        return totals;
      }, { wins: 0, losses: 0, withholding: 0 });
      const profileMatchesLegacyTotals = ['gamblingWinnings', 'gamblingLosses', 'federalWithholding'].every((key, index) => {
        const expected = [legacyTotals.wins, legacyTotals.losses, legacyTotals.withholding][index];
        return Math.abs((Number(parsed.profile[key]) || 0) - expected) < 0.01;
      });
      if (profileMatchesLegacyTotals) {
        const wagering = parsed.bets.filter(b => getBetBucketForRecord(b) === 'wagering');
        parsed.profile.gamblingWinnings = wagering.filter(b => b.outcome === 'won').reduce((n, b) => n + Math.max(0, Number(b.netProfit) || 0), 0);
        parsed.profile.gamblingLosses = wagering.filter(b => b.outcome === 'lost').reduce((n, b) => n + Math.abs(Number(b.stake) || 0), 0);
        parsed.profile.federalWithholding = wagering.filter(b => b.outcome === 'won').reduce((n, b) => n + (Number(b.withholding) || 0), 0);
      }
    }
    if (!parsed.activeScenario) parsed.activeScenario = 'custom';
    return parsed;
  }

  loadState() {
    if (this.hasEncryptedVault()) {
      this.isLocked = true;
      this.removeStorageKey(this.storageKey);
      return this.createLockedPlaceholderState();
    }

    try {
      const saved = localStorage.getItem(this.storageKey);
      if (saved) {
        return this.normalizeLoadedState(JSON.parse(saved), true);
      }
    } catch (e) {
      console.warn('Could not read from localStorage, using defaults', e);
    }

    return this.createDefaultState();
  }

  normalizeBet(bet) {
    const dateOnly = String(bet.date || getLocalDateString()).slice(0, 10);
    return {
      ...bet,
      acquisitionDate: bet.acquisitionDate || dateOnly,
      settlementDate: bet.settlementDate || '',
      costBasis: Number.isFinite(Number(bet.costBasis)) ? Number(bet.costBasis) : Number(bet.stake) || 0,
      proceeds: Number.isFinite(Number(bet.proceeds)) ? Number(bet.proceeds) : Number(bet.payout) || 0,
      fees: Number.isFinite(Number(bet.fees)) ? Number(bet.fees) : 0,
      sourceReference: bet.sourceReference || '',
      taxTreatment: ['wagering', 'capital', 'review'].includes(bet.taxTreatment) ? bet.taxTreatment : 'review'
    };
  }

  togglePlatformConnection(key) {
    if (this.state.connectedPlatforms && this.state.connectedPlatforms[key]) {
      const p = this.state.connectedPlatforms[key];
      p.connected = !p.connected;
      p.status = p.connected ? (PLATFORM_SYNC_STATUS[key] || 'Demo feed') : 'Demo off';
      p.lastSync = p.connected ? 'Just now' : 'Never';
      this.saveState();
    }
  }

  saveState() {
    if (this.isLocked) return;

    if (this.vaultSession) {
      const session = this.vaultSession;
      const snapshot = JSON.parse(JSON.stringify(this.state));
      this.saveQueue = this.saveQueue.then(async () => {
        if (this.isLocked || this.vaultSession !== session) return;
        const envelope = await VaultCrypto.encryptWithKey(snapshot, session.key, session.saltBytes, session.iterations);
        localStorage.setItem(this.vaultStorageKey, JSON.stringify(envelope));
        this.removeStorageKey(this.storageKey);
      }).catch(e => {
        console.warn('Could not save encrypted vault to localStorage', e);
      });
      this.notify();
      return;
    }

    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.state));
    } catch (e) {
      console.warn('Could not save to localStorage', e);
    }
    this.notify();
  }

  async flushEncryptedSaves() {
    await this.saveQueue;
  }

  async enableVaultLock(passphrase) {
    VaultCrypto.validatePassphrase(passphrase);
    const saltBytes = VaultCrypto.randomBytes(16);
    const key = await VaultCrypto.deriveKey(passphrase, saltBytes, VAULT_KDF_ITERATIONS);
    const snapshot = JSON.parse(JSON.stringify(this.state));
    const envelope = await VaultCrypto.encryptWithKey(snapshot, key, saltBytes, VAULT_KDF_ITERATIONS);
    localStorage.setItem(this.vaultStorageKey, JSON.stringify(envelope));
    this.removeStorageKey(this.storageKey);
    this.vaultSession = { key, saltBytes, iterations: VAULT_KDF_ITERATIONS };
    this.isLocked = false;
    this.saveQueue = Promise.resolve();
    this.notify();
  }

  async unlockVault(passphrase) {
    const raw = localStorage.getItem(this.vaultStorageKey);
    if (!raw) throw new Error('No encrypted vault found in this browser.');
    let envelope;
    try {
      envelope = JSON.parse(raw);
    } catch (_) {
      throw new Error('Stored encrypted vault data is corrupted.');
    }
    const { data, session } = await VaultCrypto.decryptPayload(envelope, passphrase);
    this.state = this.normalizeLoadedState(data, false);
    this.vaultSession = session;
    this.isLocked = false;
    this.saveQueue = Promise.resolve();
    this.notify();
  }

  async lockVault() {
    if (!this.hasEncryptedVault()) return;
    await this.flushEncryptedSaves();
    this.vaultSession = null;
    this.isLocked = true;
    this.state = this.createLockedPlaceholderState();
    this.notify();
  }

  async changeVaultPassphrase(currentPassphrase, newPassphrase) {
    VaultCrypto.validatePassphrase(newPassphrase);
    const raw = localStorage.getItem(this.vaultStorageKey);
    if (!raw) throw new Error('No encrypted vault is currently active.');
    await VaultCrypto.decryptPayload(JSON.parse(raw), currentPassphrase);
    await this.enableVaultLock(newPassphrase);
  }

  async disableVaultLock(currentPassphrase) {
    const raw = localStorage.getItem(this.vaultStorageKey);
    if (raw) {
      await VaultCrypto.decryptPayload(JSON.parse(raw), currentPassphrase);
    }
    await this.flushEncryptedSaves();
    this.vaultSession = null;
    this.isLocked = false;
    this.removeStorageKey(this.vaultStorageKey);
    localStorage.setItem(this.storageKey, JSON.stringify(this.state));
    this.notify();
  }

  eraseEncryptedVaultAndReset() {
    this.vaultSession = null;
    this.isLocked = false;
    this.saveQueue = Promise.resolve();
    this.removeStorageKey(this.vaultStorageKey);
    this.removeStorageKey(this.storageKey);
    this.state = this.createDefaultState();
    this.saveState();
  }

  async exportEncryptedBackup(passphrase) {
    if (this.isLocked) throw new Error('Unlock the vault before exporting your backup.');
    await this.flushEncryptedSaves();
    return VaultCrypto.encryptPayload(this.state, passphrase);
  }

  async importEncryptedBackup(envelope, passphrase) {
    const { data } = await VaultCrypto.decryptPayload(envelope, passphrase);
    const normalized = this.normalizeLoadedState(data, false);
    const wasLocked = this.isLocked;
    this.state = normalized;
    if (wasLocked || (this.hasEncryptedVault() && !this.vaultSession)) {
      await this.enableVaultLock(passphrase);
      return { unlockedWithBackupPassphrase: true };
    }
    this.saveState();
    await this.flushEncryptedSaves();
    return { unlockedWithBackupPassphrase: false };
  }

  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  notify() {
    this.listeners.forEach(fn => fn(this.state));
  }

  updateProfile(partial) {
    this.state.profile = { ...this.state.profile, ...partial };
    this.state.profileReviewed = false;
    this.state.activeScenario = 'custom';
    this.saveState();
  }

  setReserveBalance(amount) {
    this.state.profile.reserveBalance = Number(amount);
    this.state.activeScenario = 'custom';
    this.saveState();
  }

  addBet(bet) {
    this.addBets([bet]);
  }

  addBets(bets) {
    this.state.bets = [...bets.map(bet => this.normalizeBet(bet)), ...this.state.bets];
    this.state.activeScenario = 'custom';
    if (this.state.autoSyncWinnings) {
      this.syncTotalsFromBets();
    }
    this.saveState();
  }

  deleteBet(id) {
    this.state.bets = this.state.bets.filter(b => b.id !== id);
    this.state.activeScenario = 'custom';
    if (this.state.autoSyncWinnings) {
      this.syncTotalsFromBets();
    }
    this.saveState();
  }

  updateBet(id, partial) {
    const index = this.state.bets.findIndex(b => b.id === id);
    if (index < 0) return;
    this.state.bets[index] = this.normalizeBet({ ...this.state.bets[index], ...partial });
    this.state.bets[index].netProfit = getRealizedNet(this.state.bets[index]);
    this.state.activeScenario = 'custom';
    if (this.state.autoSyncWinnings) this.syncTotalsFromBets();
    this.saveState();
  }

  /** Apply the same change to several records with a single save. Returns how many records changed. */
  updateBets(ids, partial) {
    const wanted = new Set(ids);
    let changed = 0;
    this.state.bets = this.state.bets.map(bet => {
      if (!wanted.has(bet.id)) return bet;
      changed++;
      const next = this.normalizeBet({ ...bet, ...partial });
      next.netProfit = getRealizedNet(next);
      return next;
    });
    if (!changed) return 0;
    this.state.activeScenario = 'custom';
    if (this.state.autoSyncWinnings) this.syncTotalsFromBets();
    this.saveState();
    return changed;
  }

  deleteBets(ids) {
    const doomed = new Set(ids);
    const before = this.state.bets.length;
    this.state.bets = this.state.bets.filter(bet => !doomed.has(bet.id));
    const removed = before - this.state.bets.length;
    if (!removed) return 0;
    this.state.activeScenario = 'custom';
    if (this.state.autoSyncWinnings) this.syncTotalsFromBets();
    this.saveState();
    return removed;
  }

  /** Replace the whole ledger (used by Undo). */
  replaceBets(bets) {
    this.state.bets = bets.map(bet => this.normalizeBet(bet));
    this.state.activeScenario = 'custom';
    if (this.state.autoSyncWinnings) this.syncTotalsFromBets();
    this.saveState();
  }

  clearBets() {
    this.state.bets = [];
    this.state.activeScenario = 'custom';
    if (this.state.autoSyncWinnings) {
      this.syncTotalsFromBets();
    }
    this.saveState();
  }

  resetToDefault() {
    this.state.profile = { ...DEFAULT_PROFILE };
    this.state.bets = JSON.parse(JSON.stringify(DEFAULT_BETS)).map(b => this.normalizeBet(b));
    this.state.autoSyncWinnings = true;
    this.state.profileReviewed = false;
    this.state.activeScenario = 'default';
    this.state.reconciliation = JSON.parse(JSON.stringify(DEFAULT_RECONCILIATION));
    this.syncTotalsFromBets();
    this.saveState();
  }

  syncTotalsFromBets() {
    // Whole-ledger (all years) wagering totals, kept for legacy/manual mode. With auto-calculate on, the
    // dashboard derives each year's figures from the ledger itself, so these fields are display-only.
    Object.assign(this.state.profile, computeWageringTotals(this.state.bets));
  }

  /** True when the ledger holds anything other than bundled demo rows (i.e. the user's own data). */
  hasUserLedgerData() {
    return this.state.bets.some(b => !isDemoBetId(b.id));
  }

  loadScenario(scenarioName) {
    if (scenarioName === 'default') {
      this.resetToDefault();
      return;
    }
    const scenario = buildDemoScenario(scenarioName);
    if (!scenario) return;
    // Scenarios now ship a three-year ledger (2024-2026) whose 2026 totals match the scenario's stated figures.
    this.state.activeScenario = scenarioName;
    this.state.profileReviewed = false;
    this.state.profile = { ...scenario.profile };
    this.state.bets = scenario.bets.map(b => this.normalizeBet(b));
    this.state.reconciliation = JSON.parse(JSON.stringify(scenario.reconciliation));
    this.state.autoSyncWinnings = true;
    this.syncTotalsFromBets();
    this.saveState();
  }
}

// ==========================================
// 4. TAX CALCULATION MATHEMATICS
// ==========================================

class TaxCalculator {
  static computeBracketsTax(taxableIncome, status, taxYear = new Date().getFullYear()) {
    if (taxableIncome <= 0) return 0;
    const year = this.getSupportedTaxYear(taxYear);
    const brackets = FEDERAL_BRACKETS_BY_YEAR[year][status] || FEDERAL_BRACKETS_BY_YEAR[year].single;
    let tax = 0;
    let previousLimit = 0;

    for (const [upTo, rate] of brackets) {
      if (taxableIncome > previousLimit) {
        const taxableInBracket = Math.min(taxableIncome, upTo) - previousLimit;
        tax += taxableInBracket * rate;
        previousLimit = upTo;
      } else {
        break;
      }
    }
    return tax;
  }

  static getSupportedTaxYear(taxYear) {
    const requested = Number(taxYear) || new Date().getFullYear();
    if (!FEDERAL_TAX_YEAR_RULES[requested]) throw new Error(`Federal tax-year rules are not loaded for ${requested}.`);
    return requested;
  }

  /** State info for a tax year: the 2024 baseline row plus any later verified rate change. */
  static getStateInfo(stateCode, taxYear) {
    const base = TAX_CONSTANTS.states[stateCode] || TAX_CONSTANTS.states.OH;
    let rate = base.rate;
    let rateEffectiveYear = STATE_RATE_BASELINE_YEAR;
    for (const [year, value] of STATE_RATE_CHANGES[stateCode] || []) {
      if (year <= Number(taxYear)) { rate = value; rateEffectiveYear = year; }
    }
    const rateStatus = base.rate === 0 ? 'no-tax' : rateEffectiveYear > STATE_RATE_BASELINE_YEAR ? 'updated' : (Number(taxYear) > STATE_RATE_BASELINE_YEAR ? 'baseline-unchecked' : 'baseline');
    return { ...base, rate, rateEffectiveYear, rateStatus };
  }

  static getSupportedTaxYears() {
    return Object.keys(FEDERAL_TAX_YEAR_RULES).map(Number).sort((a, b) => a - b);
  }

  static isSupportedTaxYear(taxYear) {
    return Object.prototype.hasOwnProperty.call(FEDERAL_TAX_YEAR_RULES, Number(taxYear));
  }

  static getLatestSupportedTaxYear() {
    const years = this.getSupportedTaxYears();
    return years[years.length - 1];
  }

  static getMarginalFederalRate(taxableIncome, status, taxYear = new Date().getFullYear()) {
    if (taxableIncome <= 0) return 0.10;
    const year = this.getSupportedTaxYear(taxYear);
    const brackets = FEDERAL_BRACKETS_BY_YEAR[year][status] || FEDERAL_BRACKETS_BY_YEAR[year].single;
    for (const [upTo, rate] of brackets) {
      if (taxableIncome <= upTo) {
        return rate;
      }
    }
    return 0.37;
  }

  static getHoldingPeriodType(bet) {
    const acq = String(bet?.acquisitionDate || '').slice(0, 10);
    const settled = String(bet?.settlementDate || bet?.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(acq) || !/^\d{4}-\d{2}-\d{2}$/.test(settled)) return 'short';
    const diffDays = (Date.parse(`${settled}T00:00:00Z`) - Date.parse(`${acq}T00:00:00Z`)) / 86400000;
    return diffDays > 365 ? 'long' : 'short';
  }

  static computeStackedLongTermTax(ordinaryTaxableIncome, longTermGain, status, taxYear = new Date().getFullYear()) {
    if (longTermGain <= 0) return 0;
    const year = this.getSupportedTaxYear(taxYear);
    const brackets = LTCG_BRACKETS_BY_YEAR[year][status] || LTCG_BRACKETS_BY_YEAR[year].single;
    const base = Math.max(0, Number(ordinaryTaxableIncome) || 0);
    const top = base + longTermGain;
    let tax = 0;
    let prev = 0;
    for (const [upTo, rate] of brackets) {
      if (top > prev) {
        const sliceStart = Math.max(prev, base);
        const sliceEnd = Math.min(top, upTo);
        if (sliceEnd > sliceStart) tax += (sliceEnd - sliceStart) * rate;
        prev = upTo;
      } else {
        break;
      }
    }
    return tax;
  }

  static computeNetInvestmentIncomeTax(magi, netInvestmentIncome, status) {
    if (netInvestmentIncome <= 0) return 0;
    const threshold = NIIT_THRESHOLDS[status] || NIIT_THRESHOLDS.single;
    const excessMagi = Math.max(0, (Number(magi) || 0) - threshold);
    return Math.min(netInvestmentIncome, excessMagi) * 0.038;
  }

  static netCapitalBuckets(shortTermNet, longTermNet, carryforwardIn = 0, section1256Net = 0, useSection1256 = false) {
    let st = Number(shortTermNet) || 0;
    let lt = Number(longTermNet) || 0;
    const sec1256 = Number(section1256Net) || 0;
    if (sec1256 !== 0) {
      if (useSection1256) {
        st += sec1256 * 0.40;
        lt += sec1256 * 0.60;
      } else {
        st += sec1256;
      }
    }
    // Cross-net short-term and long-term buckets per Schedule D rules
    if (st > 0 && lt < 0) {
      const offset = Math.min(st, Math.abs(lt));
      st -= offset;
      lt += offset;
    } else if (lt > 0 && st < 0) {
      const offset = Math.min(lt, Math.abs(st));
      lt -= offset;
      st += offset;
    }
    // Apply prior-year capital loss carryforward to positive ST gains first, then LT gains
    let carryRemaining = Math.max(0, Number(carryforwardIn) || 0);
    if (st > 0 && carryRemaining > 0) {
      const used = Math.min(st, carryRemaining);
      st -= used;
      carryRemaining -= used;
    }
    if (lt > 0 && carryRemaining > 0) {
      const used = Math.min(lt, carryRemaining);
      lt -= used;
      carryRemaining -= used;
    }
    const netTotal = st + lt - carryRemaining;
    return {
      shortTermNet: Math.max(0, st),
      longTermNet: Math.max(0, lt),
      netTotal
    };
  }

  static normalizeContractSummary(contractInput, profile = {}) {
    if (contractInput && typeof contractInput === 'object') {
      return this.netCapitalBuckets(
        contractInput.shortTermNet || 0,
        contractInput.longTermNet || 0,
        profile.capitalLossCarryforwardIn || 0,
        contractInput.section1256Net || 0,
        Boolean(profile.useSection1256ForRegulated)
      );
    }
    const raw = Number(contractInput) || 0;
    return this.netCapitalBuckets(raw, 0, profile.capitalLossCarryforwardIn || 0, 0, false);
  }

  static calculate(profile) {
    const {
      state: stateCode,
      filingStatus,
      otherIncome,
      gamblingWinnings,
      gamblingLosses,
      federalWithholding,
      otherItemizedDeductions,
      reserveBalance,
      reserveStrategy,
      predictionNetGain = 0,
      predictionSummary = null,
      capitalLossCarryforwardIn = 0,
      assumeLossCapRepeal = false,
      taxYear: requestedTaxYear = new Date().getFullYear()
    } = profile;

    const taxYear = this.getSupportedTaxYear(requestedTaxYear);
    const federalRules = FEDERAL_TAX_YEAR_RULES[taxYear];
    // Scenario switch: model the proposed restoration of a 100% wagering-loss deduction. Never the default.
    const lossRepealAssumed = Boolean(assumeLossCapRepeal) && federalRules.lossDeductionRate < 1;
    const lossDeductionRate = lossRepealAssumed ? 1 : federalRules.lossDeductionRate;
    const stateInfo = this.getStateInfo(stateCode, taxYear);
    const standardDeduction = federalRules.standardDeductions[filingStatus] || federalRules.standardDeductions.single;

    // --- BASE SCENARIO (Income without gambling) ---
    const baseGrossIncome = Math.max(0, Number(otherIncome) || 0);
    const baseItemized = Math.max(0, Number(otherItemizedDeductions) || 0);
    const baseDeduction = Math.max(standardDeduction, baseItemized);
    const baseFederalTaxable = Math.max(0, baseGrossIncome - baseDeduction);
    const baseFederalTax = this.computeBracketsTax(baseFederalTaxable, filingStatus, taxYear);
    const baseStateTax = baseGrossIncome * stateInfo.rate; // simplified effective state baseline

    // --- CAPITAL / PREDICTION CONTRACT BUCKET ---
    const contractSummary = this.normalizeContractSummary(predictionSummary ?? predictionNetGain, { ...profile, capitalLossCarryforwardIn });
    const rawPredictionTotal = predictionSummary
      ? (Number(predictionSummary.shortTermNet || 0) + Number(predictionSummary.longTermNet || 0) + Number(predictionSummary.section1256Net || 0))
      : (Number(predictionNetGain) || 0);
    const lossLimit = filingStatus === 'mfs' ? 1500 : 3000;
    const capitalLossOrdinaryOffset = contractSummary.netTotal < 0 ? Math.min(lossLimit, Math.abs(contractSummary.netTotal)) : 0;
    const capitalLossCarryforwardOut = contractSummary.netTotal < 0 ? Math.max(0, Math.abs(contractSummary.netTotal) - capitalLossOrdinaryOffset) : 0;
    const taxableShortTerm = contractSummary.netTotal > 0 ? contractSummary.shortTermNet : 0;
    const taxableLongTerm = contractSummary.netTotal > 0 ? contractSummary.longTermNet : 0;
    const taxablePredictionGain = taxableShortTerm + taxableLongTerm;

    // --- GAMBLING SCENARIO ---
    // Under IRC § 165(d), casual gambling winnings must be reported as gross income (Schedule 1, line 8b).
    // Losses are only deductible as an itemized deduction on Schedule A (line 16), capped at total winnings!
    const grossWinnings = Math.max(0, Number(gamblingWinnings) || 0);
    const grossLosses = Math.max(0, Number(gamblingLosses) || 0);
    const withholdingAmount = Math.max(0, Number(federalWithholding) || 0);
    const grossIncomeWithGambling = baseGrossIncome + grossWinnings + taxablePredictionGain - capitalLossOrdinaryOffset;
    const deductibleGamblingLosses = Math.min(grossWinnings, grossLosses * lossDeductionRate);
    const totalPotentialItemized = baseItemized + deductibleGamblingLosses;

    // Does taxpayer itemize or take standard deduction?
    const takesItemized = totalPotentialItemized > standardDeduction;
    const actualDeductionUsed = takesItemized ? totalPotentialItemized : standardDeduction;

    const lossSwallowedByStandardDeduction = !takesItemized && grossLosses > 0;
    const lostDeductionHurdle = takesItemized
      ? Math.max(0, standardDeduction - baseItemized)
      : deductibleGamblingLosses;

    const ordinaryTaxableWithActivity = Math.max(0, (baseGrossIncome + grossWinnings + taxableShortTerm - capitalLossOrdinaryOffset) - actualDeductionUsed);
    const ordinaryFederalTax = this.computeBracketsTax(ordinaryTaxableWithActivity, filingStatus, taxYear);
    const longTermCapitalTax = this.computeStackedLongTermTax(ordinaryTaxableWithActivity, taxableLongTerm, filingStatus, taxYear);
    const niitTax = this.computeNetInvestmentIncomeTax(grossIncomeWithGambling, taxablePredictionGain, filingStatus);
    const federalTaxableWithGambling = ordinaryTaxableWithActivity + taxableLongTerm;
    const totalFederalTax = ordinaryFederalTax + longTermCapitalTax + niitTax;
    const incrementalFederalTax = capitalLossOrdinaryOffset > 0 && grossWinnings === 0
      ? totalFederalTax - baseFederalTax
      : Math.max(0, totalFederalTax - baseFederalTax);

    // --- STATE TAX CALCULATION ---
    let stateTaxableGambling = 0;
    let incrementalStateTax = 0;

    if (stateInfo.rate === 0) {
      stateTaxableGambling = 0;
      incrementalStateTax = 0;
    } else if (stateInfo.allowsLosses === false) {
      // TRAP: States like OH, IL, CT, IN tax gross winnings without allowing losses!
      stateTaxableGambling = Math.max(0, gamblingWinnings);
      incrementalStateTax = stateTaxableGambling * stateInfo.rate;
    } else {
      // Simplified state estimate uses its own 100% loss convention; many states differ.
      stateTaxableGambling = Math.max(0, grossWinnings - Math.min(grossWinnings, grossLosses));
      incrementalStateTax = stateTaxableGambling * stateInfo.rate;
    }

    // --- TOTAL GAMBLING TAX LIABILITY ---
    incrementalStateTax += taxablePredictionGain * stateInfo.rate;
    const totalGamblingTax = incrementalFederalTax + incrementalStateTax;
    const netGamblingProfit = gamblingWinnings - gamblingLosses + rawPredictionTotal;

    // April 15 Balance: Total tax owed minus withholdings already remitted (Form W-2G box 4)
    const netTaxDueAtFiling = totalGamblingTax - withholdingAmount;

    // Marginal tax bracket on next dollar
    const marginalFedRate = this.getMarginalFederalRate(ordinaryTaxableWithActivity, filingStatus, taxYear);
    const marginalCombinedRate = marginalFedRate + (stateInfo.rate || 0);

    // Recommended Tax Reserve calculation:
    const targetTaxReserve = Math.max(0, netTaxDueAtFiling);
    const currentVault = Number(reserveBalance) || 0;
    const reserveDeficitOrSurplus = currentVault - targetTaxReserve;
    const reserveCoverageRatio = targetTaxReserve > 0 ? (currentVault / targetTaxReserve) * 100 : 100;

    // Safe to Spend:
    const safeToSpendBalance = Math.max(0, netGamblingProfit - totalGamblingTax);

    // Effective Tax Rate on Net Gains
    const effectiveTaxRate = netGamblingProfit > 0 ? (totalGamblingTax / netGamblingProfit) * 100 : 0;

    return {
      stateInfo,
      standardDeduction,
      baseGrossIncome,
      baseFederalTaxable,
      baseFederalTax,
      baseStateTax,
      grossIncomeWithGambling,
      grossWinnings,
      grossLosses,
      deductibleGamblingLosses,
      totalPotentialItemized,
      takesItemized,
      actualDeductionUsed,
      lossSwallowedByStandardDeduction,
      lostDeductionHurdle,
      federalTaxableWithGambling,
      totalFederalTax,
      incrementalFederalTax,
      incrementalStateTax,
      totalGamblingTax,
      netGamblingProfit,
      federalWithholding: withholdingAmount,
      netTaxDueAtFiling,
      targetTaxReserve,
      currentVault,
      reserveDeficitOrSurplus,
      reserveCoverageRatio,
      safeToSpendBalance,
      marginalFedRate,
      marginalCombinedRate,
      effectiveTaxRate,
      taxYear,
      taxEngineVersion: TAX_ENGINE_VERSION,
      federalRuleSourceIds: federalRules.sources,
      federalLossDeductionRate: lossDeductionRate,
      lossCapRepealAssumed: lossRepealAssumed,
      predictionBreakdown: {
        shortTermNet: taxableShortTerm,
        longTermNet: taxableLongTerm,
        longTermCapitalTax,
        niitTax,
        capitalLossOrdinaryOffset,
        capitalLossCarryforwardOut
      },
      auditTrail: [
        { step: 'tax-year', formula: 'select federal rate, deduction, and wagering-loss rules by settlement tax year', inputs: { taxYear, effectiveFrom: federalRules.effectiveFrom, effectiveThrough: federalRules.effectiveThrough }, result: taxYear, sourceIds: federalRules.sources },
        { step: 'gross-income', formula: 'other income + gross winning proceeds net of returned stake + taxable contract gain − capital loss ordinary offset', inputs: { otherIncome: baseGrossIncome, grossWinnings, taxablePredictionGain, capitalLossOrdinaryOffset }, result: grossIncomeWithGambling, sourceIds: ['IRC-61', 'IRS-TC419'] },
        { step: 'wagering-loss-cap', formula: `allowable losses = min(gross winning amount, gross losses × ${lossDeductionRate})`, inputs: { grossWinnings, grossLosses, lossDeductionRate, lossCapRepealAssumed: lossRepealAssumed }, result: deductibleGamblingLosses, sourceIds: ['IRC-165d', ...federalRules.sources, ...(lossRepealAssumed ? ['APP-SCENARIO-LOSS-CAP-REPEAL'] : [])], ...(lossRepealAssumed ? { limitation: 'Scenario only: assumes a proposed repeal of the 90% limit. Current law for this year is a 90% limit.' } : {}) },
        { step: 'deduction-selection', formula: 'deduction = max(standard deduction, other itemized deductions + allowable wagering losses)', inputs: { standardDeduction, baseItemized, deductibleGamblingLosses }, result: actualDeductionUsed, sourceIds: ['IRS-SCHEDULE-A'] },
        { step: 'federal-increment', formula: 'ordinary tax + LTCG stacked tax + NIIT − base federal tax', inputs: { baseFederalTaxable, ordinaryTaxableWithActivity, taxableLongTerm, longTermCapitalTax, niitTax, baseFederalTax, totalFederalTax }, result: incrementalFederalTax, sourceIds: federalRules.sources },
        { step: 'state-estimate', formula: stateInfo.rate === 0 ? '0 under the simplified no-income-tax state table' : 'state activity estimate = simplified state taxable activity × stored rate', inputs: { state: stateCode, rate: stateInfo.rate, rateStatus: stateInfo.rateStatus, rateEffectiveYear: stateInfo.rateEffectiveYear, stateTaxableGambling }, result: incrementalStateTax, sourceIds: ['STATE-RULES-SIMPLIFIED'], limitation: 'Illustrative flat-rate proxy only; not a state return calculation. State tax-year brackets, local taxes, sourcing, residency, credits, and deduction conformity are not modeled.' },
        { step: 'withholding-balance', formula: 'estimated activity tax − entered federal withholding', inputs: { estimatedActivityTax: totalGamblingTax, federalWithholding: withholdingAmount }, result: netTaxDueAtFiling, sourceIds: ['IRS-W2G'] }
      ]
    };
  }

  static calculatePredictionContracts(profile, contractInput) {
    const { state: stateCode, filingStatus, otherIncome, otherItemizedDeductions, reserveBalance, capitalLossCarryforwardIn = 0 } = profile;
    const taxYear = this.getSupportedTaxYear(profile.taxYear);
    const federalRules = FEDERAL_TAX_YEAR_RULES[taxYear];
    const stateInfo = this.getStateInfo(stateCode, taxYear);
    const standardDeduction = federalRules.standardDeductions[filingStatus] || federalRules.standardDeductions.single;
    const baseGrossIncome = Math.max(0, Number(otherIncome) || 0);
    const baseDeduction = Math.max(standardDeduction, Math.max(0, Number(otherItemizedDeductions) || 0));
    const baseFederalTaxable = Math.max(0, baseGrossIncome - baseDeduction);
    const baseFederalTax = this.computeBracketsTax(baseFederalTaxable, filingStatus, taxYear);

    const summary = this.normalizeContractSummary(contractInput, { ...profile, capitalLossCarryforwardIn });
    const rawTotal = contractInput && typeof contractInput === 'object'
      ? (Number(contractInput.shortTermNet || 0) + Number(contractInput.longTermNet || 0) + Number(contractInput.section1256Net || 0))
      : (Number(contractInput) || 0);
    const netGamblingProfit = rawTotal;

    const lossLimit = filingStatus === 'mfs' ? 1500 : 3000;
    const capitalLossOrdinaryOffset = summary.netTotal < 0 ? Math.min(lossLimit, Math.abs(summary.netTotal)) : 0;
    const capitalLossCarryforwardOut = summary.netTotal < 0 ? Math.max(0, Math.abs(summary.netTotal) - capitalLossOrdinaryOffset) : 0;
    const taxableShortTerm = summary.netTotal > 0 ? summary.shortTermNet : 0;
    const taxableLongTerm = summary.netTotal > 0 ? summary.longTermNet : 0;
    const taxableGain = taxableShortTerm + taxableLongTerm;

    const ordinaryTaxable = Math.max(0, baseFederalTaxable + taxableShortTerm - capitalLossOrdinaryOffset);
    const ordinaryTax = this.computeBracketsTax(ordinaryTaxable, filingStatus, taxYear);
    const longTermCapitalTax = this.computeStackedLongTermTax(ordinaryTaxable, taxableLongTerm, filingStatus, taxYear);
    const niitTax = this.computeNetInvestmentIncomeTax(baseGrossIncome + taxableGain, taxableGain, filingStatus);
    const federalTaxableWithGambling = ordinaryTaxable + taxableLongTerm;
    const totalFederalTax = ordinaryTax + longTermCapitalTax + niitTax;
    const incrementalFederalTax = totalFederalTax - baseFederalTax;
    const incrementalStateTax = taxableGain * stateInfo.rate;
    const totalGamblingTax = incrementalFederalTax + incrementalStateTax;
    const currentVault = Number(reserveBalance) || 0;
    const targetTaxReserve = Math.max(0, totalGamblingTax);
    const marginalFedRate = this.getMarginalFederalRate(ordinaryTaxable, filingStatus, taxYear);

    return {
      stateInfo, taxYear, taxEngineVersion: TAX_ENGINE_VERSION,
      federalRuleSourceIds: federalRules.sources,
      predictionBreakdown: {
        shortTermNet: taxableShortTerm,
        longTermNet: taxableLongTerm,
        longTermCapitalTax,
        niitTax,
        capitalLossOrdinaryOffset,
        capitalLossCarryforwardOut
      },
      auditTrail: [
        { step: 'tax-year', formula: 'select federal brackets, LTCG thresholds, and deduction by tax year', inputs: { taxYear }, result: taxYear, sourceIds: federalRules.sources },
        { step: 'contract-gain-proxy', formula: 'net prediction contracts (ST/LT/§1256 + prior carryforward) with $3k ($1.5k MFS) capital loss limit', inputs: { rawTotal, capitalLossCarryforwardIn, useSection1256: Boolean(profile.useSection1256ForRegulated), shortTermNet: taxableShortTerm, longTermNet: taxableLongTerm, capitalLossOrdinaryOffset, capitalLossCarryforwardOut }, result: taxableGain - capitalLossOrdinaryOffset, sourceIds: ['IRS-FORM-8949', 'IRC-1211', 'IRC-1256', ...federalRules.sources], limitation: 'Contract tax character and § 1256 eligibility depend on contract facts; confirm with a tax professional.' },
        { step: 'federal-increment', formula: 'ordinary tax + stacked LTCG tax + 3.8% NIIT − base federal tax', inputs: { baseFederalTaxable, ordinaryTaxable, taxableLongTerm, longTermCapitalTax, niitTax, baseFederalTax, totalFederalTax }, result: incrementalFederalTax, sourceIds: federalRules.sources },
        { step: 'state-estimate', formula: stateInfo.rate === 0 ? '0 under the simplified no-income-tax state table' : 'proxy = positive contract gain × stored state rate', inputs: { state: stateCode, rate: stateInfo.rate, rateStatus: stateInfo.rateStatus, rateEffectiveYear: stateInfo.rateEffectiveYear, taxableGain }, result: incrementalStateTax, sourceIds: ['STATE-RULES-SIMPLIFIED'], limitation: 'Illustrative flat-rate proxy only; not a state return calculation.' }
      ],
      standardDeduction, baseGrossIncome, baseFederalTaxable, baseFederalTax,
      grossIncomeWithGambling: baseGrossIncome + taxableGain - capitalLossOrdinaryOffset, deductibleGamblingLosses: 0,
      totalPotentialItemized: Math.max(0, Number(otherItemizedDeductions) || 0), takesItemized: false,
      actualDeductionUsed: baseDeduction, lossSwallowedByStandardDeduction: false,
      lostDeductionHurdle: 0, federalTaxableWithGambling, totalFederalTax,
      incrementalFederalTax, incrementalStateTax, totalGamblingTax, netGamblingProfit,
      federalWithholding: 0, netTaxDueAtFiling: totalGamblingTax, targetTaxReserve, currentVault,
      reserveDeficitOrSurplus: currentVault - targetTaxReserve,
      reserveCoverageRatio: targetTaxReserve > 0 ? (currentVault / targetTaxReserve) * 100 : 100,
      safeToSpendBalance: Math.max(0, netGamblingProfit - totalGamblingTax), marginalFedRate,
      marginalCombinedRate: marginalFedRate + stateInfo.rate,
      effectiveTaxRate: netGamblingProfit > 0 ? totalGamblingTax / netGamblingProfit * 100 : 0
    };
  }

  static calculateSessionComparison(bets, taxYear, profile) {
    const year = this.getSupportedTaxYear(taxYear);
    const sessions = new Map();
    let ticketWins = 0;
    let ticketLosses = 0;
    let withholding = 0;

    for (const bet of bets || []) {
      if (!['won', 'lost'].includes(bet.outcome) || !isSettledForTax(bet)) continue;
      const rawDate = String(bet.settlementDate || bet.date || '');
      const yearMatch = rawDate.match(/\b(19|20)\d{2}\b/);
      if (!yearMatch || Number(yearMatch[0]) !== year) continue;
      const treatment = ['wagering', 'capital'].includes(bet.taxTreatment) ? bet.taxTreatment : 'review';
      const classification = treatment === 'review' ? (PREDICTION_PLATFORMS.includes(bet.platform) ? 'capital' : 'wagering') : treatment;
      if (classification !== 'wagering') continue;

      const net = getRealizedNet(bet);
      const lossAmt = Math.max(0, Number(bet.costBasis ?? bet.stake) || 0) + Math.max(0, Number(bet.fees) || 0);
      if (bet.outcome === 'won') ticketWins += Math.max(0, net);
      else ticketLosses += lossAmt;
      withholding += Math.max(0, Number(bet.withholding) || 0);

      const day = rawDate.slice(0, 10) || 'unknown';
      const key = `${bet.platform || 'unknown'}|${day}`;
      const signed = bet.outcome === 'won' ? Math.max(0, net) : -lossAmt;
      sessions.set(key, (sessions.get(key) || 0) + signed);
    }

    let sessionWins = 0;
    let sessionLosses = 0;
    for (const netSession of sessions.values()) {
      if (netSession >= 0) sessionWins += netSession;
      else sessionLosses += Math.abs(netSession);
    }

    const base = { ...profile, taxYear: year, federalWithholding: withholding, predictionNetGain: 0 };
    const ticketCalc = this.calculate({ ...base, gamblingWinnings: ticketWins, gamblingLosses: ticketLosses });
    const sessionCalc = this.calculate({ ...base, gamblingWinnings: sessionWins, gamblingLosses: sessionLosses });

    return {
      sessionCount: sessions.size,
      ticketWins,
      ticketLosses,
      sessionWins,
      sessionLosses,
      ticketTax: ticketCalc.totalGamblingTax,
      sessionTax: sessionCalc.totalGamblingTax,
      estimatedDifference: ticketCalc.totalGamblingTax - sessionCalc.totalGamblingTax
    };
  }

  static calculateQuarterlySchedule(calc, taxYear) {
    const year = Number(taxYear) || new Date().getFullYear();
    const totalDue = Math.max(0, Number(calc?.targetTaxReserve) || 0);
    const perQuarter = totalDue / 4;
    const funded = Math.max(0, Number(calc?.currentVault) || 0);
    const periods = [
      { quarter: 'Q1', label: 'Jan 1 – Mar 31', dueDate: `${year}-04-15` },
      { quarter: 'Q2', label: 'Apr 1 – May 31', dueDate: `${year}-06-15` },
      { quarter: 'Q3', label: 'Jun 1 – Aug 31', dueDate: `${year}-09-15` },
      { quarter: 'Q4', label: 'Sep 1 – Dec 31', dueDate: `${year + 1}-01-15` }
    ];
    let remainingVault = funded;
    return periods.map(p => {
      const covered = perQuarter > 0 ? Math.min(perQuarter, remainingVault) : 0;
      remainingVault = Math.max(0, remainingVault - covered);
      const shortfall = Math.max(0, perQuarter - covered);
      return { ...p, installment: perQuarter, covered, shortfall };
    });
  }

  /**
   * Prompt-level check of whether a winning sports/other wagering record looks like it would have triggered a Form W-2G
   * and 24% regular withholding. It is a reminder to compare with the platform's statement; it does not determine
   * whether a payer was required to file or withhold, and it ignores backup withholding.
   */
  static getW2gExpectation(bet) {
    if (!bet || bet.outcome !== 'won' || getBetBucketForRecord(bet) !== 'wagering') return null;
    const match = String(bet.settlementDate || bet.date || '').match(/\b(19|20)\d{2}\b/);
    const threshold = match ? W2G_RULES.reportingThreshold[Number(match[0])] : undefined;
    if (!threshold) return null;
    const stake = Number(bet.costBasis ?? bet.stake) || 0;
    const payout = Number(bet.proceeds ?? bet.payout) || 0;
    const net = payout - stake;
    const reportable = stake > 0 && net >= threshold && payout >= W2G_RULES.wagerMultiple * stake;
    const withholdingRequired = reportable && net > W2G_RULES.withholdingOver;
    return {
      threshold, net, reportable, withholdingRequired,
      expectedWithholding: withholdingRequired ? Math.round(net * W2G_RULES.withholdingRate * 100) / 100 : 0
    };
  }

  /** Federal cost of the 90% wagering-loss limit versus a hypothetical 100% deduction (0 when current law is already 100%). */
  static calculateLossCapImpact(profile) {
    const year = this.getSupportedTaxYear(profile.taxYear);
    const lawRate = FEDERAL_TAX_YEAR_RULES[year].lossDeductionRate;
    if (lawRate >= 1) return { applies: false, taxYear: year, lawRate, lostDeduction: 0, extraFederalTax: 0 };
    const capped = this.calculate({ ...profile, taxYear: year, assumeLossCapRepeal: false });
    const full = this.calculate({ ...profile, taxYear: year, assumeLossCapRepeal: true });
    return {
      applies: true,
      taxYear: year,
      lawRate,
      lostDeduction: Math.max(0, full.deductibleGamblingLosses - capped.deductibleGamblingLosses),
      extraFederalTax: Math.max(0, capped.incrementalFederalTax - full.incrementalFederalTax),
      itemizesUnderLaw: capped.takesItemized
    };
  }

  /**
   * Chains capital-loss carryforward across ledger years (IRC § 1212(b) carryover). The profile's
   * capitalLossCarryforwardIn is the balance entering the EARLIEST supported ledger year; each later year
   * receives the prior year's carryforward-out. Years between ledger years carry forward too, because a
   * carryover keeps being used (up to $3,000/yr) even in a year with no contract activity.
   * With profile.autoCarryforward === false every year simply receives the manual figure (legacy behavior).
   */
  static calculateCarryforwardChain(profile, bets, throughYear = null) {
    const auto = profile.autoCarryforward !== false;
    const result = { auto, years: [], byYear: {} };
    const ledgerYears = new Set();
    for (const bet of bets || []) {
      if (!['won', 'lost'].includes(bet.outcome) || !isSettledForTax(bet)) continue;
      const match = String(bet.settlementDate || bet.date || '').match(/\b(19|20)\d{2}\b/);
      if (match && this.isSupportedTaxYear(match[0])) ledgerYears.add(Number(match[0]));
    }
    const sorted = [...ledgerYears].sort((a, b) => a - b);
    if (!sorted.length) return result;
    const through = Math.min(this.getLatestSupportedTaxYear(), Math.max(sorted[sorted.length - 1], Number(throughYear) || 0));
    const manual = Math.max(0, Number(profile.capitalLossCarryforwardIn) || 0);
    let carry = manual;
    for (let year = sorted[0]; year <= through; year++) {
      const carryIn = auto ? carry : manual;
      const ledger = this.calculateAnnualLedger({ ...profile, capitalLossCarryforwardIn: carryIn }, bets, year);
      const carryOut = ledger.prediction.predictionBreakdown.capitalLossCarryforwardOut;
      result.byYear[year] = { year, carryIn, carryOut, ledger };
      result.years.push(year);
      carry = carryOut;
    }
    return result;
  }

  /** One row per tax year with ledger activity, newest data last. Used by the dashboard year-by-year view. */
  static calculateMultiYearSummary(profile, bets, throughYear = null) {
    const chain = this.calculateCarryforwardChain(profile, bets, throughYear);
    return chain.years.map(year => {
      const { carryIn, carryOut, ledger } = chain.byYear[year];
      const t = ledger.totals;
      return {
        taxYear: year,
        recordCount: ledger.auditRecords.length,
        wageringWins: Math.round(t.gamblingWinnings * 100) / 100,
        wageringLosses: Math.round(t.gamblingLosses * 100) / 100,
        wageringNet: Math.round((t.gamblingWinnings - t.gamblingLosses) * 100) / 100,
        predictionNet: Math.round(t.predictionNetGain * 100) / 100,
        withholding: Math.round(t.federalWithholding * 100) / 100,
        estimatedTax: ledger.combined.totalGamblingTax,
        balanceDue: ledger.combined.netTaxDueAtFiling,
        carryIn,
        carryOut,
        lossCapExtraTax: ledger.lossCapImpact.extraFederalTax,
        reviewCount: ledger.warnings.filter(w => /confirm tax treatment/.test(w)).length
      };
    });
  }

  static calculateAnnualLedger(profile, bets, taxYear) {
    const year = this.getSupportedTaxYear(taxYear);
    const auditRecords = [];
    const warnings = [];
    let gamblingWinnings = 0;
    let gamblingLosses = 0;
    let federalWithholding = 0;
    let shortTermNet = 0;
    let longTermNet = 0;
    let section1256Net = 0;
    for (const bet of bets || []) {
      if (!['won', 'lost'].includes(bet.outcome)) continue;
      const rawDate = bet.settlementDate || bet.date || '';
      if (!isSettledForTax(bet)) {
        warnings.push(`Record ${bet.id || '(no ID)'} has a future settlement date and was excluded until verified.`);
        continue;
      }
      const match = String(rawDate).match(/\b(19|20)\d{2}\b/);
      if (!match) {
        warnings.push(`Record ${bet.id || '(no ID)'} has no usable settlement year and was excluded.`);
        continue;
      }
      if (Number(match[0]) !== year) continue;
      const platformBucket = PREDICTION_PLATFORMS.includes(bet.platform) ? 'capital' : 'wagering';
      const treatment = ['wagering', 'capital'].includes(bet.taxTreatment) ? bet.taxTreatment : 'review';
      const classification = treatment === 'review' ? platformBucket : treatment;
      const net = getRealizedNet(bet);
      const holdingPeriod = classification === 'capital' ? this.getHoldingPeriodType(bet) : 'n/a';
      if (treatment === 'review') warnings.push(`Record ${bet.id || '(no ID)'} is estimated as ${platformBucket} from its platform; confirm tax treatment.`);
      const inputTrace = { id: bet.id || '', settlementDate: rawDate, platform: bet.platform || '', activityType: bet.type || '', selectedTreatment: treatment, appliedBucket: classification, holdingPeriod, outcome: bet.outcome, proceeds: Number(bet.proceeds ?? bet.payout) || 0, basis: Number(bet.costBasis ?? bet.stake) || 0, fees: Number(bet.fees) || 0, netProceedsFormula: 'proceeds − basis − fees', realizedNet: net, sourceReference: bet.sourceReference || '' };
      if (classification === 'wagering') {
        if (bet.outcome === 'won') gamblingWinnings += Math.max(0, net);
        else gamblingLosses += Math.max(0, Number(bet.costBasis ?? bet.stake) || 0) + Math.max(0, Number(bet.fees) || 0);
        federalWithholding += Math.max(0, Number(bet.withholding) || 0);
      } else if (SECTION_1256_PLATFORMS.includes(bet.platform)) {
        section1256Net += net;
      } else if (holdingPeriod === 'long') {
        longTermNet += net;
      } else {
        shortTermNet += net;
      }
      auditRecords.push(inputTrace);
    }
    const predictionNetGain = shortTermNet + longTermNet + section1256Net;
    const predictionSummary = { shortTermNet, longTermNet, section1256Net, totalNet: predictionNetGain };
    const base = { ...profile, taxYear: year };
    const wagering = this.calculate({ ...base, gamblingWinnings, gamblingLosses, federalWithholding, predictionNetGain: 0, predictionSummary: null, capitalLossCarryforwardIn: 0 });
    const prediction = this.calculatePredictionContracts(base, predictionSummary);
    const combined = this.calculate({ ...base, gamblingWinnings, gamblingLosses, federalWithholding, predictionNetGain, predictionSummary });
    if (profile.assumeLossCapRepeal && FEDERAL_TAX_YEAR_RULES[year].lossDeductionRate < 1) {
      warnings.push(`Scenario assumption: this ${year} estimate models a restored 100% wagering-loss deduction. That is a proposal, not current law.`);
    }
    const lossCapImpact = this.calculateLossCapImpact({ ...base, gamblingWinnings, gamblingLosses, federalWithholding, predictionNetGain, predictionSummary });
    const treatmentCounts = auditRecords.reduce((counts, record) => { counts[record.selectedTreatment] = (counts[record.selectedTreatment] || 0) + 1; return counts; }, {});
    const recordTrace = { step: 'ledger-aggregation', formula: 'group settled records by settlement tax year and selected tax treatment; wagering wins/losses aggregate separately from prediction-contract ST/LT/§1256 P&L', inputs: { taxYear: year, includedRecordCount: auditRecords.length, treatmentCounts }, result: { gamblingWinnings, gamblingLosses, federalWithholding, predictionNetGain, shortTermNet, longTermNet, section1256Net }, sourceIds: ['APP-LEDGER-REALIZATION-RULES'], warnings };
    [wagering, prediction, combined].forEach(calc => { calc.auditTrail.unshift(recordTrace); calc.auditRecords = auditRecords; calc.warnings = [...warnings]; });
    return { taxYear: year, totals: { gamblingWinnings, gamblingLosses, federalWithholding, predictionNetGain, shortTermNet, longTermNet, section1256Net }, wagering, prediction, combined, auditRecords, warnings, lossCapImpact, capitalLossCarryforwardOut: prediction.predictionBreakdown.capitalLossCarryforwardOut };
  }
}

// ==========================================
// 5. MOCK INTEGRATION SYNC ENGINE
// ==========================================

// ==========================================
// 5b. QR CODE ENCODER (for the "Get the app" install link; works offline, no library)
// ==========================================
// Byte mode, error-correction level M, versions 1-10 (up to 213 bytes). Follows ISO/IEC 18004:
// Reed-Solomon over GF(256)/0x11D, interleaved blocks, function patterns, all 8 masks scored with the
// standard four penalty rules, BCH-protected format and version information.
class QrEncoder {
  // [ecc codewords per block, group-1 blocks, group-1 data codewords, group-2 blocks, group-2 data codewords]
  static BLOCKS_M = {
    1: [10, 1, 16, 0, 0], 2: [16, 1, 28, 0, 0], 3: [26, 1, 44, 0, 0], 4: [18, 2, 32, 0, 0], 5: [24, 2, 43, 0, 0],
    6: [16, 4, 27, 0, 0], 7: [18, 4, 31, 0, 0], 8: [22, 2, 38, 2, 39], 9: [22, 3, 36, 2, 37], 10: [26, 4, 43, 1, 44]
  };
  static ALIGNMENT = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
  static MAX_VERSION = 10;

  static dataCodewords(version) {
    const [, n1, d1, n2, d2] = QrEncoder.BLOCKS_M[version];
    return n1 * d1 + n2 * d2;
  }

  static capacityBytes(version) {
    const countBits = version >= 10 ? 16 : 8;
    return Math.floor((QrEncoder.dataCodewords(version) * 8 - 4 - countBits) / 8);
  }

  static gfMultiply(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }

  static rsDivisor(degree) {
    const result = new Array(degree).fill(0);
    result[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) {
        result[j] = QrEncoder.gfMultiply(result[j], root);
        if (j + 1 < degree) result[j] ^= result[j + 1];
      }
      root = QrEncoder.gfMultiply(root, 0x02);
    }
    return result;
  }

  static rsRemainder(data, divisor) {
    const result = divisor.map(() => 0);
    for (const b of data) {
      const factor = b ^ result.shift();
      result.push(0);
      divisor.forEach((coef, i) => { result[i] ^= QrEncoder.gfMultiply(coef, factor); });
    }
    return result;
  }

  static encode(text) {
    const bytes = Array.from(new TextEncoder().encode(String(text)));
    let version = 1;
    while (version <= QrEncoder.MAX_VERSION && bytes.length > QrEncoder.capacityBytes(version)) version++;
    if (version > QrEncoder.MAX_VERSION) throw new RangeError(`QR text is too long (${bytes.length} bytes; maximum ${QrEncoder.capacityBytes(QrEncoder.MAX_VERSION)}).`);

    // --- data bits
    const bits = [];
    const push = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
    push(0b0100, 4);
    push(bytes.length, version >= 10 ? 16 : 8);
    bytes.forEach(b => push(b, 8));
    const capacityBits = QrEncoder.dataCodewords(version) * 8;
    push(0, Math.min(4, capacityBits - bits.length));
    push(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xEC; bits.length < capacityBits; pad ^= 0xEC ^ 0x11) push(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));

    // --- split into blocks, add Reed-Solomon codewords, interleave
    const [eccLen, n1, d1, n2, d2] = QrEncoder.BLOCKS_M[version];
    const divisor = QrEncoder.rsDivisor(eccLen);
    const blocks = [];
    let offset = 0;
    for (let i = 0; i < n1 + n2; i++) {
      const length = i < n1 ? d1 : d2;
      const block = data.slice(offset, offset + length);
      offset += length;
      blocks.push({ data: block, ecc: QrEncoder.rsRemainder(block, divisor) });
    }
    const codewords = [];
    const maxData = Math.max(d1, d2);
    for (let i = 0; i < maxData; i++) blocks.forEach(b => { if (i < b.data.length) codewords.push(b.data[i]); });
    for (let i = 0; i < eccLen; i++) blocks.forEach(b => codewords.push(b.ecc[i]));

    // --- matrix with function patterns
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));
    const setFn = (x, y, dark) => { modules[y][x] = dark; isFunction[y][x] = true; };
    const bit = (value, i) => ((value >>> i) & 1) !== 0;

    for (let i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          const x = cx + dx, y = cy + dy;
          if (x >= 0 && x < size && y >= 0 && y < size) setFn(x, y, dist !== 2 && dist !== 4);
        }
      }
    }
    const centers = QrEncoder.ALIGNMENT[version];
    centers.forEach((cy, i) => centers.forEach((cx, j) => {
      const overlapsFinder = (i === 0 && j === 0) || (i === 0 && j === centers.length - 1) || (i === centers.length - 1 && j === 0);
      if (overlapsFinder) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFn(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));

    const drawFormat = mask => {
      const formatData = (0 << 3) | mask; // ECC level M = 00
      let rem = formatData;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const formatBits = ((formatData << 10) | rem) ^ 0x5412;
      for (let i = 0; i <= 5; i++) setFn(8, i, bit(formatBits, i));
      setFn(8, 7, bit(formatBits, 6)); setFn(8, 8, bit(formatBits, 7)); setFn(7, 8, bit(formatBits, 8));
      for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(formatBits, i));
      for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(formatBits, i));
      for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(formatBits, i));
      setFn(8, size - 8, true);
    };
    drawFormat(0);
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      const versionBits = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const a = size - 11 + (i % 3), b = Math.floor(i / 3);
        setFn(a, b, bit(versionBits, i)); setFn(b, a, bit(versionBits, i));
      }
    }

    // --- place codewords in the zig-zag order
    let k = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!isFunction[y][x] && k < codewords.length * 8) { modules[y][x] = bit(codewords[k >>> 3], 7 - (k & 7)); k++; }
        }
      }
    }

    // --- choose the mask with the lowest penalty
    const maskFns = [
      (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
    ];
    const applyMask = m => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!isFunction[y][x] && maskFns[m](x, y)) modules[y][x] = !modules[y][x]; };
    let best = { mask: 0, penalty: Infinity };
    for (let m = 0; m < 8; m++) {
      applyMask(m); drawFormat(m);
      const penalty = QrEncoder.penalty(modules);
      if (penalty < best.penalty) best = { mask: m, penalty };
      applyMask(m); // undo (XOR)
    }
    applyMask(best.mask); drawFormat(best.mask);
    return { version, size, mask: best.mask, modules };
  }

  static penalty(modules) {
    const size = modules.length;
    let total = 0;
    const scanLine = get => {
      let runColor = get(0), runLength = 1, score = 0;
      const history = [];
      const finish = () => { history.push([runColor, runLength]); if (runLength >= 5) score += 3 + (runLength - 5); };
      for (let i = 1; i < size; i++) {
        if (get(i) === runColor) runLength++; else { finish(); runColor = get(i); runLength = 1; }
      }
      finish();
      // Rule 3: 1:1:3:1:1 finder-like pattern with 4 light modules on either side
      const bitsLine = []; for (let i = 0; i < size; i++) bitsLine.push(get(i) ? 1 : 0);
      const p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
      for (let i = 0; i + 11 <= size; i++) {
        const win = bitsLine.slice(i, i + 11);
        if (win.every((v, j) => v === p1[j])) score += 40;
        if (win.every((v, j) => v === p2[j])) score += 40;
      }
      return score;
    };
    for (let y = 0; y < size; y++) total += scanLine(i => modules[y][i]);
    for (let x = 0; x < size; x++) total += scanLine(i => modules[i][x]);
    for (let y = 0; y < size - 1; y++) {
      for (let x = 0; x < size - 1; x++) {
        const c = modules[y][x];
        if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) total += 3;
      }
    }
    let dark = 0;
    for (const row of modules) for (const cell of row) if (cell) dark++;
    const percent = (dark * 100) / (size * size);
    total += Math.floor(Math.abs(percent - 50) / 5) * 10;
    return total;
  }

  /** Dark-on-white SVG with a 4-module quiet zone, as required for reliable scanning. */
  static toSvg(text, { border = 4, label = 'QR code' } = {}) {
    const { size, modules } = QrEncoder.encode(text);
    const parts = [];
    for (let y = 0; y < size; y++) {
      let x = 0;
      while (x < size) {
        if (!modules[y][x]) { x++; continue; }
        let run = 1;
        while (x + run < size && modules[y][x + run]) run++;
        parts.push(`M${x + border},${y + border}h${run}v1h-${run}z`);
        x += run;
      }
    }
    const dim = size + border * 2;
    const safeLabel = String(label).replace(/[<>&"]/g, '');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="${safeLabel}"><rect width="${dim}" height="${dim}" fill="#ffffff"/><path d="${parts.join('')}" fill="#000000"/></svg>`;
  }
}

const MOCK_PLATFORM_EVENTS = {
  kalshi: [
    { market: 'Fed cuts rates 50 bps at upcoming FOMC', category: 'Economics', type: 'Event Contract', stake: 300, odds: '+210', outcome: 'won', payout: 930 },
    { market: 'US Core PCE inflation prints below 2.6%', category: 'Economics', type: 'Event Contract', stake: 400, odds: '-130', outcome: 'lost', payout: 0 },
    { market: 'SpaceX Starship orbital insertion success', category: 'Science/Tech', type: 'Event Contract', stake: 250, odds: '+160', outcome: 'won', payout: 650 },
    { market: 'Will Bitcoin trade above $105,000 this month?', category: 'Crypto / Macro', type: 'Event Contract', stake: 500, odds: '+120', outcome: 'won', payout: 1100 }
  ],
  polymarket: [
    { market: 'Will the US Federal Reserve cut rates in December?', category: 'Macro & Economics', type: 'Binary Option (USDC)', stake: 500, odds: '72¢ (Yes)', outcome: 'won', payout: 694.44 },
    { market: 'Will Ethereum flip Bitcoin market cap in 2024?', category: 'Crypto Markets', type: 'Binary Option (USDC)', stake: 250, odds: '12¢ (Yes)', outcome: 'lost', payout: 0 },
    { market: 'Will US CPI YoY print below 2.5% this quarter?', category: 'Macro & Inflation', type: 'Binary Option (USDC)', stake: 400, odds: '45¢ (Yes)', outcome: 'won', payout: 888.89 },
    { market: 'US Presidential Popular Vote Winner Margin > 3%', category: 'Politics', type: 'Binary Option (USDC)', stake: 600, odds: '55¢ (Yes)', outcome: 'won', payout: 1090.91 },
    { market: 'Will SpaceX achieve full Starship reusability catch?', category: 'Aerospace & Tech', type: 'Binary Option (USDC)', stake: 350, odds: '30¢ (Yes)', outcome: 'lost', payout: 0 }
  ],
  forecastex: [
    { market: 'US CPI YoY exceeds 2.8% at next BLS release', category: 'Macroeconomics', type: 'Event Contract', stake: 350, odds: '48¢ (Yes)', outcome: 'won', payout: 729.17 },
    { market: 'Fed Funds Upper Target Rate <= 3.75% at Q4 FOMC', category: 'Interest Rates', type: 'Event Contract', stake: 450, odds: '60¢ (Yes)', outcome: 'lost', payout: 0 },
    { market: 'Global Annual Temperature Anomaly > 1.4°C', category: 'Climate', type: 'Event Contract', stake: 200, odds: '65¢ (Yes)', outcome: 'won', payout: 307.69 }
  ],
  robinhood: [
    { market: 'Fed holds rates steady at upcoming meeting (Yes)', category: 'Macro & Fed', type: 'Event Contract', stake: 300, odds: '54¢ (Yes)', outcome: 'won', payout: 555.56 },
    { market: 'US Real GDP quarterly growth > 2.5%', category: 'Economics', type: 'Event Contract', stake: 250, odds: '40¢ (Yes)', outcome: 'lost', payout: 0 },
    { market: 'U.S. House Control: Majority Hold Contract', category: 'Politics', type: 'Event Contract', stake: 400, odds: '52¢ (Yes)', outcome: 'won', payout: 769.23 }
  ],
  predictit: [
    { market: 'Senate Control in Midterm Election (Yes)', category: 'US Politics', type: 'Political Share', stake: 250, odds: '58¢ (Yes)', outcome: 'won', payout: 431.03 },
    { market: 'Gubernatorial Race: Incumbent Party Wins', category: 'State Politics', type: 'Political Share', stake: 180, odds: '45¢ (Yes)', outcome: 'lost', payout: 0 },
    { market: 'Will Congress pass a continuing resolution before deadline?', category: 'Policy', type: 'Political Share', stake: 300, odds: '75¢ (Yes)', outcome: 'won', payout: 400.00 }
  ],
  draftkings: [
    { market: 'Kansas City Chiefs ML (-135)', category: 'NFL Football', type: 'Moneyline', stake: 400, odds: '-135', outcome: 'won', payout: 696.30 },
    { market: 'Luka Doncic Over 31.5 Points', category: 'NBA Basketball', type: 'Player Prop', stake: 250, odds: '-115', outcome: 'lost', payout: 0 },
    { market: 'Patrick Mahomes Over 2.5 Passing TDs', category: 'NFL Football', type: 'Player Prop', stake: 200, odds: '+145', outcome: 'won', payout: 490 },
    { market: 'New York Yankees -1.5 Run Line', category: 'MLB Baseball', type: 'Run Line', stake: 300, odds: '+130', outcome: 'lost', payout: 0 }
  ],
  fanduel: [
    { market: '3-Leg College Football Underdog Parlay', category: 'NCAA Football', type: 'Parlay', stake: 75, odds: '+650', outcome: 'won', payout: 562.50 },
    { market: 'Super Bowl Champion 2025: Ravens (+750)', category: 'NFL Futures', type: 'Future', stake: 100, odds: '+750', outcome: 'lost', payout: 0 },
    { market: 'Connor McDavid Any Time Goal Scorer', category: 'NHL Hockey', type: 'Player Prop', stake: 150, odds: '+115', outcome: 'won', payout: 322.50 }
  ],
  betmgm: [
    { market: 'PGA Tour: Scottie Scheffler to Win', category: 'Golf', type: 'Tournament Winner', stake: 200, odds: '+450', outcome: 'won', payout: 1100 },
    { market: 'Liverpool FC vs Manchester City (Draw)', category: 'Soccer', type: '3-Way Moneyline', stake: 150, odds: '+260', outcome: 'lost', payout: 0 }
  ]
};

// ==========================================
// 6. UI CONTROLLER & DASHBOARD RENDERER
// ==========================================

class BetTaxApp {
  constructor() {
    this.store = new BetTaxStore();
    this.currentTab = 'dashboard';
    this.filterPlatform = 'all';
    this.filterOutcome = 'all';
    this.searchQuery = '';
    this.dashboardBucket = 'combined';
    this.ledgerBucket = 'all';
    this.taxYear = 'all';
    this.reviewOnly = false;
    this.setupChecklistExpanded = true;
    this.setupChecklistPreviouslyComplete = false;
    this.pendingImportPreview = null;
    this.autoLockTimerId = null;
    this.lastActivityAt = Date.now();

    // Bind methods
    this.init = this.init.bind(this);
    this.render = this.render.bind(this);
  }

  init() {
    this.populateStateSelect();
    this.bindEvents();
    this.bindBulkEvents();
    this.bindModalAccessibility();
    this.bindErrorReporting();
    this.watchForUpdates();
    this.renderFooter();
    this.bindInstallEvents();
    this.startAutoLockMonitor();
    this.store.subscribe(() => this.render());
    this.render();
  }

  populateStateSelect() {
    const select = document.getElementById('profileState');
    if (!select) return;

    select.innerHTML = '';
    const sortedStates = Object.keys(TAX_CONSTANTS.states).sort((a, b) =>
      TAX_CONSTANTS.states[a].name.localeCompare(TAX_CONSTANTS.states[b].name)
    );

    sortedStates.forEach(code => {
      const s = TAX_CONSTANTS.states[code];
      const opt = document.createElement('option');
      opt.value = code;

      let badge = '';
      if (s.rate === 0) badge = ' (0% rate in estimate)';
      else if (!s.allowsLosses) badge = ' (loss offset omitted in estimate)';
      else badge = ` (${(s.rate * 100).toFixed(1)}% proxy)`;

      opt.textContent = `${s.name} [${code}]${badge}`;
      select.appendChild(opt);
    });
  }

  bindEvents() {
    // Delegate navigation so tabs and upload shortcuts share one route and
    // continue working if a view re-renders or a control is added later.
    document.addEventListener('click', event => {
      const control = event.target.closest('[data-tab], [data-go-tab]');
      if (!control) return;
      const tabName = control.dataset.tab || control.dataset.goTab;
      if (!tabName || !document.getElementById(`tab-${tabName}`)) return;
      event.preventDefault();
      this.switchTab(tabName);
    });

    // Keep the beginner guide compact and remember when it is dismissed.
    const quickStart = document.getElementById('quickStartCard');
    const toggleQuickStart = document.getElementById('toggleQuickStartBtn');
    if (quickStart && toggleQuickStart) {
      try {
        if (localStorage.getItem('betTaxHideQuickStart') === 'true') quickStart.classList.add('quick-start-collapsed');
      } catch (_) { /* Storage may be unavailable in private or local-file browsing. */ }
      const syncQuickStartButton = () => {
        const expanded = !quickStart.classList.contains('quick-start-collapsed');
        toggleQuickStart.textContent = expanded ? 'Hide tips' : 'Show tips';
        toggleQuickStart.setAttribute('aria-expanded', String(expanded));
      };
      syncQuickStartButton();
      toggleQuickStart.addEventListener('click', () => {
        quickStart.classList.toggle('quick-start-collapsed');
        const hidden = quickStart.classList.contains('quick-start-collapsed');
        try { localStorage.setItem('betTaxHideQuickStart', String(hidden)); } catch (_) { /* Optional preference only. */ }
        syncQuickStartButton();
      });
    }

    document.getElementById('setupChecklistCompactBtn')?.addEventListener('click', () => {
      this.setupChecklistExpanded = true;
      this.renderSetupChecklist();
    });
    document.getElementById('collapseSetupChecklistBtn')?.addEventListener('click', () => {
      this.setupChecklistExpanded = false;
      this.renderSetupChecklist();
    });
    const profileReviewedBtn = document.getElementById('profileReviewedBtn');
    if (profileReviewedBtn) profileReviewedBtn.addEventListener('click', () => {
      this.store.state.profileReviewed = true;
      this.store.saveState();
      this.showNotification('Tax profile marked as reviewed.');
    });
    const readinessYear = document.getElementById('readinessTaxYear');
    if (readinessYear) readinessYear.addEventListener('change', e => {
      this.taxYear = e.target.value;
      this.render();
    });
    const readinessReviewBtn = document.getElementById('readinessReviewBtn');
    if (readinessReviewBtn) readinessReviewBtn.addEventListener('click', () => this.openReviewQueue());
    const readinessReconcileBtn = document.getElementById('readinessReconcileBtn');
    if (readinessReconcileBtn) readinessReconcileBtn.addEventListener('click', () => {
      this.switchTab('ledger');
      document.getElementById('reconciliationPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    const ledgerReviewBtn = document.getElementById('ledgerReviewBtn');
    if (ledgerReviewBtn) ledgerReviewBtn.addEventListener('click', () => {
      if (this.reviewOnly) {
        this.reviewOnly = false;
        this.renderLedgerTable();
      } else this.openReviewQueue();
    });

    // Scenario Loader
    const scenarioSelect = document.getElementById('scenarioSelector');
    if (scenarioSelect) {
      scenarioSelect.addEventListener('change', (e) => {
        if (e.target.value) {
          const choice = e.target.value;
          if (this.store.hasUserLedgerData() && !window.confirm('Loading a demo scenario replaces your current profile and ledger with sample data. Export a backup first if you want to keep your records. Continue?')) {
            e.target.value = '';
            return;
          }
          this.taxYear = 'all'; // jump to the scenario's latest year
          this.store.loadScenario(choice);
          this.showNotification(`Loaded scenario: ${e.target.options[e.target.selectedIndex].text}`);
          e.target.value = '';
        }
      });
    }

    // Year-by-year overview: pick a year
    const overviewBody = document.getElementById('yearOverviewBody');
    if (overviewBody) {
      const pickYear = e => {
        const row = e.target.closest('[data-year-row]');
        if (!row || (e.type === 'keydown' && !['Enter', ' '].includes(e.key))) return;
        if (e.type === 'keydown') e.preventDefault();
        this.taxYear = row.dataset.yearRow;
        this.render();
      };
      overviewBody.addEventListener('click', pickYear);
      overviewBody.addEventListener('keydown', pickYear);
    }

    // Profile Inputs
    const profileInputs = [
      'profileState', 'profileFilingStatus', 'profileOtherIncome',
      'profileGamblingWinnings', 'profileGamblingLosses',
      'profileFederalWithholding', 'profileItemizedDeductions',
      'profileCapitalLossCarryforward', 'profileSection1256', 'profileAutoCarryforward', 'profileAssumeLossCapRepeal',
      'profileReserveStrategy'
    ];

    profileInputs.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', () => this.handleProfileInput());
      }
    });

    // Auto-sync toggle
    const autoSyncEl = document.getElementById('autoSyncWinnings');
    if (autoSyncEl) {
      autoSyncEl.addEventListener('change', (e) => {
        this.store.state.autoSyncWinnings = e.target.checked;
        this.store.state.profileReviewed = false;
        this.store.state.activeScenario = 'custom';
        if (e.target.checked) {
          this.store.syncTotalsFromBets();
        }
        this.store.saveState();
      });
    }

    // Vault Quick Deposit / Withdraw Buttons
    const depositBtn = document.getElementById('quickDepositVaultBtn');
    if (depositBtn) {
      depositBtn.addEventListener('click', () => {
        const calc = this.getActiveCalc();
        const suggested = Math.max(0, calc.targetTaxReserve - calc.currentVault);
        const amount = prompt(`Enter amount to deposit into Tax Reserve Vault:`, suggested > 0 ? suggested.toFixed(0) : '250');
        if (amount !== null && !isNaN(parseFloat(amount))) {
          this.store.setReserveBalance(calc.currentVault + parseFloat(amount));
          this.showNotification(`Added $${parseFloat(amount).toLocaleString()} to Tax Reserve Vault!`);
        }
      });
    }

    const matchTargetBtn = document.getElementById('autoMatchTargetBtn');
    if (matchTargetBtn) {
      matchTargetBtn.addEventListener('click', () => {
        const calc = this.getActiveCalc();
        this.store.setReserveBalance(calc.targetTaxReserve);
        this.showNotification(`Tax Reserve Vault synchronized to 100% target ($${calc.targetTaxReserve.toLocaleString()})!`);
      });
    }

    // Ledger Filters
    const platformFilter = document.getElementById('ledgerPlatformFilter');
    if (platformFilter) {
      platformFilter.addEventListener('change', (e) => {
        this.filterPlatform = e.target.value;
        this.renderLedgerTable();
      });
    }

    const outcomeFilter = document.getElementById('ledgerOutcomeFilter');
    if (outcomeFilter) {
      outcomeFilter.addEventListener('change', (e) => {
        this.filterOutcome = e.target.value;
        this.renderLedgerTable();
      });
    }

    const searchInput = document.getElementById('ledgerSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value.toLowerCase();
        this.renderLedgerTable();
      });
    }

    const taxYearFilter = document.getElementById('taxYearFilter');
    if (taxYearFilter) taxYearFilter.addEventListener('change', e => { this.taxYear = e.target.value; this.render(); });
    const reconciliationPanel = document.getElementById('reconciliationPanel');
    if (reconciliationPanel) reconciliationPanel.addEventListener('change', e => {
      const input = e.target.closest('[data-reconcile-key]');
      if (!input || this.taxYear === 'all') return;
      const yearValues = this.store.state.reconciliation[this.taxYear] || {};
      yearValues[input.dataset.reconcileKey] = input.value;
      this.store.state.reconciliation[this.taxYear] = yearValues;
      this.store.saveState();
      this.renderReconciliation();
    });
    const handleLedgerChange = e => {
      const input = e.target.closest('[data-bet-field]');
      if (input) {
        const bet = this.store.state.bets.find(b => b.id === input.dataset.betId);
        if (!bet) return;
        const value = input.type === 'number' ? (parseFloat(input.value) || 0) : input.value;
        this.store.updateBet(bet.id, { [input.dataset.betField]: value });
        return;
      }
      const treatment = e.target.closest('[data-bet-treatment]');
      if (treatment) this.setBetTaxTreatment(treatment.dataset.betTreatment, treatment.value);
    };
    ['bettingLedgerTableBody', 'bettingLedgerMobileCards'].forEach(id => {
      document.getElementById(id)?.addEventListener('change', handleLedgerChange);
    });

    // Add Bet Modal
    const openAddBetBtn = document.getElementById('openAddBetModalBtn');
    const closeAddBetBtn = document.getElementById('closeAddBetModalBtn');
    const addBetModal = document.getElementById('addBetModal');
    const addBetForm = document.getElementById('addBetForm');

    if (openAddBetBtn && addBetModal) {
      openAddBetBtn.addEventListener('click', () => {
        addBetModal.classList.remove('hidden');
        document.getElementById('newBetDate').value = getLocalDateTimeString();
        document.getElementById('newBetAcquisitionDate').value = getLocalDateString();
        this.updatePredictItFeeHelper();
      });
    }

    ['newBetPlatform', 'newBetOutcome', 'newBetStake', 'newBetPayout'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => this.updatePredictItFeeHelper());
      document.getElementById(id)?.addEventListener('change', () => this.updatePredictItFeeHelper());
    });
    document.getElementById('applyPredictItFeeBtn')?.addEventListener('click', () => {
      const stake = parseFloat(document.getElementById('newBetStake')?.value) || 0;
      const payout = parseFloat(document.getElementById('newBetPayout')?.value) || 0;
      const fee = Math.max(0, Math.round((payout - stake) * 0.10 * 100) / 100);
      const feesEl = document.getElementById('newBetFees');
      if (feesEl) feesEl.value = fee.toFixed(2);
      this.showNotification(`Applied PredictIt 10% profit fee ($${fee.toFixed(2)}).`);
    });

    if (closeAddBetBtn && addBetModal) {
      closeAddBetBtn.addEventListener('click', () => {
        addBetModal.classList.add('hidden');
      });
    }

    if (addBetForm) {
      addBetForm.addEventListener('submit', (e) => {
        e.preventDefault();
        this.handleCreateBet();
      });
    }

    // Simulate Sync Platform Button
    const simulateSyncBtn = document.getElementById('simulateSyncBtn');
    if (simulateSyncBtn) {
      simulateSyncBtn.addEventListener('click', () => this.simulatePlatformSync());
    }

    // Reset Data Button
    const resetDataBtn = document.getElementById('resetDataBtn');
    if (resetDataBtn) {
      resetDataBtn.addEventListener('click', () => {
        if (confirm('Reset prototype data to default class demo state?')) {
          this.taxYear = 'all';
          this.store.resetToDefault();
          this.showNotification('Reset all data to default demo state.');
        }
      });
    }

    // Export CSV
    const exportCsvBtn = document.getElementById('exportCsvBtn');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', () => this.exportCsv());
    }
    const exportReportBtn = document.getElementById('exportReportBtn');
    if (exportReportBtn) exportReportBtn.addEventListener('click', () => this.exportTaxReport());
    document.getElementById('readinessCsvBtn')?.addEventListener('click', () => this.exportCsv());
    document.getElementById('readinessReportBtn')?.addEventListener('click', () => this.exportTaxReport());
    document.getElementById('readinessShareBtn')?.addEventListener('click', () => this.exportTaxReport({ share: true }));
    document.getElementById('ledgerImportFile')?.addEventListener('change', () => this.previewImportFile());
    document.getElementById('importLedgerBtn')?.addEventListener('click', () => this.importLedgerFile());
    document.getElementById('importPolymarketWalletBtn')?.addEventListener('click', () => this.importPolymarketWallet());
    document.getElementById('downloadImportTemplate')?.addEventListener('click', event => {
      event.preventDefault();
      const headers = ['Transaction ID', 'Date', 'Platform', 'Market', 'Category', 'Type', 'Stake', 'Payout', 'Outcome', 'Withholding', 'Fees', 'Acquisition Date', 'Settlement Date', 'Source Reference', 'Odds', 'Notes'];
      const sample = ['example-001', '2026-01-15', 'draftkings', 'Example game wager', 'NFL', 'Straight', '25', '45', 'won', '0', '0', '2026-01-15', '2026-01-15', 'statement-001', '', ''];
      const quote = value => `"${String(value).replace(/"/g, '""')}"`;
      this.downloadTaxFile([headers, sample].map(row => row.map(quote).join(',')).join('\r\n'), 'bettax_import_template.csv', 'text/csv;charset=utf-8');
    });

    this.bindSecurityEvents();
  }

  setSecurityMessage(elementId, message, isError = false) {
    const el = document.getElementById(elementId);
    if (!el) return;
    if (!message) {
      el.textContent = '';
      el.classList.add('hidden');
      return;
    }
    el.textContent = message;
    el.classList.remove('hidden', 'bg-red-950/60', 'border-red-800', 'text-red-200', 'bg-emerald-950/60', 'border-emerald-800', 'text-emerald-200');
    if (isError) {
      el.classList.add('bg-red-950/60', 'border-red-800', 'text-red-200');
    } else {
      el.classList.add('bg-emerald-950/60', 'border-emerald-800', 'text-emerald-200');
    }
  }

  clearSecurityInputs() {
    [
      'vaultUnlockPassphrase', 'lockRestorePassphrase',
      'securityNewVaultPassphrase', 'securityConfirmVaultPassphrase',
      'securityCurrentPassphrase', 'securityUpdatedPassphrase', 'securityConfirmUpdatedPassphrase',
      'backupExportPassphrase', 'backupImportPassphrase'
    ].forEach(id => {
      const input = document.getElementById(id);
      if (input) input.value = '';
    });
  }

  /** Show the error panel. The details never include ledger contents or amounts. */
  reportError(error, context = 'app') {
    const err = error instanceof Error ? error : new Error(String(error || 'Unknown error'));
    const stackLines = String(err.stack || '').split('\n').slice(1, 6).map(line => line.trim().replace(/https?:\/\/[^/]+/g, ''));
    this.lastErrorDetails = [
      `BetTax ${TAX_ENGINE_VERSION} (${context})`,
      `${err.name}: ${err.message}`,
      ...stackLines,
      `Tab: ${this.currentTab} · Tax year: ${this.taxYear} · Scenario: ${this.store?.state?.activeScenario || 'n/a'}`,
      `Time: ${new Date().toISOString()}`,
      `Browser: ${typeof navigator !== 'undefined' ? navigator.userAgent : 'n/a'}`
    ].join('\n');
    if (typeof console !== 'undefined') console.warn('BetTax error:', err);
    const panel = document.getElementById('appErrorPanel');
    const details = document.getElementById('appErrorDetails');
    if (details) details.textContent = this.lastErrorDetails;
    if (panel) panel.classList.remove('hidden');
  }

  bindErrorReporting() {
    window.addEventListener('error', event => { if (event.error || event.message) this.reportError(event.error || event.message, 'window'); });
    window.addEventListener('unhandledrejection', event => this.reportError(event.reason, 'promise'));
    document.getElementById('appErrorDismissBtn')?.addEventListener('click', () => document.getElementById('appErrorPanel')?.classList.add('hidden'));
    document.getElementById('appErrorReloadBtn')?.addEventListener('click', () => window.location.reload());
    document.getElementById('appErrorCopyBtn')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(this.lastErrorDetails || '');
        this.showNotification('Error details copied.');
      } catch (_) {
        const box = document.getElementById('appErrorDetails');
        if (box) { const range = document.createRange(); range.selectNodeContents(box); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range); }
        this.showNotification('Press Ctrl+C (or ⌘C) to copy the selected details.');
      }
    });
  }

  /** Offer a reload when a newer service worker has taken over while the page was open. */
  watchForUpdates() {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) document.getElementById('updateBanner')?.classList.remove('hidden');
    });
    document.getElementById('updateReloadBtn')?.addEventListener('click', () => window.location.reload());
    document.getElementById('updateLaterBtn')?.addEventListener('click', () => document.getElementById('updateBanner')?.classList.add('hidden'));
    // An installed app can stay open for days; check for a new version whenever it comes back to the foreground.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') navigator.serviceWorker.getRegistration().then(reg => reg && reg.update()).catch(() => {});
    });
  }

  /**
   * Dialog behavior for every modal: focus moves in when it opens and back to the opener when it closes,
   * Escape closes it, and the page behind is made inert so Tab and screen readers stay inside the dialog.
   */
  bindModalAccessibility() {
    const shell = document.getElementById('appMainShell');
    const openModals = new Set();
    for (const [id, closeId] of [['addBetModal', 'closeAddBetModalBtn'], ['securityModal', 'closeSecurityModalBtn'], ['installModal', 'closeInstallModalBtn']]) {
      const modal = document.getElementById(id);
      if (!modal) continue;
      let opener = null;
      const sync = () => {
        const isOpen = !modal.classList.contains('hidden');
        if (isOpen && !openModals.has(id)) {
          openModals.add(id);
          opener = document.activeElement;
          shell?.setAttribute('inert', '');
          const field = modal.querySelector('input:not([type=hidden]):not([type=file]):not([readonly]):not([disabled]), select:not([disabled]), textarea:not([disabled])');
          (field || document.getElementById(closeId) || modal).focus();
        } else if (!isOpen && openModals.has(id)) {
          openModals.delete(id);
          if (!openModals.size) shell?.removeAttribute('inert');
          if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus();
        }
      };
      new MutationObserver(sync).observe(modal, { attributes: true, attributeFilter: ['class'] });
      modal.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.stopPropagation(); document.getElementById(closeId)?.click(); }
      });
      sync();
    }
  }

  renderFooter() {
    const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
    set('footerRuleYears', describeSupportedYears());
    set('footerRulesReviewed', FEDERAL_RULES_REVIEWED);
    set('footerEngineVersion', TAX_ENGINE_VERSION);
  }

  isRunningInstalled() {
    try {
      return Boolean((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone);
    } catch (_) { return false; }
  }

  bindInstallEvents() {
    const modal = document.getElementById('installModal');
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault(); // keep the browser's mini-infobar out of the way; the modal offers the install
      this.deferredInstallPrompt = event;
      this.renderInstallState();
    });
    window.addEventListener('appinstalled', () => {
      this.deferredInstallPrompt = null;
      this.closeInstallModal();
      this.renderInstallState();
      this.showNotification('BetTax is installed.');
    });
    document.getElementById('installAppBtn')?.addEventListener('click', () => this.openInstallModal());
    document.getElementById('installOpenBackupBtn')?.addEventListener('click', () => { this.closeInstallModal(); this.openSecurityModal(); });
    document.getElementById('closeInstallModalBtn')?.addEventListener('click', () => this.closeInstallModal());
    modal?.addEventListener('click', event => { if (event.target === modal) this.closeInstallModal(); });
    document.getElementById('installCopyBtn')?.addEventListener('click', async () => {
      const input = document.getElementById('installUrlInput');
      try {
        await navigator.clipboard.writeText(input.value);
        this.showNotification('Link copied.');
      } catch (_) {
        input.focus(); input.select();
        this.showNotification('Press Ctrl+C (or ⌘C) to copy the selected link.');
      }
    });
    document.getElementById('installNowBtn')?.addEventListener('click', async () => {
      const promptEvent = this.deferredInstallPrompt;
      if (!promptEvent) return;
      promptEvent.prompt();
      try { await promptEvent.userChoice; } catch (_) { /* dismissed */ }
      this.deferredInstallPrompt = null; // a prompt can only be used once
      this.renderInstallState();
    });
    this.renderInstallState();
  }

  renderInstallState() {
    const installed = this.isRunningInstalled();
    document.getElementById('installAppBtn')?.classList.toggle('hidden', installed);
    document.getElementById('installNowBtn')?.classList.toggle('hidden', !this.deferredInstallPrompt);
  }

  openInstallModal() {
    const modal = document.getElementById('installModal');
    if (!modal) return;
    const link = getInstallLink();
    try {
      document.getElementById('installQrWrap').innerHTML = QrEncoder.toSvg(link.url, { label: 'QR code that opens BetTax' });
    } catch (error) {
      document.getElementById('installQrWrap').textContent = 'QR code unavailable; use the link below.';
    }
    document.getElementById('installUrlInput').value = link.url;
    document.getElementById('installUrlNote').textContent = link.source === 'current'
      ? 'This link opens the page you are on now.'
      : 'You are running a local copy, which a phone cannot reach, so this link points to the published app.';
    this.renderInstallState();
    modal.classList.remove('hidden');
  }

  closeInstallModal() {
    document.getElementById('installModal')?.classList.add('hidden');
  }

  openSecurityModal() {
    const modal = document.getElementById('securityModal');
    if (!modal) return;
    this.clearSecurityInputs();
    this.setSecurityMessage('securityModalFeedback', '');
    this.renderSecurityState();
    modal.classList.remove('hidden');
  }

  closeSecurityModal() {
    document.getElementById('securityModal')?.classList.add('hidden');
    this.clearSecurityInputs();
    this.setSecurityMessage('securityModalFeedback', '');
  }

  async restoreBackupFromInputs(fileInputId, passphraseInputId, messageTargetId) {
    const fileInput = document.getElementById(fileInputId);
    const passInput = document.getElementById(passphraseInputId);
    const file = fileInput?.files?.[0];
    const passphrase = passInput?.value || '';
    this.setSecurityMessage(messageTargetId, '');
    if (!file) {
      this.setSecurityMessage(messageTargetId, 'Choose a .bettax.json backup file first.', true);
      return;
    }
    if (!passphrase) {
      this.setSecurityMessage(messageTargetId, 'Enter the passphrase for this backup file.', true);
      return;
    }
    try {
      let envelope;
      try {
        envelope = JSON.parse(await file.text());
      } catch (_) {
        throw new Error('Selected file is not valid JSON.');
      }
      const { unlockedWithBackupPassphrase } = await this.store.importEncryptedBackup(envelope, passphrase);
      if (fileInput) fileInput.value = '';
      this.clearSecurityInputs();
      this.setSecurityMessage(
        messageTargetId,
        unlockedWithBackupPassphrase
          ? 'Backup restored and browser vault unlocked using this backup passphrase.'
          : 'Encrypted backup restored to your ledger.',
        false
      );
      this.showNotification('Encrypted backup restored.');
    } catch (error) {
      this.setSecurityMessage(messageTargetId, error.message || 'Could not restore backup.', true);
    }
  }

  bindSecurityEvents() {
    document.getElementById('vaultStatusBtn')?.addEventListener('click', () => this.openSecurityModal());
    document.getElementById('closeSecurityModalBtn')?.addEventListener('click', () => this.closeSecurityModal());

    const handleLock = async () => {
      this.closeSecurityModal();
      await this.store.lockVault();
      this.clearSecurityInputs();
      this.setSecurityMessage('vaultUnlockError', '');
      document.getElementById('vaultUnlockPassphrase')?.focus();
      this.showNotification('Vault locked. Saved data is encrypted.');
    };
    document.getElementById('lockVaultBtn')?.addEventListener('click', handleLock);
    document.getElementById('securityLockNowBtn')?.addEventListener('click', handleLock);

    document.getElementById('vaultUnlockForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const input = document.getElementById('vaultUnlockPassphrase');
      const passphrase = input?.value || '';
      this.setSecurityMessage('vaultUnlockError', '');
      try {
        await this.store.unlockVault(passphrase);
        this.clearSecurityInputs();
        this.showNotification('Vault unlocked.');
      } catch (error) {
        this.setSecurityMessage('vaultUnlockError', error.message || 'Incorrect passphrase.', true);
      }
    });

    document.getElementById('lockRestoreBtn')?.addEventListener('click', () => {
      this.restoreBackupFromInputs('lockRestoreFile', 'lockRestorePassphrase', 'lockRestoreError');
    });

    document.getElementById('lockResetVaultBtn')?.addEventListener('click', () => {
      if (confirm('Erase the encrypted vault in this browser and start fresh with demo data? This cannot be undone.')) {
        this.store.eraseEncryptedVaultAndReset();
        this.clearSecurityInputs();
        this.setSecurityMessage('vaultUnlockError', '');
        this.setSecurityMessage('lockRestoreError', '');
        this.showNotification('Encrypted vault erased. Started fresh.');
      }
    });

    document.getElementById('securityEnableForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const pass = document.getElementById('securityNewVaultPassphrase')?.value || '';
      const confirmPass = document.getElementById('securityConfirmVaultPassphrase')?.value || '';
      this.setSecurityMessage('securityModalFeedback', '');
      if (pass !== confirmPass) {
        this.setSecurityMessage('securityModalFeedback', 'Passphrases do not match.', true);
        return;
      }
      try {
        await this.store.enableVaultLock(pass);
        this.clearSecurityInputs();
        this.setSecurityMessage('securityModalFeedback', 'Browser storage is now encrypted with AES-256-GCM.', false);
        this.showNotification('Vault encryption enabled.');
      } catch (error) {
        this.setSecurityMessage('securityModalFeedback', error.message || 'Could not enable vault encryption.', true);
      }
    });

    document.getElementById('securityChangePassphraseForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const current = document.getElementById('securityCurrentPassphrase')?.value || '';
      const updated = document.getElementById('securityUpdatedPassphrase')?.value || '';
      const confirmUpdated = document.getElementById('securityConfirmUpdatedPassphrase')?.value || '';
      this.setSecurityMessage('securityModalFeedback', '');
      if (updated !== confirmUpdated) {
        this.setSecurityMessage('securityModalFeedback', 'New passphrases do not match.', true);
        return;
      }
      try {
        await this.store.changeVaultPassphrase(current, updated);
        this.clearSecurityInputs();
        this.setSecurityMessage('securityModalFeedback', 'Vault passphrase updated and data re-encrypted.', false);
        this.showNotification('Vault passphrase updated.');
      } catch (error) {
        this.setSecurityMessage('securityModalFeedback', error.message || 'Could not update passphrase.', true);
      }
    });

    document.getElementById('securityDisableVaultBtn')?.addEventListener('click', async () => {
      const current = document.getElementById('securityCurrentPassphrase')?.value || '';
      this.setSecurityMessage('securityModalFeedback', '');
      if (!current) {
        this.setSecurityMessage('securityModalFeedback', 'Enter your current passphrase above to disable vault encryption.', true);
        return;
      }
      if (!confirm('Disable encryption and return to unencrypted browser storage?')) return;
      try {
        await this.store.disableVaultLock(current);
        this.clearSecurityInputs();
        this.setSecurityMessage('securityModalFeedback', 'Vault encryption disabled. Browser storage is now unencrypted.', false);
        this.showNotification('Vault encryption disabled.');
      } catch (error) {
        this.setSecurityMessage('securityModalFeedback', error.message || 'Could not disable encryption.', true);
      }
    });

    document.getElementById('backupExportForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const passphrase = document.getElementById('backupExportPassphrase')?.value || '';
      const useShare = e.submitter?.dataset?.share === 'true';
      this.setSecurityMessage('securityModalFeedback', '');
      try {
        const envelope = await this.store.exportEncryptedBackup(passphrase);
        const filename = `bettax-backup-${getLocalDateString()}.bettax.json`;
        const jsonText = JSON.stringify(envelope, null, 2);
        if (useShare) {
          await this.shareTaxFile(jsonText, filename, 'application/json', 'BetTax Encrypted Backup');
        } else {
          this.downloadTaxFile(jsonText, filename, 'application/json;charset=utf-8');
        }
        this.clearSecurityInputs();
        this.setSecurityMessage('securityModalFeedback', `${useShare ? 'Shared' : 'Downloaded'} encrypted backup (${filename}).`, false);
        this.showNotification(useShare ? 'Encrypted backup ready to share.' : 'Encrypted backup downloaded.');
      } catch (error) {
        this.setSecurityMessage('securityModalFeedback', error.message || 'Could not export encrypted backup.', true);
      }
    });

    document.getElementById('backupImportForm')?.addEventListener('submit', e => {
      e.preventDefault();
      this.restoreBackupFromInputs('backupImportFile', 'backupImportPassphrase', 'securityModalFeedback');
    });

    const autoLockSelect = document.getElementById('securityAutoLockSelect');
    if (autoLockSelect) {
      autoLockSelect.value = String(this.getAutoLockMinutes());
      autoLockSelect.addEventListener('change', e => {
        try { localStorage.setItem('bettax_autolock_minutes', String(e.target.value)); } catch (_) { /* ignore */ }
        this.lastActivityAt = Date.now();
        this.showNotification(Number(e.target.value) > 0 ? `Auto-lock set to ${e.target.value} minutes.` : 'Auto-lock disabled.');
      });
    }

    [
      ['securityNewVaultPassphrase', 'securityNewPassphraseStrength'],
      ['securityUpdatedPassphrase', 'securityUpdatedPassphraseStrength']
    ].forEach(([inputId, meterId]) => {
      document.getElementById(inputId)?.addEventListener('input', e => {
        this.renderPassphraseStrength(meterId, e.target.value);
      });
    });
  }

  getAutoLockMinutes() {
    try {
      const val = Number(localStorage.getItem('bettax_autolock_minutes'));
      return Number.isFinite(val) && val >= 0 ? val : 15;
    } catch (_) {
      return 15;
    }
  }

  startAutoLockMonitor() {
    if (typeof document === 'undefined' || this.autoLockTimerId) return;
    const markActive = () => { this.lastActivityAt = Date.now(); };
    ['pointerdown', 'keydown', 'touchstart'].forEach(evt => {
      document.addEventListener(evt, markActive, { passive: true });
    });
    const checkIdle = async () => {
      const minutes = this.getAutoLockMinutes();
      if (!minutes || this.store.isLocked || !this.store.hasEncryptedVault()) return;
      if (Date.now() - this.lastActivityAt >= minutes * 60000) {
        await this.store.lockVault();
        this.closeSecurityModal();
        this.showNotification(`Vault auto-locked after ${minutes} minutes of inactivity.`);
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkIdle();
    });
    this.autoLockTimerId = setInterval(checkIdle, 30000);
  }

  evaluatePassphraseStrength(passphrase) {
    const value = String(passphrase || '');
    if (!value) return { label: '', tone: 'text-gray-400' };
    let score = 0;
    if (value.length >= 8) score++;
    if (value.length >= 12) score++;
    if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score++;
    if (/\d/.test(value)) score++;
    if (/[^A-Za-z0-9]/.test(value)) score++;
    if (value.length < 8) return { label: 'Too short (min 8 chars)', tone: 'text-red-300' };
    if (score <= 2) return { label: 'Fair — add length or mixed characters', tone: 'text-amber-300' };
    if (score <= 4) return { label: 'Strong passphrase', tone: 'text-emerald-300' };
    return { label: 'Very strong passphrase', tone: 'text-cyan-300' };
  }

  renderPassphraseStrength(meterId, passphrase) {
    const el = document.getElementById(meterId);
    if (!el) return;
    const { label, tone } = this.evaluatePassphraseStrength(passphrase);
    el.textContent = label;
    el.className = `text-[11px] mt-1 ${tone}`;
  }

  updatePredictItFeeHelper() {
    const row = document.getElementById('predictItFeeHelperRow');
    const preview = document.getElementById('predictItFeePreview');
    if (!row) return;
    const platform = document.getElementById('newBetPlatform')?.value;
    const outcome = document.getElementById('newBetOutcome')?.value;
    const stake = parseFloat(document.getElementById('newBetStake')?.value) || 0;
    const payout = parseFloat(document.getElementById('newBetPayout')?.value) || 0;
    const show = platform === 'predictit' && outcome === 'won' && payout > stake;
    row.classList.toggle('hidden', !show);
    if (show && preview) {
      preview.textContent = `10% profit fee = $${((payout - stake) * 0.10).toFixed(2)}`;
    }
  }

  renderSecurityState() {
    const locked = Boolean(this.store.isLocked);
    const hasVault = this.store.hasEncryptedVault();
    const overlay = document.getElementById('vaultUnlockOverlay');
    const shell = document.getElementById('appMainShell');
    if (overlay) overlay.classList.toggle('hidden', !locked);
    if (shell) shell.classList.toggle('hidden', locked);

    const statusBtn = document.getElementById('vaultStatusBtn');
    const statusText = document.getElementById('vaultStatusBtnText');
    const lockBtn = document.getElementById('lockVaultBtn');
    if (statusText) statusText.textContent = hasVault ? 'Vault: Encrypted' : 'Security & Backup';
    if (statusBtn) {
      statusBtn.classList.toggle('border-emerald-500/40', hasVault);
      statusBtn.classList.toggle('text-emerald-300', hasVault);
      statusBtn.classList.toggle('border-gray-700', !hasVault);
      statusBtn.classList.toggle('text-gray-200', !hasVault);
    }
    if (lockBtn) lockBtn.classList.toggle('hidden', !hasVault || locked);

    const banner = document.getElementById('securityVaultStatusBanner');
    if (banner) {
      banner.className = hasVault
        ? 'rounded-xl p-3 text-xs border border-emerald-700/60 bg-emerald-950/30 text-emerald-200'
        : 'rounded-xl p-3 text-xs border border-amber-700/60 bg-amber-950/30 text-amber-200';
      banner.textContent = hasVault
        ? 'Protected: Your saved profile and ledger are encrypted in this browser with AES-256-GCM. Your passphrase is never stored.'
        : 'Unprotected: Saved browser data is currently unencrypted. Enable a vault passphrase below or download an encrypted backup file.';
    }
    document.getElementById('securityEnableForm')?.classList.toggle('hidden', hasVault);
    document.getElementById('securityManageSection')?.classList.toggle('hidden', !hasVault);
  }

  async readImportFileRows(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (ext === 'csv') {
      return DataIntegrationService.parseCsv(await file.text());
    }
    if (['xlsx', 'xls'].includes(ext)) {
      await this.loadExcelParser();
      const workbook = window.XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet) throw new Error('The workbook has no readable worksheet.');
      const rows = window.XLSX.utils.sheet_to_json(firstSheet, { defval: '', raw: true });
      if (!rows.length) throw new Error('The first worksheet has no transaction rows.');
      return rows;
    }
    throw new Error('Choose a .csv, .xlsx, or .xls file.');
  }

  async previewImportFile() {
    const input = document.getElementById('ledgerImportFile');
    const panel = document.getElementById('importColumnMapper');
    const file = input?.files?.[0];
    this.pendingImportPreview = null;
    if (!panel) return;
    if (!file) {
      panel.classList.add('hidden');
      panel.innerHTML = '';
      return;
    }
    try {
      const rows = await this.readImportFileRows(file);
      const rawHeaders = Object.keys(rows[0] || {});
      const preset = DataIntegrationService.detectPreset(rawHeaders, file.name);
      this.pendingImportPreview = { fileName: file.name, rawHeaders, preset };
      const fields = [
        ['date', 'Date'],
        ['platform', 'Platform'],
        ['market', 'Market / Event'],
        ['stake', 'Stake / Basis'],
        ['payout', 'Payout / Proceeds'],
        ['outcome', 'Outcome'],
        ['fees', 'Fees']
      ];
      const headerOptions = rawHeaders.map(h => `<option value="${escapeTaxText(h)}">${escapeTaxText(h)}</option>`).join('');
      const autoMatched = field => {
        const names = DataIntegrationService.aliases[field] || [];
        return rawHeaders.find(h => names.includes(DataIntegrationService.normalizeHeader(h))) || '';
      };
      const platformOptions = ['', 'kalshi', 'forecastex', 'robinhood', 'predictit', 'polymarket', 'draftkings', 'fanduel', 'betmgm']
        .map(p => `<option value="${p}" ${preset.defaultPlatform === p ? 'selected' : ''}>${p ? p.toUpperCase() : 'Require platform column in file'}</option>`)
        .join('');
      panel.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-gray-800">
          <div>
            <span class="text-xs font-semibold text-cyan-200">Detected preset: ${escapeTaxText(preset.label)}</span>
            <span class="text-[11px] text-gray-400 ml-2">(${rows.length} rows found)</span>
          </div>
          <label class="text-[11px] text-gray-300 flex items-center gap-1.5">Default platform:
            <select id="importDefaultPlatformOverride" class="bg-gray-900 border border-gray-700 rounded-lg px-2 py-1 text-xs text-gray-100">${platformOptions}</select>
          </label>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2">
          ${fields.map(([field, label]) => {
        const matched = autoMatched(field);
        return `<label class="text-[11px] text-gray-300">${label}<select data-map-field="${field}" class="mt-0.5 block w-full bg-gray-900 border border-gray-700 rounded-lg px-2 py-1 text-xs text-gray-100"><option value="">Auto-detect${matched ? ` (${escapeTaxText(matched)})` : ''}</option>${headerOptions}</select></label>`;
      }).join('')}
        </div>
      `;
      panel.classList.remove('hidden');
    } catch (_) {
      panel.classList.add('hidden');
    }
  }

  getImportMapperOptions() {
    const panel = document.getElementById('importColumnMapper');
    if (!panel || panel.classList.contains('hidden')) return {};
    const customMapping = {};
    panel.querySelectorAll('[data-map-field]').forEach(select => {
      if (select.value) customMapping[select.dataset.mapField] = select.value;
    });
    const defaultPlatformEl = document.getElementById('importDefaultPlatformOverride');
    const defaultPlatform = defaultPlatformEl ? defaultPlatformEl.value : undefined;
    return { customMapping, defaultPlatform };
  }

  commitImportedBets(accepted, exceptions, totalRows) {
    const existing = new Set(this.store.state.bets
      .filter(b => !isDemoBetId(b.id))
      .flatMap(DataIntegrationService.identityKeys));
    const unique = accepted.filter(b => {
      const keys = DataIntegrationService.identityKeys(b);
      if (keys.some(key => existing.has(key))) { exceptions.push({ line: '-', issues: [`Duplicate already in ledger (${b.sourceReference}); skipped.`] }); return false; }
      keys.forEach(key => existing.add(key));
      return true;
    });
    if (unique.length) {
      this.store.state.bets = this.store.state.bets.filter(b => !isDemoBetId(b.id));
      this.store.addBets(unique);
      const importedYears = unique
        .filter(b => b.outcome === 'won' || b.outcome === 'lost')
        .map(b => Number(String(b.settlementDate || b.date).slice(0, 4)))
        .filter(year => FEDERAL_TAX_YEAR_RULES[year]);
      if (importedYears.length) this.taxYear = String(Math.max(...importedYears));
      this.store.state.autoSyncWinnings = true;
      this.store.saveState();
      this.switchTab('dashboard');
    }
    this.showImportResult(unique.length, exceptions, totalRows);
    this.showNotification(`Imported ${unique.length} transaction${unique.length === 1 ? '' : 's'}; ${exceptions.length} row${exceptions.length === 1 ? '' : 's'} need review.`);
    return unique.length;
  }

  async importPolymarketWallet() {
    const addressInput = document.getElementById('polymarketWalletAddress');
    const statusEl = document.getElementById('polymarketWalletStatus');
    const address = addressInput?.value?.trim() || '';
    if (statusEl) {
      statusEl.textContent = 'Looking up public Polygon positions...';
      statusEl.className = 'text-xs text-cyan-200 mt-2';
    }
    try {
      const positions = await DataIntegrationService.fetchPolymarketWalletHistory(address);
      if (!positions.length) {
        if (statusEl) {
          statusEl.textContent = 'No closed Polymarket positions were returned for this address.';
          statusEl.className = 'text-xs text-amber-300 mt-2';
        }
        return;
      }
      const exceptions = [];
      const added = this.commitImportedBets(positions, exceptions, positions.length);
      if (statusEl) {
        statusEl.textContent = `Imported ${added} closed position(s) from Polymarket (${exceptions.length} duplicate/skipped).`;
        statusEl.className = 'text-xs text-emerald-300 mt-2';
      }
    } catch (error) {
      if (statusEl) {
        statusEl.textContent = error.message || 'Could not reach Polymarket Data API. Try exporting CSV from Polymarket instead.';
        statusEl.className = 'text-xs text-red-300 mt-2';
      }
      this.showNotification('Polymarket wallet lookup failed.');
    }
  }

  async importLedgerFile() {
    const input = document.getElementById('ledgerImportFile');
    const file = input?.files?.[0];
    if (!file) { this.showNotification('Choose a CSV or Excel file to import.'); return; }
    try {
      const rows = await this.readImportFileRows(file);
      const { accepted, exceptions } = DataIntegrationService.validateAndTransform(rows, file.name, this.getImportMapperOptions());
      if (!accepted.length) {
        this.showImportResult(0, exceptions, rows.length);
        this.showNotification('No valid transactions were imported. Review the row errors.');
        return;
      }
      this.commitImportedBets(accepted, exceptions, rows.length);
      input.value = '';
      const panel = document.getElementById('importColumnMapper');
      if (panel) { panel.classList.add('hidden'); panel.innerHTML = ''; }
    } catch (error) {
      this.showImportResult(0, [{ line: '-', issues: [error.message || 'The file could not be read.'] }], 0);
      this.showNotification('Import failed. Review the message beside the upload control.');
    }
  }

  /**
   * Excel import needs the SheetJS library. Prefer a copy shipped with the app (vendor/xlsx.full.min.js, which the
   * service worker caches so import works offline); fall back to the CDN if that file is not present.
   */
  loadExcelParser() {
    if (window.XLSX) return Promise.resolve();
    if (this.excelParserPromise) return this.excelParserPromise;
    const sources = [EXCEL_LOCAL_PATH, EXCEL_CDN_URL];
    const loadScript = src => new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = () => (window.XLSX ? resolve() : reject(new Error('initialization')));
      script.onerror = () => { script.remove(); reject(new Error('load')); };
      document.head.appendChild(script);
    });
    this.excelParserPromise = (async () => {
      for (const src of sources) {
        try { await loadScript(src); return; } catch (_) { /* try the next source */ }
      }
      this.excelParserPromise = null;
      throw new Error('Excel support could not load. Check your connection, or save the sheet as CSV.');
    })();
    return this.excelParserPromise;
  }

  showImportResult(imported, exceptions, totalRows) {
    const output = document.getElementById('importResult');
    if (!output) return;
    const escapedExceptions = exceptions.slice(0, 30).map(item => `<li><strong>${escapeTaxText(item.line === '-' ? 'Ledger check' : `Row ${item.line}`)}:</strong> ${item.issues.map(escapeTaxText).join(' ')}</li>`).join('');
    const remaining = exceptions.length > 30 ? `<li>And ${exceptions.length - 30} more row issue(s); correct the file and re-import.</li>` : '';
    const statusTitle = exceptions.length ? 'Import checked' : 'Import complete';
    const reviewMessage = imported
      ? `<p class="mt-2 text-gray-300">${imported} record${imported === 1 ? '' : 's'} added. Confirm dates, source details, and tax treatment in the activity list.</p><button type="button" data-review-import class="mt-2 px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-100 font-semibold">Review flagged activity →</button>`
      : '<p class="mt-2 text-gray-300">No records were added. Use the row notes below to correct the file, then try again.</p>';
    output.innerHTML = `<p class="font-semibold text-gray-100">${statusTitle}: ${imported} added · ${exceptions.length} rows skipped or flagged · ${totalRows} source rows</p>${exceptions.length ? `<ul class="list-disc pl-5 mt-2 space-y-1 text-amber-200"><li class="mb-1 text-amber-100">Review these rows</li>${escapedExceptions}${remaining}</ul>` : '<p class="mt-1 text-emerald-300">All source rows passed import checks.</p>'}${reviewMessage}`;
    output.classList.remove('hidden');
    output.querySelector('[data-review-import]')?.addEventListener('click', () => this.openReviewQueue());
  }

  switchTab(tabName) {
    this.currentTab = tabName;
    const tabTips = {
      dashboard: 'Choose a bucket above first. Summary cards show estimates for that activity, using the ledger and tax profile.',
      ledger: 'Use the filters to narrow activity. Check dates, amounts, and tax treatment against your platform records.',
      calculator: 'Enter your own tax profile details; blank optional fields are treated as zero in this estimate.',
      integrations: 'Connect or review platforms here. A simulated sync is sample activity, not a live account connection.',
      presentation: 'Use this guide to understand the assumptions and common tax issues behind the estimates.',
      readiness: 'Work through the year-end checklist, resolve flagged records, and compare totals with platform statements.'
    };
    const tip = document.getElementById('currentTabTip');
    if (tip && tabTips[tabName]) tip.textContent = tabTips[tabName];
    const tipTitle = document.getElementById('currentTabTipTitle');
    if (tipTitle) tipTitle.textContent = tabName === 'dashboard' ? 'How to read the dashboard' : 'Page tip';
    const dashboardOnlyIds = ['setupChecklistCard', 'dashboardOverviewPanel', 'dashboardKpis', 'dashboardTaxAlerts'];
    dashboardOnlyIds.forEach(id => {
      const section = document.getElementById(id);
      if (section) section.classList.toggle('hidden', tabName !== 'dashboard');
    });
    const pageGuide = document.getElementById('quickStartCard');
    if (pageGuide) pageGuide.classList.toggle('hidden', tabName === 'dashboard');
    document.querySelectorAll('.nav-tab-btn').forEach(btn => {
      if (btn.dataset.tab === tabName) {
        btn.setAttribute('aria-current', 'page');
        btn.classList.add('bg-emerald-700', 'text-white', 'shadow-md');
        btn.classList.remove('text-gray-300', 'hover:bg-gray-800');
      } else {
        btn.removeAttribute('aria-current');
        btn.classList.remove('bg-emerald-700', 'text-white', 'shadow-md');
        btn.classList.add('text-gray-300', 'hover:bg-gray-800');
      }
    });
    document.querySelectorAll('.mobile-nav-btn').forEach(btn => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('text-emerald-300', active);
      btn.classList.toggle('bg-emerald-950/60', active);
      btn.classList.toggle('text-gray-300', !active);
    });

    document.querySelectorAll('.tab-content-pane').forEach(pane => {
      if (pane.id === `tab-${tabName}`) {
        pane.classList.remove('hidden');
      } else {
        pane.classList.add('hidden');
      }
    });

    if (tabName === 'dashboard') this.render();
  }

  handleProfileInput() {
    const stateVal = document.getElementById('profileState').value;
    const filingStatusVal = document.getElementById('profileFilingStatus').value;
    const otherIncomeVal = parseFloat(document.getElementById('profileOtherIncome').value) || 0;
    const manualTotals = !this.store.state.autoSyncWinnings;
    const gamblingWinningsVal = parseFloat(document.getElementById('profileGamblingWinnings').value) || 0;
    const gamblingLossesVal = parseFloat(document.getElementById('profileGamblingLosses').value) || 0;
    const federalWithholdingVal = parseFloat(document.getElementById('profileFederalWithholding').value) || 0;
    const autoCarryVal = document.getElementById('profileAutoCarryforward') ? document.getElementById('profileAutoCarryforward').checked : true;
    const repealVal = Boolean(document.getElementById('profileAssumeLossCapRepeal')?.checked);
    const itemizedVal = parseFloat(document.getElementById('profileItemizedDeductions').value) || 0;
    const carryforwardVal = Math.max(0, parseFloat(document.getElementById('profileCapitalLossCarryforward')?.value) || 0);
    const use1256Val = Boolean(document.getElementById('profileSection1256')?.checked);
    const strategyVal = document.getElementById('profileReserveStrategy').value;

    this.store.updateProfile({
      state: stateVal,
      filingStatus: filingStatusVal,
      otherIncome: otherIncomeVal,
      // The displayed totals are read-only year views while auto-calculate is on; never write them back.
      ...(manualTotals ? { gamblingWinnings: gamblingWinningsVal, gamblingLosses: gamblingLossesVal, federalWithholding: federalWithholdingVal } : {}),
      otherItemizedDeductions: itemizedVal,
      capitalLossCarryforwardIn: carryforwardVal,
      autoCarryforward: autoCarryVal,
      assumeLossCapRepeal: repealVal,
      useSection1256ForRegulated: use1256Val,
      reserveStrategy: strategyVal
    });
  }

  handleCreateBet() {
    const platform = document.getElementById('newBetPlatform').value;
    const market = document.getElementById('newBetMarket').value;
    const category = document.getElementById('newBetCategory').value;
    const type = document.getElementById('newBetType').value;
    const stake = parseFloat(document.getElementById('newBetStake').value) || 0;
    const odds = document.getElementById('newBetOdds').value;
    const outcome = document.getElementById('newBetOutcome').value;
    const payout = outcome === 'won' ? (parseFloat(document.getElementById('newBetPayout').value) || 0) : 0;
    const withholding = parseFloat(document.getElementById('newBetWithholding').value) || 0;
    const notes = document.getElementById('newBetNotes').value;
    const date = document.getElementById('newBetDate').value || getLocalDateTimeString();
    const acquisitionDate = document.getElementById('newBetAcquisitionDate').value || date.slice(0, 10);
    const settlementDate = outcome === 'pending' ? '' : document.getElementById('newBetSettlementDate').value;
    const fees = parseFloat(document.getElementById('newBetFees').value) || 0;
    const sourceReference = document.getElementById('newBetSourceReference').value.trim();

    const netProfit = outcome === 'pending' ? 0 : outcome === 'won' ? payout - stake - fees : -stake - fees;
    const calc = this.getActiveCalc();
    const recommendedReserve = outcome === 'won' ? Math.max(0, netProfit * calc.marginalCombinedRate) : 0;

    const newBet = {
      id: 'bet-' + Date.now(),
      date,
      platform,
      market,
      category,
      type,
      stake,
      costBasis: stake,
      proceeds: payout,
      fees,
      acquisitionDate,
      settlementDate,
      sourceReference,
      taxTreatment: 'review',
      odds,
      outcome,
      payout,
      netProfit,
      withholding,
      w2g: withholding > 0,
      recommendedReserve,
      notes
    };

    this.store.addBet(newBet);
    document.getElementById('addBetModal').classList.add('hidden');
    document.getElementById('addBetForm').reset();
    this.showNotification(`Logged new wager on ${platform.toUpperCase()}!`);
  }

  simulatePlatformSync() {
    const allPlatforms = Object.keys(MOCK_PLATFORM_EVENTS);
    const connectedList = allPlatforms.filter(p => this.store.state.connectedPlatforms?.[p]?.connected);
    const platforms = connectedList.length > 0 ? connectedList : allPlatforms;
    const chosenPlatform = platforms[Math.floor(Math.random() * platforms.length)];
    const mockList = MOCK_PLATFORM_EVENTS[chosenPlatform] || MOCK_PLATFORM_EVENTS.kalshi;
    const template = mockList[Math.floor(Math.random() * mockList.length)];

    const now = new Date();
    const dateStr = getLocalDateString(now) + ' ' + now.toTimeString().slice(0, 5);

    const netProfit = template.outcome === 'won' ? template.payout - template.stake : -template.stake;
    const calc = this.getActiveCalc();
    const recommendedReserve = template.outcome === 'won' ? Math.max(0, netProfit * calc.marginalCombinedRate) : 0;

    const newBet = {
      id: 'sync-' + Date.now(),
      date: dateStr,
      platform: chosenPlatform,
      market: template.market,
      category: template.category,
      type: template.type,
      stake: template.stake,
      costBasis: template.stake,
      proceeds: template.payout,
      fees: 0,
      acquisitionDate: dateStr.slice(0, 10),
      settlementDate: dateStr.slice(0, 10),
      sourceReference: 'Simulated sync event',
      taxTreatment: 'review',
      odds: template.odds,
      outcome: template.outcome,
      payout: template.payout,
      netProfit,
      withholding: 0,
      w2g: false,
      recommendedReserve,
      notes: `Automated live webhook sync from ${chosenPlatform.toUpperCase()}`
    };

    this.store.addBet(newBet);
    this.showNotification(`⚡ Live Sync Event: Imported settled contract from ${chosenPlatform.toUpperCase()}!`);
  }

  exportCsv() {
    const bets = this.getSelectedYearBets();
    if (bets.length === 0) {
      this.showNotification(`No ledger entries found for ${this.taxYear}.`);
      return;
    }
    const headers = ['Tax Year', 'Transaction ID', 'Platform', 'Tax Bucket', 'Treatment Status', 'Market', 'Category', 'Type', 'Acquisition Date', 'Settlement Date', 'Cost Basis', 'Gross Proceeds', 'Fees', 'Net P&L', 'Withholding', 'Source Reference', 'Outcome', 'Notes'];
    const quote = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const rows = bets.map(b => [this.getBetTaxYear(b), b.id, b.platform, this.getBetBucket(b) === 'wagering' ? 'Sportsbook wagering' : 'Prediction contract', b.taxTreatment === 'review' ? 'Needs review; using platform default for estimate' : 'User classified', b.market, b.category, b.type, b.acquisitionDate, b.settlementDate, b.costBasis, b.proceeds, b.fees, getRealizedNet(b), b.withholding, b.sourceReference, b.outcome, b.notes].map(quote));
    this.downloadTaxFile([headers.map(quote).join(','), ...rows.map(row => row.join(','))].join('\r\n'), `bettax_tax_transactions_${this.taxYear}.csv`, 'text/csv;charset=utf-8');
  }

  exportTaxReport(options = {}) {
    if (!TaxCalculator.isSupportedTaxYear(this.taxYear)) {
      this.showNotification(`Federal rules for ${this.taxYear} are not loaded, so no summary can be generated. The transaction CSV is still available.`);
      return;
    }
    const bets = this.getSelectedYearBets();
    const settled = bets.filter(isSettledForTax);
    const wagering = settled.filter(b => this.getBetBucket(b) === 'wagering');
    const contracts = settled.filter(b => this.getBetBucket(b) === 'prediction');
    const money = n => `$${(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const details = [
      ['Settled sportsbook entries', wagering.length],
      ['Sportsbook taxable wins in ledger', money(wagering.filter(b => b.outcome === 'won').reduce((n, b) => n + Math.max(0, getRealizedNet(b)), 0))],
      ['Sportsbook losing stakes in ledger', money(wagering.filter(b => b.outcome === 'lost').reduce((n, b) => n + (Number(b.costBasis) || 0), 0))],
      ['W-2G withholding recorded', money(wagering.reduce((n, b) => n + (Number(b.withholding) || 0), 0))],
      ['Settled prediction-contract entries', contracts.length],
      ['Prediction contract net P&L', money(contracts.reduce((n, b) => n + getRealizedNet(b), 0))],
      ['Total net profit across settled activity', money(settled.reduce((n, b) => n + getRealizedNet(b), 0))],
      ['Entries still marked for treatment review', bets.filter(b => b.taxTreatment === 'review').length],
      ['Entries missing a source reference', bets.filter(b => !b.sourceReference).length],
      ['Prediction entries missing acquisition or settlement date', contracts.filter(b => !b.acquisitionDate || !b.settlementDate).length]
    ];
    const statement = this.store.state.reconciliation[this.taxYear] || {};
    const compareValues = {
      sportsbookWins: ['Sportsbook taxable wins', wagering.filter(b => b.outcome === 'won').reduce((n, b) => n + Math.max(0, getRealizedNet(b)), 0)],
      sportsbookLosses: ['Sportsbook losing stakes', wagering.filter(b => b.outcome === 'lost').reduce((n, b) => n + (Number(b.costBasis) || 0), 0)],
      sportsbookWithholding: ['W-2G withholding', wagering.reduce((n, b) => n + (Number(b.withholding) || 0), 0)],
      contractProceeds: ['Contract proceeds', contracts.reduce((n, b) => n + (Number(b.proceeds) || 0), 0)],
      contractBasis: ['Contract basis + fees', contracts.reduce((n, b) => n + (Number(b.costBasis) || 0) + (Number(b.fees) || 0), 0)]
    };
    const reconciliationRows = Object.entries(compareValues).map(([key, [label, appAmount]]) => {
      const external = statement[key];
      const variance = external === undefined || external === '' ? 'Not entered' : money(appAmount - Number(external));
      return `<tr><td>${escapeTaxText(label)}</td><td>${money(appAmount)}</td><td>${external === undefined || external === '' ? 'Not entered' : money(external)}</td><td>${variance}</td></tr>`;
    }).join('');
    const annualAudit = TaxCalculator.calculateAnnualLedger(this.getYearProfile(Number(this.taxYear)), bets, Number(this.taxYear));
    details.push(['Capital loss carryforward in / out', `${money(this.getYearProfile(Number(this.taxYear)).capitalLossCarryforwardIn)} / ${money(annualAudit.capitalLossCarryforwardOut)}`]);
    if (annualAudit.lossCapImpact.applies) details.push([`Added federal tax from the ${Math.round(annualAudit.lossCapImpact.lawRate * 100)}% wagering-loss limit`, money(annualAudit.lossCapImpact.extraFederalTax)]);
    const auditSteps = annualAudit.combined.auditTrail.map(step => `<tr><td>${escapeTaxText(step.step)}</td><td>${escapeTaxText(step.formula)}</td><td>${escapeTaxText(JSON.stringify(step.inputs))}<br><strong>Result:</strong> ${escapeTaxText(JSON.stringify(step.result))}</td><td>${escapeTaxText((step.sourceIds || []).join(', '))}${step.limitation ? `<br>${escapeTaxText(step.limitation)}` : ''}</td></tr>`).join('');
    const auditEntries = annualAudit.auditRecords.map(record => `<tr><td>${escapeTaxText(record.id)}</td><td>${escapeTaxText(record.settlementDate)}</td><td>${escapeTaxText(record.platform)} · ${escapeTaxText(record.activityType)}</td><td>${escapeTaxText(record.selectedTreatment)} → ${escapeTaxText(record.appliedBucket)}</td><td>${money(record.proceeds)} − ${money(record.basis)} − ${money(record.fees)} = ${money(record.realizedNet)}</td><td>${escapeTaxText(record.sourceReference)}</td></tr>`).join('');
    const auditSection = `<h2>Auditable calculation trace</h2><p>Engine ${escapeTaxText(TAX_ENGINE_VERSION)} · TY ${escapeTaxText(this.taxYear)}. Ledger-derived annual estimates use the selected treatment; platform defaults and unmodeled assumptions are noted. State figures are simplified flat-rate proxies.</p><table><thead><tr><th>Step</th><th>Formula</th><th>Inputs and result</th><th>Source / limits</th></tr></thead><tbody>${auditSteps}</tbody></table><h3>Included transaction trace</h3><table><thead><tr><th>ID</th><th>Settlement</th><th>Platform / type</th><th>Selected → applied treatment</th><th>Realization arithmetic</th><th>Source reference</th></tr></thead><tbody>${auditEntries}</tbody></table>${annualAudit.warnings.length ? `<h3>Review warnings</h3><ul>${annualAudit.warnings.map(warning => `<li>${escapeTaxText(warning)}</li>`).join('')}</ul>` : ''}`;
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>BetTax ${this.taxYear} Tax Preparation Summary</title><style>body{font:15px/1.5 Arial,sans-serif;color:#172033;max-width:1000px;margin:40px auto;padding:0 24px}h1,h2{color:#123b35}table{border-collapse:collapse;width:100%;margin:12px 0 24px}td,th{padding:9px 12px;border:1px solid #d7dee8;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#eef3f6}.note{background:#fff5d6;padding:14px;border-left:4px solid #d79b00}small{color:#475569}</style><h1>BetTax ${this.taxYear} Tax Preparation Summary</h1><p>Prepared ${new Date().toLocaleDateString()} · ${settled.length} settled ledger entries</p><div class="note"><strong>For preparer review:</strong> This is a record summary, not a tax return or filing-ready tax determination. Prediction-contract treatment is estimated from the selected ledger classification. Confirm classification and reporting with a qualified tax professional.</div><h2>Activity summary</h2><table><thead><tr><th>Measure</th><th>Ledger total</th></tr></thead><tbody>${details.map(([label, value]) => `<tr><td>${escapeTaxText(label)}</td><td>${escapeTaxText(value)}</td></tr>`).join('')}</tbody></table><h2>Statement reconciliation</h2><table><thead><tr><th>Measure</th><th>App</th><th>Platform statement</th><th>Difference</th></tr></thead><tbody>${reconciliationRows}</tbody></table>${auditSection}<h2>Calculation limits and records checklist</h2><ul><li>Federal values use published tax-year tables for ${describeSupportedYears()}. Tax figures are estimates, not filing amounts.</li><li>State rates and taxability are simplified proxies; state/local brackets, residency and sourcing, credits, conformity, and special rules require separate review.</li><li>Prediction contracts are modeled with short/long-term netting, the $3,000 ($1,500 MFS) capital-loss limit, carryforward between ledger years, NIIT, and an optional §&nbsp;1256 60/40 election. Whether a contract is a capital asset, its holding period, §&nbsp;1256 eligibility, digital-asset treatment, and adjusted basis still require professional review.</li><li>Attach or retain original platform statements and wallet transaction records; BetTax stores only the reference text entered in the ledger.</li><li>Transaction-level cost basis, proceeds, fees, dates, treatment choices, and notes are available in the companion CSV export.</li></ul><p><small>Generated by BetTax prototype. Review all totals against original platform statements before filing.</small></p></html>`;
    const filename = `bettax_tax_summary_${this.taxYear}.html`;
    if (options && options.share) {
      this.shareTaxFile(html, filename, 'text/html', `BetTax ${this.taxYear} Year-end Summary`);
    } else {
      this.downloadTaxFile(html, filename, 'text/html;charset=utf-8');
    }
  }

  async shareTaxFile(content, fileName, mimeType, title = 'BetTax Export') {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File !== 'undefined') {
        const file = new File([content], fileName, { type: mimeType });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({ title, files: [file] });
          return;
        }
      }
    } catch (error) {
      if (error && error.name === 'AbortError') return;
    }
    this.downloadTaxFile(content, fileName, `${mimeType};charset=utf-8`);
    this.showNotification(`Downloaded ${fileName} (device share sheet unavailable).`);
  }

  downloadTaxFile(content, fileName, mimeType) {
    const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.position = 'fixed';
    link.style.left = '-9999px';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    // Let browser download managers finish consuming the blob URL first.
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  showNotification(msg) {
    const banner = document.getElementById('toastNotification');
    if (!banner) return;
    banner.textContent = msg;
    banner.classList.remove('opacity-0', 'translate-y-4');
    banner.classList.add('opacity-100', 'translate-y-0');
    clearTimeout(this.toastTimer); // a newer message must not be hidden by an older message's timer
    this.toastTimer = setTimeout(() => {
      banner.classList.remove('opacity-100', 'translate-y-0');
      banner.classList.add('opacity-0', 'translate-y-4');
    }, 3200);
  }

  /** Redraw everything. A failure shows the error panel instead of leaving a half-drawn page. */
  render() {
    try {
      this.renderCore();
    } catch (error) {
      this.reportError(error, 'render');
    }
  }

  renderCore() {
    this.renderSecurityState();
    if (this.store.isLocked) return;
    const { profile, autoSyncWinnings } = this.store.state;
    this.renderTaxYearOptions();
    // Fail closed without crashing: a year with no federal rules shows $0 estimates and a notice
    // instead of reusing another year's tables (or throwing and blanking the whole app).
    const requestedYear = this.getRequestedTaxYear();
    const yearSupported = TaxCalculator.isSupportedTaxYear(requestedYear);
    const taxYear = yearSupported ? requestedYear : TaxCalculator.getLatestSupportedTaxYear();
    const bets = yearSupported ? this.getSelectedYearBets() : [];
    const calcProfile = autoSyncWinnings && yearSupported ? this.getYearProfile(taxYear) : profile;
    const ledgerCalculation = autoSyncWinnings ? TaxCalculator.calculateAnnualLedger(calcProfile, bets, taxYear) : null;
    const isPrediction = b => this.getBetBucket(b) === 'prediction';
    const settled = bets.filter(isSettledForTax);
    const predictionBets = settled.filter(isPrediction);
    const sum = (rows, fn) => rows.reduce((total, b) => total + fn(b), 0);
    const isPredictionScenario = ['kalshi_pro', 'polymarket_trader'].includes(this.store.state.activeScenario);
    const wageringWins = autoSyncWinnings ? ledgerCalculation.totals.gamblingWinnings : isPredictionScenario ? 0 : profile.gamblingWinnings;
    const wageringLosses = autoSyncWinnings ? ledgerCalculation.totals.gamblingLosses : isPredictionScenario ? 0 : profile.gamblingLosses;
    const withholding = autoSyncWinnings ? ledgerCalculation.totals.federalWithholding : isPredictionScenario ? 0 : profile.federalWithholding;
    const predictionNet = autoSyncWinnings
      ? ledgerCalculation.totals.predictionNetGain
      : isPredictionScenario ? profile.gamblingWinnings - profile.gamblingLosses
        : sum(predictionBets, getRealizedNet);
    const predictionSummary = autoSyncWinnings ? ledgerCalculation.totals : { shortTermNet: predictionNet, longTermNet: 0, section1256Net: 0, totalNet: predictionNet };
    const wagerProfile = { ...calcProfile, taxYear, gamblingWinnings: wageringWins, gamblingLosses: wageringLosses, federalWithholding: withholding, capitalLossCarryforwardIn: 0 };
    const combinedProfile = { ...calcProfile, taxYear, gamblingWinnings: wageringWins, gamblingLosses: wageringLosses, federalWithholding: withholding, predictionNetGain: predictionNet, predictionSummary };
    const wagerCalc = TaxCalculator.calculate(wagerProfile);
    const predictionCalc = TaxCalculator.calculatePredictionContracts({ ...calcProfile, taxYear }, predictionSummary);
    const combinedCalc = TaxCalculator.calculate(combinedProfile);
    const calc = this.dashboardBucket === 'wagering' ? wagerCalc : this.dashboardBucket === 'prediction' ? predictionCalc : combinedCalc;
    if (ledgerCalculation) {
      const ledgerTrace = this.dashboardBucket === 'wagering' ? ledgerCalculation.wagering.auditTrail[0]
        : this.dashboardBucket === 'prediction' ? ledgerCalculation.prediction.auditTrail[0]
          : ledgerCalculation.combined.auditTrail[0];
      calc.auditTrail.unshift(ledgerTrace);
      calc.auditRecords = ledgerCalculation.auditRecords;
      calc.warnings = [...ledgerCalculation.warnings];
    }
    this.lastRender = { taxYear, requestedYear, yearSupported, calc, wagerCalc, predictionCalc, combinedCalc, calcProfile, wageringWins, wageringLosses };
    const statusNames = { single: 'single', mfj: 'married filing jointly', hoh: 'head of household', mfs: 'married filing separately' };
    const hint = document.getElementById('standardDeductionHint');
    if (hint) hint.textContent = `$${Math.round(combinedCalc.standardDeduction).toLocaleString()} for ${statusNames[profile.filingStatus] || 'your filing status'}, ${taxYear}`;
    this.renderTaxYearNotice(requestedYear, yearSupported);
    this.renderLossCapNotice(combinedProfile, yearSupported, wageringLosses);
    this.renderYearOverview(autoSyncWinnings && yearSupported ? TaxCalculator.calculateMultiYearSummary(profile, this.store.state.bets, taxYear) : [], taxYear);
    this.renderBucketControls();
    this.renderBucketCardVisibility();
    this.renderSetupChecklist();
    this.renderYearEndReadiness();
    this.renderScenarioStatus();
    this.renderBucketMatrix({ wageringWins, wageringLosses, predictionNet, wagerCalc, predictionCalc });
    this.renderReconciliation();

    // Sync input fields with state
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el && document.activeElement !== el) el.value = val;
    };

    setVal('profileState', profile.state);
    setVal('profileFilingStatus', profile.filingStatus);
    setVal('profileOtherIncome', profile.otherIncome);
    // With auto-calculate on, show the selected year's ledger totals (read-only) instead of all-years sums.
    setVal('profileGamblingWinnings', autoSyncWinnings ? Math.round(wageringWins * 100) / 100 : profile.gamblingWinnings);
    setVal('profileGamblingLosses', autoSyncWinnings ? Math.round(wageringLosses * 100) / 100 : profile.gamblingLosses);
    setVal('profileFederalWithholding', autoSyncWinnings ? Math.round(withholding * 100) / 100 : profile.federalWithholding);
    ['profileGamblingWinnings', 'profileGamblingLosses', 'profileFederalWithholding'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.readOnly = Boolean(autoSyncWinnings);
      el.classList.toggle('opacity-60', Boolean(autoSyncWinnings));
      el.title = autoSyncWinnings ? `Calculated from your ${this.taxYear} ledger. Turn off auto-calculate to enter totals manually.` : '';
    });
    const autoCarryEl = document.getElementById('profileAutoCarryforward');
    if (autoCarryEl) autoCarryEl.checked = profile.autoCarryforward !== false;
    const repealEl = document.getElementById('profileAssumeLossCapRepeal');
    if (repealEl) repealEl.checked = Boolean(profile.assumeLossCapRepeal);
    setVal('profileItemizedDeductions', profile.otherItemizedDeductions);
    setVal('profileCapitalLossCarryforward', profile.capitalLossCarryforwardIn ?? 0);
    const sec1256El = document.getElementById('profileSection1256');
    if (sec1256El) sec1256El.checked = Boolean(profile.useSection1256ForRegulated);
    setVal('profileReserveStrategy', profile.reserveStrategy);

    const autoSyncEl = document.getElementById('autoSyncWinnings');
    if (autoSyncEl) autoSyncEl.checked = autoSyncWinnings;
    const profileReviewStatus = document.getElementById('profileReviewStatus');
    if (profileReviewStatus) profileReviewStatus.textContent = this.store.state.profileReviewed
      ? 'Profile marked reviewed. Editing any profile value will ask you to review it again.'
      : 'Review these details before relying on an estimate.';

    // Render KPI Cards
    this.renderKPICards(calc);

    // Render State Alert Note
    this.renderStateTaxAlert(calc);

    // Render Deduction Trap Alert
    this.renderTrapAlert(calc);

    // Render Detailed Tax Breakdown Table
    this.renderTaxSummaryTable(calc);

    // Render Quarterly 1040-ES Planner & Session Comparison
    this.renderQuarterlySchedule(calc, taxYear);
    this.renderSessionComparison(bets, taxYear, calcProfile);

    // Render Ledger
    this.renderLedgerTable();
    this.renderSetupChecklistEvents();

    // Render Integrations Cards
    this.renderIntegrationStatus();

    // Redraw Canvas Charts
    if (this.currentTab === 'dashboard') {
      this.drawCharts(calc);
    }
  }

  getBetBucket(bet) {
    return getBetBucketForRecord(bet);
  }

  getBetReviewIssues(bet) {
    const issues = [];
    const settled = bet.outcome === 'won' || bet.outcome === 'lost';
    if (bet.taxTreatment === 'review') issues.push('Choose a tax treatment');
    if (settled && !bet.settlementDate) issues.push('Add settlement date');
    if (settled && this.getBetBucket(bet) === 'prediction' && !bet.acquisitionDate) issues.push('Add acquisition date');
    if (settled && !String(bet.sourceReference || '').trim()) issues.push('Add statement or transaction reference');
    const w2g = TaxCalculator.getW2gExpectation(bet);
    if (w2g) {
      const recorded = Number(bet.withholding) || 0;
      if (w2g.withholdingRequired && recorded < w2g.expectedWithholding - 1) {
        issues.push(`Expected about $${Math.round(w2g.expectedWithholding).toLocaleString()} federal withholding (24%); ${recorded > 0 ? `$${Math.round(recorded).toLocaleString()}` : 'none'} recorded. Check your W-2G`);
      } else if (w2g.reportable && !bet.w2g && recorded <= 0) {
        issues.push(`Win meets the $${w2g.threshold.toLocaleString()} and ${W2G_RULES.wagerMultiple}x tests; you may have a W-2G. Check your statement`);
      }
    }
    if (settled) {
      const settledDate = DataIntegrationService.normalizeDate(bet.settlementDate || bet.date);
      const today = getLocalDateString();
      if (settledDate && settledDate > today) issues.push('Settlement date is in the future; verify it');
    }
    return issues;
  }

  openReviewQueue() {
    this.reviewOnly = true;
    this.ledgerBucket = 'all';
    this.filterPlatform = 'all';
    this.filterOutcome = 'all';
    this.searchQuery = '';
    ['ledgerPlatformFilter', 'ledgerOutcomeFilter', 'ledgerSearchInput'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = id === 'ledgerSearchInput' ? '' : 'all';
    });
    this.switchTab('ledger');
    this.renderLedgerTable();
    this.renderBucketControls();
  }

  renderSetupChecklist() {
    const container = document.getElementById('setupChecklistItems');
    const progress = document.getElementById('setupChecklistProgress');
    if (!container || !progress) return;
    const bets = this.store.state.bets;
    const yearBets = this.getSelectedYearBets();
    const needsReview = yearBets.filter(b => this.getBetReviewIssues(b).length > 0).length;
    const items = [
      { title: 'Activity in your ledger', detail: bets.length ? `${bets.length} entries are in the ledger. Review imported or demo records before use.` : 'Add or import records to begin.', complete: bets.length > 0, action: 'activity', actionText: bets.length ? 'Open ledger' : 'Add activity' },
      { title: 'Tax profile reviewed', detail: 'Confirm your state, filing status, income, and other assumptions.', complete: this.store.state.profileReviewed === true, action: 'profile', actionText: this.store.state.profileReviewed ? 'Review profile' : 'Review tax profile' },
      { title: 'Records checked', detail: needsReview ? `${needsReview} ${needsReview === 1 ? 'entry needs' : 'entries need'} attention in ${this.taxYear}.` : `No entries are currently flagged in ${this.taxYear}.`, complete: needsReview === 0, action: 'review', actionText: needsReview ? 'Review flagged entries' : 'Open ledger' }
    ];
    const completeCount = items.filter(item => item.complete).length;
    progress.textContent = `${completeCount} of ${items.length} steps complete`;
    if (completeCount < items.length) this.setupChecklistExpanded = true;
    else if (!this.setupChecklistPreviouslyComplete) this.setupChecklistExpanded = false;
    this.setupChecklistPreviouslyComplete = completeCount === items.length;
    const expanded = document.getElementById('setupChecklistExpanded');
    const compact = document.getElementById('setupChecklistCompactBtn');
    const collapse = document.getElementById('collapseSetupChecklistBtn');
    const card = document.getElementById('setupChecklistCard');
    if (expanded) expanded.classList.toggle('hidden', !this.setupChecklistExpanded);
    if (compact) {
      compact.textContent = `Setup: ${completeCount} of ${items.length} complete · View checklist →`;
      compact.classList.toggle('hidden', this.setupChecklistExpanded);
      compact.setAttribute('aria-expanded', String(this.setupChecklistExpanded));
    }
    if (collapse) collapse.classList.toggle('hidden', !this.setupChecklistExpanded || completeCount < items.length);
    if (card) card.classList.toggle('setup-checklist-collapsed', !this.setupChecklistExpanded);
    container.innerHTML = items.map(item => `<article class="rounded-xl border ${item.complete ? 'border-emerald-800/80 bg-emerald-950/20' : 'border-gray-700 bg-gray-950/40'} p-3 flex flex-col justify-between gap-3"><div class="flex items-start gap-2"><span class="text-sm ${item.complete ? 'text-emerald-300' : 'text-amber-300'}" aria-hidden="true">${item.complete ? '✓' : '○'}</span><div><h3 class="text-xs font-bold text-white">${escapeTaxText(item.title)}</h3><p class="text-xs text-gray-300 mt-1">${escapeTaxText(item.detail)}</p></div></div><button type="button" data-checklist-action="${item.action}" class="self-start text-xs font-semibold text-cyan-200 hover:text-white underline underline-offset-2">${escapeTaxText(item.actionText)} →</button></article>`).join('');
    this.renderSetupChecklistEvents();
  }

  renderScenarioStatus() {
    const badge = document.getElementById('activeScenarioBadge');
    if (!badge) return;
    const labels = {
      default: 'Standard Demo',
      casual: 'Casual Winner',
      trap: 'Standard Deduction Trap',
      ohio_trap: 'Ohio Estimate Demo',
      kalshi_pro: 'Kalshi Trader',
      polymarket_trader: 'Polymarket Trader',
      case_study_5: 'Case Study 5'
    };
    const scenario = this.store.state.activeScenario || 'custom';
    const isCustom = scenario === 'custom';
    badge.textContent = isCustom ? 'Custom activity' : `Demo in use · ${labels[scenario] || 'Scenario'}`;
    badge.className = `px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${isCustom ? 'bg-cyan-950 text-cyan-200 border-cyan-800' : 'bg-indigo-950 text-indigo-200 border-indigo-800'}`;
    badge.title = isCustom ? 'You have edited the demo or entered custom activity.' : `The ${labels[scenario] || 'selected'} demo scenario is currently loaded.`;
  }

  renderYearEndReadiness() {
    const container = document.getElementById('readinessChecklist');
    const summary = document.getElementById('readinessSummary');
    if (!container || !summary) return;
    const rows = this.getSelectedYearBets();
    const settled = rows.filter(b => b.outcome === 'won' || b.outcome === 'lost');
    const unclassified = rows.filter(b => b.taxTreatment === 'review');
    const missingSource = settled.filter(b => !String(b.sourceReference || '').trim());
    const missingDates = settled.filter(b => !b.settlementDate || (this.getBetBucket(b) === 'prediction' && !b.acquisitionDate));
    const wagering = settled.filter(b => this.getBetBucket(b) === 'wagering');
    const contracts = settled.filter(b => this.getBetBucket(b) === 'prediction');
    const statement = this.store.state.reconciliation[this.taxYear] || {};
    const applicableStatementKeys = [];
    if (wagering.length) applicableStatementKeys.push('sportsbookWins', 'sportsbookLosses', 'sportsbookWithholding');
    if (contracts.length) applicableStatementKeys.push('contractProceeds', 'contractBasis');
    const missingStatementCount = applicableStatementKeys.filter(key => statement[key] === undefined || statement[key] === '').length;
    const statementTotals = {
      sportsbookWins: wagering.filter(b => b.outcome === 'won').reduce((n, b) => n + Math.max(0, getRealizedNet(b)), 0),
      sportsbookLosses: wagering.filter(b => b.outcome === 'lost').reduce((n, b) => n + (Number(b.costBasis ?? b.stake) || 0), 0),
      sportsbookWithholding: wagering.reduce((n, b) => n + (Number(b.withholding) || 0), 0),
      contractProceeds: contracts.reduce((n, b) => n + (Number(b.proceeds) || 0), 0),
      contractBasis: contracts.reduce((n, b) => n + (Number(b.costBasis) || 0) + (Number(b.fees) || 0), 0)
    };
    const mismatchedStatementCount = applicableStatementKeys.filter(key => statement[key] !== undefined && statement[key] !== '' && Math.abs(statementTotals[key] - Number(statement[key])) >= 0.01).length;
    const checks = [
      { title: 'Activity for this tax year', detail: `${rows.length} total entries · ${settled.length} settled`, done: rows.length > 0, button: 'activity', label: 'Open ledger' },
      { title: 'Tax treatment selected', detail: unclassified.length ? `${unclassified.length} entries still use the platform default. Confirm the appropriate treatment.` : 'Every entry has a selected treatment.', done: unclassified.length === 0, button: 'review', label: 'Review classifications' },
      { title: 'Dates and source references', detail: `${missingDates.length} settled entries missing dates · ${missingSource.length} missing a source reference`, done: missingDates.length === 0 && missingSource.length === 0, button: 'review', label: 'Complete record details' },
      { title: 'Tax profile reviewed', detail: this.store.state.profileReviewed ? 'You marked the profile as reviewed.' : 'Confirm your personal and tax assumptions in Tax Profile.', done: this.store.state.profileReviewed === true, button: 'profile', label: 'Review tax profile' },
      { title: 'Platform totals compared', detail: !applicableStatementKeys.length ? 'No settled activity to compare yet.' : `${missingStatementCount} statement totals not entered · ${mismatchedStatementCount} differences remain`, done: applicableStatementKeys.length > 0 && missingStatementCount === 0 && mismatchedStatementCount === 0, button: 'reconcile', label: 'Compare statements' }
    ];
    const completed = checks.filter(item => item.done).length;
    summary.innerHTML = `<div class="flex flex-wrap items-center justify-between gap-3"><div><p class="text-sm font-bold text-white">${completed} of ${checks.length} preparation steps complete</p><p class="text-xs text-gray-300 mt-1">Selected tax year: ${escapeTaxText(this.taxYear)} · ${rows.length} ledger entries</p></div><span class="rounded-full px-3 py-1 text-xs font-semibold ${completed === checks.length ? 'bg-emerald-950 text-emerald-200 border border-emerald-800' : 'bg-amber-950 text-amber-200 border border-amber-800'}">${completed === checks.length ? 'Records checklist complete' : 'More review needed'}</span></div>`;
    container.innerHTML = checks.map(item => `<article class="rounded-xl border ${item.done ? 'border-emerald-800/80 bg-emerald-950/20' : 'border-gray-700 bg-gray-950/40'} p-4 flex items-start justify-between gap-3"><div class="flex gap-3"><span class="text-base ${item.done ? 'text-emerald-300' : 'text-amber-300'}" aria-hidden="true">${item.done ? '✓' : '!'}</span><div><h3 class="text-sm font-semibold text-white">${escapeTaxText(item.title)}</h3><p class="text-xs text-gray-300 mt-1">${escapeTaxText(item.detail)}</p></div></div><button type="button" data-readiness-action="${item.done && item.button === 'review' ? 'activity' : item.button}" class="shrink-0 text-xs font-semibold text-cyan-200 hover:text-white underline underline-offset-2">${escapeTaxText(item.done && item.button === 'review' ? 'View records' : item.label)} →</button></article>`).join('');
    const reviewBtn = document.getElementById('readinessReviewBtn');
    if (reviewBtn) {
      const count = rows.filter(b => this.getBetReviewIssues(b).length > 0).length;
      reviewBtn.textContent = count ? `Review ${count} flagged ${count === 1 ? 'record' : 'records'}` : 'Open ledger';
      reviewBtn.disabled = count === 0;
      reviewBtn.classList.toggle('opacity-50', count === 0);
    }
    const hasRows = rows.length > 0;
    ['readinessCsvBtn', 'readinessReportBtn'].forEach(id => {
      const button = document.getElementById(id);
      if (button) button.disabled = !hasRows;
    });
    container.onclick = e => {
      const button = e.target.closest('[data-readiness-action]');
      if (!button) return;
      const action = button.dataset.readinessAction;
      if (action === 'review') this.openReviewQueue();
      else if (action === 'profile') this.switchTab('calculator');
      else if (action === 'reconcile') {
        this.switchTab('ledger');
        document.getElementById('reconciliationPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else this.switchTab('ledger');
    };
  }

  renderSetupChecklistEvents() {
    const container = document.getElementById('setupChecklistItems');
    if (!container) return;
    container.onclick = e => {
      const button = e.target.closest('[data-checklist-action]');
      if (!button) return;
      const action = button.dataset.checklistAction;
      if (action === 'profile') this.switchTab('calculator');
      else if (action === 'review') this.openReviewQueue();
      else if (action === 'yearend') this.switchTab('readiness');
      else if (button.textContent.includes('Add activity')) document.getElementById('openAddBetModalBtn')?.click();
      else this.switchTab('ledger');
    };
  }

  getBetTaxYear(bet) {
    const date = bet.settlementDate || bet.acquisitionDate || bet.date || '';
    const match = String(date).match(/\b(19|20)\d{2}\b/);
    return match ? match[0] : '';
  }

  getRequestedTaxYear() {
    return this.taxYear === 'all' ? new Date().getFullYear() : Number(this.taxYear);
  }

  /** A tax year the engine can actually calculate. Never throws; falls back to the latest supported year. */
  getCalculationTaxYear() {
    const requested = this.getRequestedTaxYear();
    return TaxCalculator.isSupportedTaxYear(requested) ? requested : TaxCalculator.getLatestSupportedTaxYear();
  }

  /** Profile for one tax year, with the capital-loss carryforward chained from earlier ledger years. */
  getYearProfile(taxYear = this.getCalculationTaxYear()) {
    const profile = this.store.state.profile;
    if (!this.store.state.autoSyncWinnings) return profile;
    const chain = TaxCalculator.calculateCarryforwardChain(profile, this.store.state.bets, taxYear);
    const entry = chain.byYear[Number(taxYear)];
    return entry ? { ...profile, capitalLossCarryforwardIn: entry.carryIn } : profile;
  }

  /** The same calculation the dashboard is showing, so buttons and cards never disagree with it. */
  getActiveCalc() {
    if (this.lastRender && this.lastRender.calc) return this.lastRender.calc;
    return TaxCalculator.calculate({ ...this.getYearProfile(), taxYear: this.getCalculationTaxYear() });
  }

  getSelectedYearBets() {
    return this.store.state.bets.filter(b => this.taxYear === 'all' || this.getBetTaxYear(b) === this.taxYear);
  }

  renderTaxYearOptions() {
    const select = document.getElementById('taxYearFilter');
    if (!select) return;
    const years = [...new Set(this.store.state.bets.map(b => this.getBetTaxYear(b)).filter(Boolean))].sort((a, b) => b.localeCompare(a));
    if (this.taxYear === 'all' || !years.includes(this.taxYear)) this.taxYear = years[0] || String(TaxCalculator.isSupportedTaxYear(new Date().getFullYear()) ? new Date().getFullYear() : TaxCalculator.getLatestSupportedTaxYear());
    const label = year => `${year}${TaxCalculator.isSupportedTaxYear(year) ? '' : ' · no tax rules yet'}`;
    select.innerHTML = years.map(year => `<option value="${year}">${label(year)}</option>`).join('') || `<option value="${this.taxYear}">${label(this.taxYear)}</option>`;
    select.value = this.taxYear;
    const csvButton = document.getElementById('exportCsvBtn');
    const reportButton = document.getElementById('exportReportBtn');
    [csvButton, reportButton].forEach(button => { if (button) button.disabled = this.taxYear === 'all'; });
    const readinessYear = document.getElementById('readinessTaxYear');
    if (readinessYear) {
      readinessYear.innerHTML = select.innerHTML;
      readinessYear.value = this.taxYear;
    }
  }

  renderReconciliation() {
    const panel = document.getElementById('reconciliationPanel');
    if (!panel) return;
    if (this.taxYear === 'all') {
      panel.innerHTML = '<p class="text-xs text-gray-300">Choose one tax year above to reconcile against annual platform statements.</p>';
      return;
    }
    const rows = this.getSelectedYearBets().filter(isSettledForTax);
    const totals = {
      sportsbookWins: rows.filter(b => this.getBetBucket(b) === 'wagering' && b.outcome === 'won').reduce((n, b) => n + Math.max(0, getRealizedNet(b)), 0),
      sportsbookLosses: rows.filter(b => this.getBetBucket(b) === 'wagering' && b.outcome === 'lost').reduce((n, b) => n + (Number(b.costBasis ?? b.stake) || 0), 0),
      sportsbookWithholding: rows.filter(b => this.getBetBucket(b) === 'wagering').reduce((n, b) => n + (Number(b.withholding) || 0), 0),
      contractProceeds: rows.filter(b => this.getBetBucket(b) === 'prediction').reduce((n, b) => n + (Number(b.proceeds) || 0), 0),
      contractBasis: rows.filter(b => this.getBetBucket(b) === 'prediction').reduce((n, b) => n + (Number(b.costBasis) || 0) + (Number(b.fees) || 0), 0)
    };
    const labels = {};
    if (rows.some(b => this.getBetBucket(b) === 'wagering')) {
      Object.assign(labels, { sportsbookWins: 'Sportsbook taxable wins', sportsbookLosses: 'Sportsbook losing stakes', sportsbookWithholding: 'W-2G withholding' });
    }
    if (rows.some(b => this.getBetBucket(b) === 'prediction')) {
      Object.assign(labels, { contractProceeds: 'Contract proceeds', contractBasis: 'Contract basis + fees' });
    }
    if (!Object.keys(labels).length) {
      panel.innerHTML = '<p class="text-xs text-gray-300">No settled activity for this year to compare with statements yet.</p>';
      return;
    }
    const supplied = this.store.state.reconciliation[this.taxYear] || {};
    panel.innerHTML = Object.entries(labels).map(([key, label]) => {
      const appAmount = totals[key];
      const entered = supplied[key];
      const variance = entered === undefined || entered === '' ? null : appAmount - Number(entered);
      const result = variance === null ? 'Awaiting statement total' : Math.abs(variance) < 0.01 ? 'Matched' : `${variance > 0 ? '+' : '−'}$${Math.abs(variance).toFixed(2)} difference`;
      const resultClass = variance === null ? 'text-gray-300' : Math.abs(variance) < 0.01 ? 'text-emerald-300' : 'text-amber-300';
      return `<div class="grid grid-cols-1 sm:grid-cols-[1.3fr_0.8fr_1fr_1.2fr] gap-2 items-center py-2 border-b border-gray-800/80 text-xs"><span class="text-gray-200">${label}</span><span class="font-mono text-gray-100">App $${appAmount.toFixed(2)}</span><input data-reconcile-key="${key}" type="number" step="0.01" value="${escapeTaxText(entered ?? '')}" placeholder="Statement total" class="bg-gray-950 border border-gray-700 rounded-lg px-2 py-1.5 text-gray-100 font-mono" aria-label="${label} from statement"><span class="${resultClass}">${result}</span></div>`;
    }).join('');
  }

  setBetTaxTreatment(id, value) {
    if (!['review', 'wagering', 'capital'].includes(value)) return;
    this.store.updateBet(id, { taxTreatment: value });
  }

  setRegimeView(bucket) {
    if (bucket === 'unified') bucket = 'combined';
    if (!['combined', 'wagering', 'prediction'].includes(bucket)) return;
    this.dashboardBucket = bucket;
    this.render();
  }

  setLedgerRegime(bucket) {
    if (!['all', 'wagering', 'prediction'].includes(bucket)) return;
    this.reviewOnly = false;
    this.ledgerBucket = bucket;
    this.renderLedgerTable();
    this.renderBucketControls();
  }

  renderBucketControls() {
    const dashboardIds = { combined: 'regimeBtnUnified', wagering: 'regimeBtnWagering', prediction: 'regimeBtnPrediction' };
    const activeBucketStyles = {
      combined: 'bg-emerald-700 text-white border border-emerald-300 shadow-[0_0_0_1px_rgba(52,211,153,0.22)]',
      wagering: 'bg-amber-900 text-amber-100 border border-amber-300 shadow-[0_0_0_1px_rgba(252,211,77,0.18)]',
      prediction: 'bg-purple-900 text-purple-100 border border-purple-300 shadow-[0_0_0_1px_rgba(216,180,254,0.18)]'
    };
    Object.entries(dashboardIds).forEach(([bucket, id]) => {
      const button = document.getElementById(id);
      if (button) button.className = `px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer border ${this.dashboardBucket === bucket ? activeBucketStyles[bucket] : 'border-transparent text-gray-300 hover:bg-gray-800 hover:text-white'}`;
    });
    const badge = document.getElementById('regimeScopeBadge');
    if (badge) badge.innerHTML = `<span>Viewing: <strong>${({ combined: 'Combined Portfolio', wagering: 'Sportsbooks · IRC § 165(d)', prediction: 'Prediction Contracts · 1099-B / 8949' })[this.dashboardBucket]}</strong></span>`;
    const ledgerIds = { all: 'ledgerRegimeBtnAll', wagering: 'ledgerRegimeBtnWagering', prediction: 'ledgerRegimeBtnPrediction' };
    const ledgerActiveStyles = { all: activeBucketStyles.combined, wagering: activeBucketStyles.wagering, prediction: activeBucketStyles.prediction };
    Object.entries(ledgerIds).forEach(([bucket, id]) => {
      const button = document.getElementById(id);
      if (button) button.className = `px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer border ${this.ledgerBucket === bucket ? ledgerActiveStyles[bucket] : 'border-transparent text-gray-300 hover:bg-gray-800 hover:text-white'}`;
    });
  }

  renderBucketCardVisibility() {
    const wageringCard = document.getElementById('wageringBucketCard');
    const predictionCard = document.getElementById('predictionBucketCard');
    const advantageBanner = document.getElementById('predictionNettingAdvantageBanner');
    if (wageringCard) wageringCard.classList.toggle('hidden', this.dashboardBucket === 'prediction');
    if (predictionCard) predictionCard.classList.toggle('hidden', this.dashboardBucket === 'wagering');
    if (advantageBanner) advantageBanner.classList.toggle('hidden', this.dashboardBucket === 'wagering');
  }

  renderBucketMatrix({ wageringWins, wageringLosses, predictionNet, wagerCalc, predictionCalc }) {
    const money = n => `$${Math.round(n).toLocaleString()}`;
    const values = {
      matrixWageringWins: wageringWins,
      matrixWageringLosses: wageringLosses,
      matrixWageringNet: wageringWins - wageringLosses,
      matrixWageringTax: wagerCalc.totalGamblingTax,
      matrixWageringSafe: wagerCalc.safeToSpendBalance,
      matrixPredictionWins: Math.max(0, predictionNet),
      matrixPredictionLosses: Math.max(0, -predictionNet),
      matrixPredictionNet: predictionNet,
      matrixPredictionTax: predictionCalc.totalGamblingTax,
      matrixPredictionSafe: Math.max(0, predictionNet - predictionCalc.totalGamblingTax)
    };
    Object.entries(values).forEach(([id, value]) => { const el = document.getElementById(id); if (el) el.textContent = money(value); });
    const capitalNote = document.getElementById('matrixPredictionCapitalNote');
    if (capitalNote && predictionCalc?.predictionBreakdown) {
      const b = predictionCalc.predictionBreakdown;
      const parts = [];
      if (b.longTermNet > 0) parts.push(`LT Gain: $${Math.round(b.longTermNet).toLocaleString()} (LTCG)`);
      if (b.shortTermNet > 0) parts.push(`ST Gain: $${Math.round(b.shortTermNet).toLocaleString()}`);
      if (b.niitTax > 0) parts.push(`NIIT: $${Math.round(b.niitTax).toLocaleString()}`);
      if (b.capitalLossOrdinaryOffset > 0) parts.push(`Ordinary offset: -$${Math.round(b.capitalLossOrdinaryOffset).toLocaleString()}`);
      if (b.capitalLossCarryforwardOut > 0) parts.push(`Carryforward: $${Math.round(b.capitalLossCarryforwardOut).toLocaleString()}`);
      capitalNote.textContent = parts.length ? parts.join(' · ') : 'Short-term / long-term rates, $3k loss limit & optional § 1256 modeled.';
    }
  }

  renderQuarterlySchedule(calc, taxYear) {
    const container = document.getElementById('quarterlyScheduleGrid');
    if (!container) return;
    const schedule = TaxCalculator.calculateQuarterlySchedule(calc, taxYear);
    const money = n => `$${Math.round(n).toLocaleString()}`;
    container.innerHTML = schedule.map(item => `
      <div class="rounded-xl border ${item.shortfall <= 0 ? 'border-emerald-700/60 bg-emerald-950/20' : 'border-gray-800 bg-gray-950/60'} p-3 space-y-1">
        <div class="flex items-center justify-between text-xs">
          <span class="font-bold text-white">${item.quarter} · ${item.label}</span>
          <span class="text-[11px] font-mono ${item.shortfall <= 0 ? 'text-emerald-300' : 'text-amber-300'}">${item.shortfall <= 0 ? 'Covered' : 'Unfunded'}</span>
        </div>
        <div class="text-[11px] text-gray-400">Due: <span class="text-gray-200 font-mono">${item.dueDate}</span></div>
        <div class="flex justify-between text-xs pt-1 border-t border-gray-800/80">
          <span class="text-gray-400">Est. 1040-ES:</span>
          <span class="font-mono font-bold text-gray-100">${money(item.installment)}</span>
        </div>
      </div>
    `).join('');
  }

  renderSessionComparison(bets, taxYear, profile) {
    const container = document.getElementById('sessionComparisonContent');
    const card = document.getElementById('sessionComparisonCard');
    if (!container || !card) return;
    if (this.dashboardBucket === 'prediction') {
      card.classList.add('hidden');
      return;
    }
    const comp = TaxCalculator.calculateSessionComparison(bets, taxYear, profile);
    if (comp.ticketWins === 0 && comp.ticketLosses === 0) {
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');
    const money = n => `$${Math.round(n).toLocaleString()}`;
    container.innerHTML = `
      <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div class="rounded-xl bg-gray-950/70 border border-gray-800 p-3 space-y-1">
          <div class="font-bold text-amber-300">Ticket-by-Ticket (Current Default)</div>
          <div class="flex justify-between text-gray-300"><span>Gross Wins:</span><span class="font-mono text-emerald-300">${money(comp.ticketWins)}</span></div>
          <div class="flex justify-between text-gray-300"><span>Gross Losses:</span><span class="font-mono text-red-300">${money(comp.ticketLosses)}</span></div>
          <div class="flex justify-between font-bold border-t border-gray-800 pt-1"><span>Est. Tax:</span><span class="font-mono text-amber-300">${money(comp.ticketTax)}</span></div>
        </div>
        <div class="rounded-xl bg-gray-950/70 border border-gray-800 p-3 space-y-1">
          <div class="font-bold text-cyan-300">Illustrative Daily Sessions (${comp.sessionCount})</div>
          <div class="flex justify-between text-gray-300"><span>Session Wins:</span><span class="font-mono text-emerald-300">${money(comp.sessionWins)}</span></div>
          <div class="flex justify-between text-gray-300"><span>Session Losses:</span><span class="font-mono text-red-300">${money(comp.sessionLosses)}</span></div>
          <div class="flex justify-between font-bold border-t border-gray-800 pt-1"><span>Est. Tax:</span><span class="font-mono text-cyan-300">${money(comp.sessionTax)}</span></div>
        </div>
        <div class="rounded-xl bg-gray-950/70 border border-gray-800 p-3 flex flex-col justify-between">
          <div>
            <div class="font-bold text-gray-200">Illustrative Difference</div>
            <p class="text-[11px] text-gray-400 mt-1">Daily netting by venue reduces AGI inflation if session treatment applies.</p>
          </div>
          <div class="text-base font-extrabold font-mono ${comp.estimatedDifference > 0 ? 'text-emerald-400' : 'text-gray-200'} mt-2">
            ${comp.estimatedDifference > 0 ? `-${money(comp.estimatedDifference)} tax` : '$0 difference'}
          </div>
        </div>
      </div>
    `;
  }

  renderKPICards(calc) {
    // 1. Tax Reserve Card
    const targetReserveEl = document.getElementById('kpiTargetReserve');
    const currentVaultEl = document.getElementById('kpiCurrentVault');
    const reserveStatusBadge = document.getElementById('kpiReserveBadge');
    const reserveBar = document.getElementById('kpiReserveBar');

    if (targetReserveEl) targetReserveEl.textContent = `$${Math.round(calc.targetTaxReserve).toLocaleString()}`;
    if (currentVaultEl) currentVaultEl.textContent = `$${Math.round(calc.currentVault).toLocaleString()}`;

    if (reserveBar) {
      const pct = Math.min(100, Math.max(0, Math.round(calc.reserveCoverageRatio)));
      reserveBar.style.width = `${pct}%`;
      if (pct >= 100) {
        reserveBar.className = 'h-2 rounded-full bg-emerald-500';
      } else if (pct >= 70) {
        reserveBar.className = 'h-2 rounded-full bg-amber-500';
      } else {
        reserveBar.className = 'h-2 rounded-full bg-red-500';
      }
    }

    if (reserveStatusBadge) {
      if (calc.targetTaxReserve <= 0) {
        reserveStatusBadge.className = 'text-xs font-semibold px-2 py-0.5 rounded bg-emerald-900/60 text-emerald-300 border border-emerald-700/50';
        reserveStatusBadge.textContent = '🛡️ Zero Tax Owed';
      } else if (calc.currentVault >= calc.targetTaxReserve) {
        const surplus = calc.currentVault - calc.targetTaxReserve;
        reserveStatusBadge.className = 'text-xs font-semibold px-2 py-0.5 rounded bg-emerald-900/60 text-emerald-300 border border-emerald-700/50';
        reserveStatusBadge.textContent = surplus > 0 ? `🛡️ 100% Protected (+$${Math.round(surplus).toLocaleString()} surplus)` : '🛡️ 100% Protected';
      } else {
        const deficit = calc.targetTaxReserve - calc.currentVault;
        reserveStatusBadge.className = 'text-xs font-semibold px-2 py-0.5 rounded bg-red-900/60 text-red-300 border border-red-700/50';
        reserveStatusBadge.textContent = `⚠️ Underfunded by $${Math.round(deficit).toLocaleString()}`;
      }
    }

    // 2. Safe-to-Spend Balance
    const safeSpendEl = document.getElementById('kpiSafeToSpend');
    const netProfitSubtext = document.getElementById('kpiNetProfitSubtext');
    if (safeSpendEl) safeSpendEl.textContent = `$${Math.round(calc.safeToSpendBalance).toLocaleString()}`;
    if (netProfitSubtext) {
      netProfitSubtext.textContent = `Activity P&L: $${Math.round(calc.netGamblingProfit).toLocaleString()} | Estimated tax: $${Math.round(calc.totalGamblingTax).toLocaleString()}`;
    }
    const vaultFundingNote = document.getElementById('kpiVaultFundingNote');
    if (vaultFundingNote) {
      const vault = Math.max(0, calc.currentVault || 0);
      const target = Math.max(0, calc.targetTaxReserve || 0);
      const percent = target > 0 ? Math.min(100, Math.round((vault / target) * 100)) : 100;
      const shortfall = Math.max(0, target - vault);
      vaultFundingNote.textContent = target > 0
        ? `In vault: $${Math.round(vault).toLocaleString()} of $${Math.round(target).toLocaleString()} target (${percent}%).${shortfall > 0 ? ` $${Math.round(shortfall).toLocaleString()} still to set aside.` : ' Target is fully funded.'}`
        : `In vault: $${Math.round(vault).toLocaleString()}. No tax reserve is currently needed for this estimate.`;
    }

    // 3. Total Estimated Tax Liability
    const totalTaxEl = document.getElementById('kpiTotalTax');
    const fedStateSplitEl = document.getElementById('kpiFedStateSplit');
    if (totalTaxEl) totalTaxEl.textContent = `$${Math.round(calc.totalGamblingTax).toLocaleString()}`;
    if (fedStateSplitEl) {
      fedStateSplitEl.textContent = `Fed: $${Math.round(calc.incrementalFederalTax).toLocaleString()} | ${calc.stateInfo.name}: $${Math.round(calc.incrementalStateTax).toLocaleString()}`;
    }

    // 4. April 15 Net Balance (Pre-withholding vs Owed)
    const netDueEl = document.getElementById('kpiNetTaxDue');
    const withholdingSubtext = document.getElementById('kpiWithholdingSubtext');
    if (netDueEl) {
      if (calc.netTaxDueAtFiling > 0) {
        netDueEl.textContent = `$${Math.round(calc.netTaxDueAtFiling).toLocaleString()} Due`;
        netDueEl.className = 'text-2xl font-bold text-amber-400';
      } else if (calc.netTaxDueAtFiling < 0) {
        netDueEl.textContent = `$${Math.abs(Math.round(calc.netTaxDueAtFiling)).toLocaleString()} Refund`;
        netDueEl.className = 'text-2xl font-bold text-emerald-400';
      } else {
        netDueEl.textContent = '$0 Even';
        netDueEl.className = 'text-2xl font-bold text-gray-200';
      }
    }
    if (withholdingSubtext) {
      withholdingSubtext.textContent = `Tax already paid (withholding): $${Math.round(calc.federalWithholding).toLocaleString()}`;
    }
  }

  renderTaxYearNotice(requestedYear, supported) {
    const el = document.getElementById('taxYearNotice');
    if (!el) return;
    if (supported) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.className = 'p-3 rounded-lg border border-red-800 bg-red-950/40 text-red-200 text-xs';
    el.setAttribute('role', 'alert');
    el.innerHTML = `<strong>No federal tax rules are loaded for ${escapeTaxText(requestedYear)}.</strong> Records for that year are still listed in the ledger, but estimates show $0 instead of reusing another year&rsquo;s tables. Supported years: ${escapeTaxText(TaxCalculator.getSupportedTaxYears().join(', '))}.`;
  }

  renderLossCapNotice(combinedProfile, supported, wageringLosses) {
    const el = document.getElementById('lossCapNotice');
    if (!el) return;
    const hide = () => { el.classList.add('hidden'); el.innerHTML = ''; };
    if (!supported || this.dashboardBucket === 'prediction' || !(wageringLosses > 0)) return hide();
    const impact = TaxCalculator.calculateLossCapImpact(combinedProfile);
    if (!impact.applies) return hide();
    const pct = Math.round(impact.lawRate * 100);
    const money = n => `$${Math.round(n).toLocaleString()}`;
    if (combinedProfile.assumeLossCapRepeal) {
      el.className = 'p-3 rounded-lg border border-amber-600/60 bg-amber-950/40 text-amber-200 text-xs';
      el.innerHTML = `<strong>What-if is on:</strong> this ${impact.taxYear} estimate assumes a restored 100% wagering-loss deduction. That is a proposal, not current law (current law: ${pct}%). The ${pct}% limit would add about ${money(impact.extraFederalTax)} of federal tax to this activity.`;
    } else if (impact.extraFederalTax >= 1) {
      el.className = 'p-3 rounded-lg border border-amber-800 bg-amber-950/30 text-amber-200 text-xs';
      el.innerHTML = `<strong>${impact.taxYear} wagering-loss limit (${pct}%):</strong> adds about ${money(impact.extraFederalTax)} of federal tax versus deducting 100% of losses, because ${money(impact.lostDeduction)} of losses is no longer deductible. Proposals to restore 100% are pending but are not law; this estimate follows current law. You can compare a repeal in Tax Profile.`;
    } else return hide();
    el.classList.remove('hidden');
  }

  renderYearOverview(summary, selectedYear) {
    const card = document.getElementById('yearOverviewCard');
    const body = document.getElementById('yearOverviewBody');
    if (!card || !body) return;
    if (!summary || summary.length < 2) { card.classList.add('hidden'); body.innerHTML = ''; return; }
    card.classList.remove('hidden');
    const money = n => `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString()}`;
    const tone = n => (n > 0 ? 'text-emerald-300' : n < 0 ? 'text-red-300' : 'text-gray-300');
    const maxTax = Math.max(1, ...summary.map(r => Math.abs(r.estimatedTax)));
    body.innerHTML = [...summary].reverse().map(r => {
      const selected = r.taxYear === Number(selectedYear);
      const width = Math.max(2, Math.round((Math.abs(r.estimatedTax) / maxTax) * 100));
      return `<tr data-year-row="${r.taxYear}" tabindex="0" role="button" aria-label="View tax year ${r.taxYear}" class="cursor-pointer border-b border-gray-800/80 hover:bg-gray-800/40 ${selected ? 'bg-indigo-950/40' : ''}">
        <td class="py-2 pr-3 font-bold ${selected ? 'text-indigo-200' : 'text-gray-100'}">${r.taxYear}${selected ? ' ●' : ''}<span class="block text-[10px] font-normal text-gray-400">${r.recordCount} settled${r.reviewCount ? ` · ${r.reviewCount} to review` : ''}</span></td>
        <td class="py-2 pr-3 text-right font-mono ${tone(r.wageringNet)}">${money(r.wageringNet)}</td>
        <td class="py-2 pr-3 text-right font-mono ${tone(r.predictionNet)}">${money(r.predictionNet)}</td>
        <td class="py-2 pr-3 text-right font-mono text-gray-200">${money(r.withholding)}</td>
        <td class="py-2 pr-3 min-w-[110px]"><span class="font-mono text-gray-100">${money(r.estimatedTax)}</span><span class="block h-1.5 rounded-full bg-gray-800 mt-1"><span class="block h-1.5 rounded-full ${r.estimatedTax < 0 ? 'bg-emerald-500' : 'bg-amber-500'}" style="width:${width}%"></span></span></td>
        <td class="py-2 pr-3 text-right font-mono ${r.balanceDue > 0 ? 'text-amber-300' : 'text-emerald-300'}">${money(r.balanceDue)}</td>
        <td class="py-2 text-right font-mono ${r.carryOut > 0 ? 'text-purple-300' : 'text-gray-400'}">${money(r.carryOut)}</td>
      </tr>`;
    }).join('');
  }

  renderStateTaxAlert(calc) {
    const alertBox = document.getElementById('stateTaxAlertContainer');
    if (!alertBox) return;
    if (this.dashboardBucket === 'prediction') {
      alertBox.classList.add('hidden');
      return;
    }
    alertBox.classList.remove('hidden');

    const s = calc.stateInfo;
    alertBox.className = 'p-3 rounded-lg border border-amber-800 bg-amber-950/30 text-amber-200 text-xs flex items-center gap-2';
    const stateLossAssumption = s.rate === 0 ? 'uses a 0% rate' : s.allowsLosses ? 'models losses against wins' : 'does not offset losses against wins';
    const rateText = `${(s.rate * 100).toFixed(2).replace(/\.?0+$/, '')}%`;
    const basis = s.rateStatus === 'updated' ? `rate in effect from ${s.rateEffectiveYear}`
      : s.rateStatus === 'baseline-unchecked' ? `a ${STATE_RATE_BASELINE_YEAR} rate not re-checked for ${calc.taxYear}`
      : s.rateStatus === 'baseline' ? `${STATE_RATE_BASELINE_YEAR} rate` : 'no state income tax';
    alertBox.innerHTML = `<span>ℹ️ <strong>${escapeTaxText(s.name)} state estimate:</strong> uses a simplified ${rateText} rate (${basis}) and ${stateLossAssumption}. Actual state, local, residency, sourcing, and tax-year rules may differ; verify before relying on this figure.</span>`;
  }

  renderTrapAlert(calc) {
    const banner = document.getElementById('standardDeductionTrapBanner');
    if (!banner) return;

    if (this.dashboardBucket === 'prediction') {
      banner.classList.add('hidden');
    } else if (calc.lossSwallowedByStandardDeduction) {
      banner.classList.remove('hidden');
      banner.innerHTML = `
        <div class="flex items-start gap-3 p-4 rounded-xl border border-amber-600/60 bg-amber-950/30 text-amber-200 text-sm">
          <span class="text-2xl">⚠️</span>
          <div>
            <h3 class="font-bold text-amber-400">The Standard Deduction Trap is Active!</h3>
            <p class="mt-1 text-xs text-amber-300/90 leading-relaxed">
              Under federal tax law (IRC § 165(d)), gambling losses can <strong>only be deducted as an itemized deduction</strong> if you itemize. For tax year ${calc.taxYear}, the estimate allows ${Math.round(calc.federalLossDeductionRate * 100)}% of losses, capped at wagering gains. 
              Your potential itemized deductions ($${Math.round(calc.totalPotentialItemized).toLocaleString()}) are less than your standard deduction ($${Math.round(calc.standardDeduction).toLocaleString()}). 
              <strong>Result:</strong> You pay federal taxes on the entire <strong>$${Math.round(calc.grossWinnings || 0).toLocaleString()}</strong> in gross winnings, with <strong>$0 tax benefit</strong> for your $${Math.round(calc.grossLosses || 0).toLocaleString()} in losses!
            </p>
          </div>
        </div>
      `;
    } else if (calc.takesItemized && calc.lostDeductionHurdle > 0) {
      banner.classList.remove('hidden');
      banner.innerHTML = `
        <div class="flex items-start gap-3 p-4 rounded-xl border border-indigo-600/60 bg-indigo-950/30 text-indigo-200 text-sm">
          <span class="text-2xl">💡</span>
          <div>
            <h3 class="font-bold text-indigo-300">Schedule A Itemizing Active (Over Standard Deduction)</h3>
            <p class="mt-1 text-xs text-indigo-200/90 leading-relaxed">
              Your gambling losses unlocked Schedule A itemization! Total itemized deductions ($${Math.round(calc.totalPotentialItemized).toLocaleString()}) exceed your standard deduction ($${Math.round(calc.standardDeduction).toLocaleString()}). However, note that the first <strong>$${Math.round(calc.lostDeductionHurdle).toLocaleString()}</strong> of your losses merely replaced the standard deduction you would have received anyway.
            </p>
          </div>
        </div>
      `;
    } else {
      banner.classList.add('hidden');
    }
  }

  renderTaxSummaryTable(calc) {
    const tbody = document.getElementById('taxBreakdownTableBody');
    if (!tbody) return;

    const rows = [
      {
        metric: 'Gross Other Income (W-2, 1099)',
        base: `$${Math.round(calc.baseGrossIncome).toLocaleString()}`,
        withGambling: `$${Math.round(calc.baseGrossIncome).toLocaleString()}`,
        delta: '$0',
        note: 'Baseline salary or business income'
      },
      {
        metric: this.dashboardBucket === 'prediction' ? 'Net Prediction Contract Gain' : this.dashboardBucket === 'combined' ? 'Wagering Wins + Net Contract Gain' : 'Gross Wagering Wins',
        base: '$0',
        withGambling: `+$${Math.round(calc.grossIncomeWithGambling - calc.baseGrossIncome).toLocaleString()}`,
        delta: `+$${Math.round(calc.grossIncomeWithGambling - calc.baseGrossIncome).toLocaleString()}`,
        note: this.dashboardBucket === 'prediction' ? '1099-B / 8949 bucket net; losses offset contract gains' : this.dashboardBucket === 'combined' ? 'IRC § 165(d) wagering plus separately netted contract gains' : 'IRC § 165(d); wagering losses are Schedule A only'
      },
      {
        metric: 'Adjusted Gross Income (AGI)',
        base: `$${Math.round(calc.baseGrossIncome).toLocaleString()}`,
        withGambling: `$${Math.round(calc.grossIncomeWithGambling).toLocaleString()}`,
        delta: `+$${Math.round(calc.grossIncomeWithGambling - calc.baseGrossIncome).toLocaleString()}`,
        note: 'Winnings inflate AGI directly before any loss deductions'
      },
      {
        metric: 'Deductions (Standard vs Schedule A)',
        base: `$${Math.round(calc.baseFederalTaxable > 0 ? calc.baseGrossIncome - calc.baseFederalTaxable : calc.standardDeduction).toLocaleString()}`,
        withGambling: `$${Math.round(calc.actualDeductionUsed).toLocaleString()}`,
        delta: `+$${Math.round(calc.actualDeductionUsed - (calc.baseGrossIncome - calc.baseFederalTaxable)).toLocaleString()}`,
        note: calc.takesItemized ? 'Itemized (losses counted on Sched A)' : 'Standard Deduction taken (Losses swallowed)'
      },
      {
        metric: 'Federal Taxable Income',
        base: `$${Math.round(calc.baseFederalTaxable).toLocaleString()}`,
        withGambling: `$${Math.round(calc.federalTaxableWithGambling).toLocaleString()}`,
        delta: `+$${Math.round(calc.federalTaxableWithGambling - calc.baseFederalTaxable).toLocaleString()}`,
        note: 'Taxable base subject to progressive brackets'
      },
      {
        metric: 'Estimated Federal Tax',
        base: `$${Math.round(calc.baseFederalTax).toLocaleString()}`,
        withGambling: `$${Math.round(calc.totalFederalTax).toLocaleString()}`,
        delta: `+$${Math.round(calc.incrementalFederalTax).toLocaleString()}`,
        note: `Incremental marginal federal rate: ${(calc.marginalFedRate * 100).toFixed(0)}%`
      },
      {
        metric: `Estimated State Tax (${calc.stateInfo.name})`,
        base: `$${Math.round(calc.baseStateTax).toLocaleString()}`,
        withGambling: `$${Math.round(calc.baseStateTax + calc.incrementalStateTax).toLocaleString()}`,
        delta: `+$${Math.round(calc.incrementalStateTax).toLocaleString()}`,
        note: 'Simplified flat-rate proxy; verify state-year, local, residency, and sourcing rules'
      },
      {
        metric: 'Form W-2G Taxes Withheld',
        base: '$0',
        withGambling: `-$${Math.round(calc.federalWithholding).toLocaleString()}`,
        delta: `-$${Math.round(calc.federalWithholding).toLocaleString()}`,
        note: 'Taxes already withheld by sportsbooks/casinos'
      },
      {
        metric: 'Net Gambling Tax Due April 15',
        base: '-',
        withGambling: '-',
        delta: `$${Math.round(calc.netTaxDueAtFiling).toLocaleString()}`,
        note: calc.netTaxDueAtFiling > 0 ? 'Amount you must write a check for' : 'Pre-paid in full (refund due)'
      }
    ];

    const carryIn = Number(this.lastRender?.calcProfile?.capitalLossCarryforwardIn) || 0;
    const carryOut = Number(calc.predictionBreakdown?.capitalLossCarryforwardOut) || 0;
    if (this.dashboardBucket !== 'wagering' && (carryIn > 0 || carryOut > 0)) {
      const money0 = n => `$${Math.round(n).toLocaleString()}`;
      rows.splice(rows.findIndex(r => r.metric === 'Form W-2G Taxes Withheld'), 0, {
        metric: 'Capital Loss Carryforward',
        base: '-',
        withGambling: `In ${money0(carryIn)}`,
        delta: `Out ${money0(carryOut)}`,
        note: `Unused loss carries to ${calc.taxYear + 1}; up to $3,000 ($1,500 MFS) offsets ordinary income each year`
      });
    }

    tbody.innerHTML = rows.map((r, i) => `
      <tr class="${i % 2 === 0 ? 'bg-gray-900/50' : 'bg-gray-900/20'} border-b border-gray-800 text-xs">
        <td class="p-3 font-medium text-gray-200">${r.metric}</td>
        <td class="p-3 text-right text-gray-400">${r.base}</td>
        <td class="p-3 text-right text-gray-200">${r.withGambling}</td>
        <td class="p-3 text-right font-semibold ${r.delta.startsWith('+') ? 'text-amber-400' : r.delta.startsWith('-') ? 'text-emerald-400' : 'text-gray-300'}">${r.delta}</td>
        <td class="p-3 text-gray-400">${r.note}</td>
      </tr>
    `).join('');
    const calculationBadge = document.querySelector('#taxBreakdownTableBody')?.closest('.glass-panel')?.querySelector('span.font-mono');
    if (calculationBadge) calculationBadge.textContent = this.dashboardBucket === 'prediction' ? '1099-B / 8949 · Capital Gain Estimate' : this.dashboardBucket === 'wagering' ? 'IRC § 165(d) Wagering' : 'Combined: Wagering + Contracts';
    const tableNote = document.getElementById('taxCalculationNote');
    if (tableNote) tableNote.textContent = this.dashboardBucket === 'prediction'
      ? `Tax year ${calc.taxYear}: contract results are netted into short- and long-term buckets with the capital-loss limit and any carryforward. Whether a contract is a capital asset, its holding period, and §1256 eligibility require review.`
      : this.dashboardBucket === 'combined'
        ? `Tax year ${calc.taxYear}: wagering and prediction-contract calculations are separate estimates. Contract treatment is a modeled estimate; classification must be confirmed.`
        : `Tax year ${calc.taxYear}: reports gross wagering wins; deductible losses are limited to ${Math.round(calc.federalLossDeductionRate * 100)}% of losses and wagering gains for this year, then require itemization. State tax remains a simplified proxy.`;
    const audit = document.getElementById('taxAuditTrail');
    if (audit) {
      const money = value => `$${(Number(value) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      audit.innerHTML = `<p class="text-xs text-gray-300 mb-2">Engine ${escapeTaxText(calc.taxEngineVersion)} · tax year ${escapeTaxText(calc.taxYear)} · Federal source IDs: ${escapeTaxText((calc.federalRuleSourceIds || []).join(', '))}</p>` +
        (calc.auditTrail || []).map(step => `<article class="border-t border-gray-800 py-2"><h4 class="text-xs font-semibold text-gray-200">${escapeTaxText(step.step)}</h4><p class="text-[11px] text-gray-400 mt-0.5">Formula: <span class="text-gray-300">${escapeTaxText(step.formula)}</span></p><p class="text-[11px] text-gray-400">Inputs: <span class="text-gray-300">${escapeTaxText(JSON.stringify(step.inputs))}</span> · Result: <span class="text-cyan-200">${typeof step.result === 'number' ? money(step.result) : escapeTaxText(step.result)}</span></p><p class="text-[10px] text-gray-500">Sources: ${escapeTaxText((step.sourceIds || []).join(', '))}${step.limitation ? ` · ${escapeTaxText(step.limitation)}` : ''}</p></article>`).join('');
    }
  }

  renderLedgerTable() {
    const tbody = document.getElementById('bettingLedgerTableBody');
    const mobileList = document.getElementById('bettingLedgerMobileCards');
    if (!tbody && !mobileList) return;
    const reviewButton = document.getElementById('ledgerReviewBtn');
    const allYearReviewCount = this.getSelectedYearBets().filter(b => this.getBetReviewIssues(b).length > 0).length;
    if (reviewButton) {
      reviewButton.textContent = this.reviewOnly ? 'Show all records' : `Needs review (${allYearReviewCount})`;
      reviewButton.disabled = !this.reviewOnly && allYearReviewCount === 0;
      reviewButton.classList.toggle('opacity-50', reviewButton.disabled);
    }

    // Drop selections for records that no longer exist (deleted, replaced by an import, or a new scenario).
    const existingIds = new Set(this.store.state.bets.map(b => b.id));
    this.selectedBetIds = new Set([...(this.selectedBetIds || [])].filter(id => existingIds.has(id)));

    let filtered = this.store.state.bets.filter(b => {
      const prediction = this.getBetBucket(b) === 'prediction';
      if (this.ledgerBucket === 'wagering' && prediction) return false;
      if (this.ledgerBucket === 'prediction' && !prediction) return false;
      if (this.taxYear !== 'all' && this.getBetTaxYear(b) !== this.taxYear) return false;
      if (this.filterPlatform !== 'all' && b.platform !== this.filterPlatform) return false;
      if (this.filterOutcome !== 'all' && b.outcome !== this.filterOutcome) return false;
      if (this.reviewOnly && this.getBetReviewIssues(b).length === 0) return false;
      if (this.searchQuery) {
        const text = `${b.market} ${b.category} ${b.platform} ${b.type} ${b.notes || ''}`.toLowerCase();
        if (!text.includes(this.searchQuery)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      const emptyMsg = this.reviewOnly ? 'No records need review for this tax year. Show all records to continue.' : 'No wagers or contracts found matching your filters.';
      this.visibleLedgerIds = [];
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="14" class="p-8 text-center text-gray-400 text-sm">${emptyMsg}</td></tr>`;
      }
      if (mobileList) {
        mobileList.innerHTML = `<div class="glass-panel rounded-2xl border border-gray-800 p-6 text-center text-gray-400 text-sm">${emptyMsg}</div>`;
      }
      this.renderBulkBar();
      return;
    }

    this.visibleLedgerIds = filtered.map(b => b.id);

    const desktopRows = [];
    const mobileCards = [];

    filtered.forEach(b => {
      const isWin = b.outcome === 'won';
      const isLoss = b.outcome === 'lost';
      const outcomeBadge = isWin
        ? '<span class="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-950 text-emerald-300 border border-emerald-800">Won</span>'
        : isLoss
          ? '<span class="px-2 py-0.5 rounded text-xs font-semibold bg-red-950 text-red-300 border border-red-800">Lost</span>'
          : '<span class="px-2 py-0.5 rounded text-xs font-semibold bg-yellow-950 text-yellow-300 border border-yellow-800">Pending</span>';

      const platformClass = `platform-${b.platform}`;
      const predictionContract = this.getBetBucket(b) === 'prediction';
      const reviewIssues = this.getBetReviewIssues(b);
      const reviewLabel = b.taxTreatment === 'review' ? 'Needs review · using platform default' : b.taxTreatment === 'wagering' ? 'User classified: § 165(d)' : 'User classified: capital estimate';
      const realizedNet = getRealizedNet(b);
      const netDisplay = isWin ? `+$${realizedNet.toFixed(2)}` : isLoss ? `-$${Math.abs(realizedNet).toFixed(2)}` : '—';
      const treatmentOptions = `
        <option value="review" ${b.taxTreatment === 'review' ? 'selected' : ''}>Needs review · platform default</option>
        <option value="wagering" ${b.taxTreatment === 'wagering' ? 'selected' : ''}>Wagering · § 165(d)</option>
        <option value="capital" ${b.taxTreatment === 'capital' ? 'selected' : ''}>Capital estimate · 8949</option>
      `;
      const editableFieldsGrid = `
        <label class="text-gray-400">Acquired<input data-bet-id="${escapeTaxText(b.id)}" data-bet-field="acquisitionDate" type="date" value="${escapeTaxText(b.acquisitionDate)}" class="block w-full bg-gray-950 border border-gray-700 rounded px-1.5 py-1 text-gray-100"></label>
        <label class="text-gray-400">Settled<input data-bet-id="${escapeTaxText(b.id)}" data-bet-field="settlementDate" type="date" value="${escapeTaxText(b.settlementDate)}" class="block w-full bg-gray-950 border border-gray-700 rounded px-1.5 py-1 text-gray-100"></label>
        <label class="text-gray-400">Basis<input data-bet-id="${escapeTaxText(b.id)}" data-bet-field="costBasis" type="number" min="0" step="0.01" value="${Number(b.costBasis) || 0}" class="block w-full bg-gray-950 border border-gray-700 rounded px-1.5 py-1 text-gray-100"></label>
        <label class="text-gray-400">Proceeds<input data-bet-id="${escapeTaxText(b.id)}" data-bet-field="proceeds" type="number" min="0" step="0.01" value="${Number(b.proceeds) || 0}" class="block w-full bg-gray-950 border border-gray-700 rounded px-1.5 py-1 text-gray-100"></label>
        <label class="text-gray-400">Fees<input data-bet-id="${escapeTaxText(b.id)}" data-bet-field="fees" type="number" min="0" step="0.01" value="${Number(b.fees) || 0}" class="block w-full bg-gray-950 border border-gray-700 rounded px-1.5 py-1 text-gray-100"></label>
        <label class="text-gray-400">Source / Tx ref<input data-bet-id="${escapeTaxText(b.id)}" data-bet-field="sourceReference" type="text" value="${escapeTaxText(b.sourceReference)}" placeholder="Statement or transaction ID" class="block w-full bg-gray-950 border border-gray-700 rounded px-1.5 py-1 text-gray-100"></label>
      `;

      desktopRows.push(`
        <tr class="border-b border-gray-800 hover:bg-gray-800/40 text-xs">
          <td class="p-3"><input type="checkbox" data-select-bet="${escapeTaxText(b.id)}" ${this.selectedBetIds.has(b.id) ? 'checked' : ''} aria-label="Select ${escapeTaxText(b.market)}" class="rounded border-gray-600 bg-gray-800 cursor-pointer"></td>
          <td class="p-3 text-gray-400 whitespace-nowrap">${escapeTaxText(b.date)}</td>
          <td class="p-3">
            <span class="px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider ${platformClass}">${escapeTaxText(b.platform)}</span>
          </td>
          <td class="p-3 text-[10px] ${predictionContract ? 'text-purple-300' : 'text-amber-300'}">${predictionContract ? '1099-B / 8949' : 'IRC § 165(d)'}</td>
          <td class="p-3"><select data-bet-treatment="${escapeTaxText(b.id)}" class="max-w-44 bg-gray-950 border border-gray-700 rounded-lg px-2 py-1 text-[10px] ${b.taxTreatment === 'review' ? 'text-amber-200' : 'text-gray-100'}" aria-label="Tax treatment for ${escapeTaxText(b.market)}">${treatmentOptions}</select></td>
          <td class="p-3">
            <div class="font-medium text-gray-200">${escapeTaxText(b.market)}</div>
            <div class="text-[11px] text-gray-400">${escapeTaxText(b.category)} • ${escapeTaxText(b.type)}</div>
          </td>
          <td class="p-2 min-w-56"><div class="grid grid-cols-2 gap-1 text-[10px]">${editableFieldsGrid}</div><div class="text-[10px] ${reviewIssues.length ? 'text-amber-300' : 'text-gray-400'} mt-1">${reviewIssues.length ? escapeTaxText(reviewIssues.join(' · ')) : escapeTaxText(reviewLabel)}</div></td>
          <td class="p-3 text-right text-gray-300 font-mono">$${(Number(b.stake) || 0).toFixed(2)}</td>
          <td class="p-3 text-center text-gray-400 font-mono">${escapeTaxText(b.odds)}</td>
          <td class="p-3 text-center">${outcomeBadge}</td>
          <td class="p-3 text-right font-mono font-semibold ${isWin ? 'text-emerald-400' : 'text-red-400'}">${netDisplay}</td>
          <td class="p-3 text-right font-mono text-gray-400">
            ${b.withholding > 0 ? '<span class="text-amber-400">$' + b.withholding.toFixed(2) + ' (W-2G)</span>' : '$0.00'}
          </td>
          <td class="p-3 text-right font-mono font-semibold ${b.recommendedReserve > 0 ? 'text-indigo-400' : 'text-gray-500'}">
            $${(Number(b.recommendedReserve) || 0).toFixed(2)}
          </td>
          <td class="p-3 text-center">
            <button type="button" data-delete-bet="${escapeTaxText(b.id)}" class="text-gray-500 hover:text-red-400 transition cursor-pointer" title="Delete entry" aria-label="Delete ${escapeTaxText(b.market)}">
              🗑️
            </button>
          </td>
        </tr>
      `);

      mobileCards.push(`
        <article class="glass-panel rounded-2xl border border-gray-800 p-4 space-y-3 text-xs">
          <div class="flex items-start justify-between gap-2">
            <div class="space-y-1 min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <input type="checkbox" data-select-bet="${escapeTaxText(b.id)}" ${this.selectedBetIds.has(b.id) ? 'checked' : ''} aria-label="Select ${escapeTaxText(b.market)}" class="rounded border-gray-600 bg-gray-800 cursor-pointer">
                <span class="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider ${platformClass}">${escapeTaxText(b.platform)}</span>
                ${outcomeBadge}
                <span class="text-[10px] ${predictionContract ? 'text-purple-300' : 'text-amber-300'}">${predictionContract ? '1099-B / 8949' : 'IRC § 165(d)'}</span>
              </div>
              <h4 class="font-semibold text-sm text-gray-100 leading-snug break-words">${escapeTaxText(b.market)}</h4>
              <p class="text-[11px] text-gray-400">${escapeTaxText(b.date)} · ${escapeTaxText(b.category)} • ${escapeTaxText(b.type)}</p>
            </div>
            <div class="text-right shrink-0">
              <div class="font-mono font-bold text-sm ${isWin ? 'text-emerald-400' : isLoss ? 'text-red-400' : 'text-gray-300'}">${netDisplay}</div>
              <div class="text-[11px] text-gray-400 font-mono">Stake $${(Number(b.stake) || 0).toFixed(2)}</div>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-800/80">
            <div class="flex-1 min-w-[180px]">
              <label class="block text-[10px] text-gray-400 mb-1">Tax Treatment</label>
              <select data-bet-treatment="${escapeTaxText(b.id)}" class="w-full bg-gray-950 border border-gray-700 rounded-lg px-2 py-1.5 text-xs ${b.taxTreatment === 'review' ? 'text-amber-200' : 'text-gray-100'}" aria-label="Tax treatment for ${escapeTaxText(b.market)}">${treatmentOptions}</select>
            </div>
            <button type="button" data-delete-bet="${escapeTaxText(b.id)}" class="px-3 py-2 rounded-lg text-xs text-red-300 bg-gray-900 hover:bg-red-950 border border-gray-800 cursor-pointer" title="Delete entry" aria-label="Delete ${escapeTaxText(b.market)}">🗑️ Delete</button>
          </div>

          <details class="rounded-xl bg-gray-950/60 border border-gray-800 p-2.5">
            <summary class="cursor-pointer text-[11px] font-semibold ${reviewIssues.length ? 'text-amber-300' : 'text-gray-300'}">${reviewIssues.length ? escapeTaxText(reviewIssues.join(' · ')) : escapeTaxText(reviewLabel)}</summary>
            <div class="grid grid-cols-2 gap-2 text-[11px] mt-2">${editableFieldsGrid}</div>
          </details>
        </article>
      `);
    });

    if (tbody) tbody.innerHTML = desktopRows.join('');
    if (mobileList) mobileList.innerHTML = mobileCards.join('');
    this.renderBulkBar();
  }

  renderBulkBar() {
    const bar = document.getElementById('bulkActionBar');
    if (!bar) return;
    if (this.bulkUndoSnapshot && this.bulkUndoSnapshot.after && this.bulkUndoSnapshot.after !== JSON.stringify(this.store.state.bets)) this.bulkUndoSnapshot = null;
    const selected = this.selectedBetIds || new Set();
    const visible = this.visibleLedgerIds || [];
    bar.classList.toggle('hidden', selected.size === 0 && !this.bulkUndoSnapshot);
    document.getElementById('bulkSelectedCount').textContent = String(selected.size);
    document.getElementById('bulkUndoBtn')?.classList.toggle('hidden', !this.bulkUndoSnapshot);
    for (const id of ['bulkApplyBtn', 'bulkDeleteBtn', 'bulkClearBtn', 'bulkTreatment', 'bulkSourceRef']) {
      const el = document.getElementById(id);
      if (el) el.disabled = selected.size === 0;
    }
    const all = document.getElementById('ledgerSelectAll');
    if (all) {
      const selectedVisible = visible.filter(id => selected.has(id)).length;
      all.checked = visible.length > 0 && selectedVisible === visible.length;
      all.indeterminate = selectedVisible > 0 && selectedVisible < visible.length;
      all.disabled = visible.length === 0;
    }
  }

  rememberForUndo(label) {
    this.bulkUndoSnapshot = { label, bets: JSON.parse(JSON.stringify(this.store.state.bets)), after: null };
  }

  /** Undo is only offered while the ledger is exactly as the bulk change left it. */
  sealUndo() {
    if (this.bulkUndoSnapshot) this.bulkUndoSnapshot.after = JSON.stringify(this.store.state.bets);
    this.renderBulkBar();
  }

  applyBulkChanges() {
    const ids = [...this.selectedBetIds];
    const treatment = document.getElementById('bulkTreatment').value;
    const reference = document.getElementById('bulkSourceRef').value.trim();
    const change = {};
    if (treatment) change.taxTreatment = treatment;
    if (reference) change.sourceReference = reference;
    if (!ids.length || !Object.keys(change).length) {
      this.showNotification('Choose a tax treatment or enter a source reference to apply.');
      return;
    }
    this.rememberForUndo('apply');
    const count = this.store.updateBets(ids, change);
    this.sealUndo();
    document.getElementById('bulkTreatment').value = '';
    document.getElementById('bulkSourceRef').value = '';
    this.showNotification(`Updated ${count} record${count === 1 ? '' : 's'}. You can undo this.`);
  }

  deleteSelectedBets() {
    const ids = [...this.selectedBetIds];
    if (!ids.length) return;
    if (!window.confirm(`Delete ${ids.length} selected record${ids.length === 1 ? '' : 's'}? You can undo this right afterwards.`)) return;
    this.rememberForUndo('delete');
    const count = this.store.deleteBets(ids);
    this.selectedBetIds = new Set();
    this.sealUndo();
    this.showNotification(`Deleted ${count} record${count === 1 ? '' : 's'}. You can undo this.`);
  }

  undoBulkChange() {
    if (!this.bulkUndoSnapshot) return;
    this.store.replaceBets(this.bulkUndoSnapshot.bets);
    this.bulkUndoSnapshot = null;
    this.showNotification('Last bulk change undone.');
    this.render();
  }

  bindBulkEvents() {
    const root = document.getElementById('tab-ledger');
    if (!root) return;
    root.addEventListener('change', event => {
      const box = event.target.closest('[data-select-bet]');
      if (box) {
        this.selectedBetIds = this.selectedBetIds || new Set();
        if (box.checked) this.selectedBetIds.add(box.dataset.selectBet); else this.selectedBetIds.delete(box.dataset.selectBet);
        this.renderBulkBar();
        // keep the mirror checkbox (desktop table vs. phone card for the same record) in step
        root.querySelectorAll('[data-select-bet]').forEach(el => { if (el.dataset.selectBet === box.dataset.selectBet) el.checked = box.checked; });
        return;
      }
      if (event.target.id === 'ledgerSelectAll') {
        this.selectedBetIds = this.selectedBetIds || new Set();
        for (const id of this.visibleLedgerIds || []) { if (event.target.checked) this.selectedBetIds.add(id); else this.selectedBetIds.delete(id); }
        this.renderLedgerTable();
      }
    });
    root.addEventListener('click', event => {
      const del = event.target.closest('[data-delete-bet]');
      if (del) { this.deleteLedgerItem(del.dataset.deleteBet); return; }
      const id = event.target.id;
      if (id === 'bulkApplyBtn') this.applyBulkChanges();
      else if (id === 'bulkDeleteBtn') this.deleteSelectedBets();
      else if (id === 'bulkUndoBtn') this.undoBulkChange();
      else if (id === 'bulkClearBtn') { this.selectedBetIds = new Set(); this.renderLedgerTable(); }
    });
  }

  deleteLedgerItem(id) {
    if (confirm('Delete this wager from the ledger?')) {
      this.rememberForUndo('delete');
      this.store.deleteBet(id);
      this.sealUndo();
      this.showNotification('Deleted 1 record. Use Undo last change to restore it.');
    }
  }

  renderIntegrationStatus() {
    const list = document.getElementById('integrationCardsList');
    if (!list) return;

    const platforms = this.store.state.connectedPlatforms;
    const logos = {
      kalshi: { name: 'Kalshi', desc: 'CFTC-regulated prediction markets & event contracts (import your Form 1099-B)', badge: 'CFTC / DCM', icon: '📈', color: 'border-emerald-500/40 bg-emerald-950/20' },
      polymarket: { name: 'Polymarket', desc: 'Decentralized prediction markets on Polygon (USDC / Form 8949)', badge: 'Web3 / Polygon', icon: '🔮', color: 'border-purple-500/40 bg-purple-950/20' },
      forecastex: { name: 'ForecastEx', desc: 'CFTC-regulated DCM via Interactive Brokers (Macro & climate contracts)', badge: 'CFTC / IBKR', icon: '📊', color: 'border-cyan-500/40 bg-cyan-950/20' },
      robinhood: { name: 'Robinhood', desc: 'Retail brokerage event contracts on macro & politics (USD)', badge: 'Brokerage / Event', icon: '🪶', color: 'border-lime-500/40 bg-lime-950/20' },
      predictit: { name: 'PredictIt', desc: 'Legacy U.S. political prediction market (10% profit fee · review 1099)', badge: 'Political Market', icon: '🗳️', color: 'border-rose-500/40 bg-rose-950/20' },
      draftkings: { name: 'DraftKings', desc: 'Sportsbook wagers: import a statement; W-2G fields supported', badge: 'State Licensed', icon: '👑', color: 'border-green-500/40 bg-green-950/20' },
      fanduel: { name: 'FanDuel', desc: 'Sportsbook wagers: import a statement; W-2G fields supported', badge: 'State Licensed', icon: '🛡️', color: 'border-blue-500/40 bg-blue-950/20' },
      betmgm: { name: 'BetMGM', desc: 'Sports wagering: import a statement; W-2G fields supported', badge: 'State Licensed', icon: '🦁', color: 'border-amber-500/40 bg-amber-950/20' }
    };

    list.innerHTML = Object.keys(platforms).map(key => {
      const p = platforms[key];
      const meta = logos[key] || { name: key, desc: '', badge: 'Active', icon: '⚡', color: 'border-gray-700 bg-gray-900' };
      const isConnected = p.connected;

      return `
        <div class="p-4 rounded-xl border ${meta.color} flex items-center justify-between">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-lg flex items-center justify-center text-lg bg-gray-900 border border-gray-700">
              ${meta.icon}
            </div>
            <div>
              <div class="flex items-center gap-2">
                <h4 class="font-bold text-sm text-gray-200">${meta.name}</h4>
                <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-gray-900 text-gray-400 border border-gray-700">${meta.badge}</span>
                <span class="w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-400 pulse-indicator' : 'bg-gray-600'}"></span>
              </div>
              <p class="text-xs text-gray-400">${meta.desc}</p>
            </div>
          </div>
          <div class="text-right flex flex-col items-end gap-1">
            <button onclick="window.betTaxApp.togglePlatform('${key}')" class="text-xs font-semibold px-2.5 py-1 rounded transition cursor-pointer ${isConnected ? 'bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border border-emerald-800' : 'bg-gray-800 hover:bg-gray-700 text-gray-400 border border-gray-700'}">
              ${isConnected ? 'Demo feed on' : 'Turn demo on'}
            </button>
            <div class="text-[11px] text-gray-400">Sample data only; not connected</div>
          </div>
        </div>
      `;
    }).join('');
  }

  togglePlatform(key) {
    this.store.togglePlatformConnection(key);
    const isNow = this.store.state.connectedPlatforms[key].connected;
    this.showNotification(`${key.toUpperCase()} demo feed is now ${isNow ? 'on' : 'off'}. Nothing is connected to the real platform.`);
    this.renderIntegrationStatus();
  }

  drawCharts(calc) {
    if (!calc) calc = this.getActiveCalc();

    // Canvas 1: Safe-to-Spend Donut Chart
    const canvasDonut = document.getElementById('taxDonutChart');
    if (canvasDonut && canvasDonut.getContext) {
      const ctx = canvasDonut.getContext('2d');
      const w = canvasDonut.width;
      const h = canvasDonut.height;
      ctx.clearRect(0, 0, w, h);

      const safe = Math.max(0, calc.safeToSpendBalance);
      const tax = Math.max(0, calc.totalGamblingTax);
      const total = safe + tax;

      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(cx, cy) - 20;
      const innerRadius = radius * 0.65;

      if (total <= 0) {
        // Draw empty neutral ring
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
        ctx.arc(cx, cy, innerRadius, 2 * Math.PI, 0, true);
        ctx.fillStyle = '#374151';
        ctx.fill();

        ctx.fillStyle = '#9ca3af';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('No Net Profit', cx, cy + 4);
      } else {
        const safeAngle = (safe / total) * 2 * Math.PI;

        // Draw Safe Segment (Emerald)
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, safeAngle);
        ctx.arc(cx, cy, innerRadius, safeAngle, 0, true);
        ctx.fillStyle = '#10b981';
        ctx.fill();

        // Draw Tax Segment (Amber / Crimson)
        ctx.beginPath();
        ctx.arc(cx, cy, radius, safeAngle, 2 * Math.PI);
        ctx.arc(cx, cy, innerRadius, 2 * Math.PI, safeAngle, true);
        ctx.fillStyle = '#f59e0b';
        ctx.fill();

        // Center Text
        ctx.fillStyle = '#f9fafb';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${((safe / total) * 100).toFixed(0)}%`, cx, cy - 2);

        ctx.fillStyle = '#9ca3af';
        ctx.font = '10px sans-serif';
        ctx.fillText('Safe to Spend', cx, cy + 12);
      }
    }

    // Canvas 2: Tax Distribution Bar Stack
    const canvasBar = document.getElementById('taxBarChart');
    if (canvasBar && canvasBar.getContext) {
      const ctx = canvasBar.getContext('2d');
      const w = canvasBar.width;
      const h = canvasBar.height;
      ctx.clearRect(0, 0, w, h);

      const items = [
        { label: 'Fed Tax', val: calc.incrementalFederalTax, color: '#6366f1' },
        { label: 'State Tax', val: calc.incrementalStateTax, color: '#f59e0b' },
        { label: 'W-2G Paid', val: calc.federalWithholding, color: '#06b6d4' },
        { label: calc.netTaxDueAtFiling < 0 ? 'Refund' : 'Due', val: Math.abs(calc.netTaxDueAtFiling), color: calc.netTaxDueAtFiling < 0 ? '#34d399' : '#ef4444' }
      ];

      const maxVal = Math.max(1, ...items.map(i => i.val));
      const barWidth = 42;
      const spacing = (w - (items.length * barWidth)) / (items.length + 1);

      items.forEach((item, idx) => {
        const x = spacing + idx * (barWidth + spacing);
        const barHeight = Math.max(4, (item.val / maxVal) * (h - 45));
        const y = h - 25 - barHeight;

        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(x, y, barWidth, barHeight, [4, 4, 0, 0]);
        } else {
          ctx.rect(x, y, barWidth, barHeight);
        }
        ctx.fillStyle = item.color;
        ctx.fill();

        // Value text
        ctx.fillStyle = '#d1d5db';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`$${Math.round(item.val).toLocaleString()}`, x + barWidth / 2, Math.max(11, y - 5));

        // Label
        ctx.fillStyle = '#9ca3af';
        ctx.font = '10px sans-serif';
        ctx.fillText(item.label, x + barWidth / 2, h - 8);
      });
    }
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { STATE_RATE_CHANGES, W2G_RULES, FEDERAL_TAX_YEAR_RULES, QrEncoder, getInstallLink, APP_PUBLIC_URL, TaxCalculator, BetTaxStore, BetTaxApp, DataIntegrationService, VaultCrypto, buildDemoScenario, TAX_CONSTANTS, FEDERAL_TAX_YEAR_RULES, FEDERAL_BRACKETS_BY_YEAR, TAX_ENGINE_VERSION };
}

// Global bootstrap
if (typeof document !== 'undefined') {
  const startBetTaxApp = () => {
    if (window.betTaxApp) return;
    window.betTaxApp = new BetTaxApp();
    window.betTaxApp.init();
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof location !== 'undefined' && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* Optional offline cache */ });
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startBetTaxApp, { once: true });
  else startBetTaxApp();
}
