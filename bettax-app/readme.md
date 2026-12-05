# BetTax

**BetTax is a class-project prototype for organizing betting and prediction-market records and exploring illustrative tax estimates. It is not tax-preparation software, a tax return, or professional tax advice.** Do not use its estimates to file a return or determine an exact amount to pay.

## What the prototype does

- Shows estimated federal, simplified state, and combined activity tax figures for a selected tax year, based on a user-entered profile and the settled ledger.
- Organizes sportsbook and prediction-market entries by **settlement year**, with a year-by-year overview when the ledger spans several years.
- Separates wagering activity (IRC § 165(d) model) from prediction contracts (capital-gain model) and records whether each classification was chosen by the user or inferred from the platform.
- Chains unused capital losses forward between years automatically, and shows the carryforward in and out of each year.
- Shows what the 2026 90% wagering-loss limit costs, and offers a clearly labelled what-if for a restored 100% deduction (a proposal, not current law).
- Tracks user-entered federal withholding, a reserve balance, a suggested reserve target, and a quarterly Form 1040-ES planner.
- Imports CSV and Excel statements (and a Polymarket wallet lookup), maps common columns, flags invalid or duplicate rows, and marks imported tax treatment for review.
- Exports transaction details (CSV) and a year-end summary (HTML) with reconciliation fields and a calculation trace.
- Flags winning sports wagers that look like they should have produced a Form W-2G or 24% federal withholding (2026 test: win of $2,000 or more and at least 300 times the wager; withholding when the win minus the wager exceeds $5,000), as a prompt to check your statement.
- Edits many records at once: select rows (or everything the current filters show), set the tax treatment and a source reference together, or delete, with an Undo for the last bulk change.
- Shows a recovery panel with copyable, ledger-free error details instead of a blank page, and a "new version ready" banner when an update is available.
- Saves data in the browser's local storage, optionally encrypted with a passphrase (AES-256-GCM, PBKDF2) with encrypted backup/restore and auto-lock.
- Installs as an offline-capable app (PWA). No network is needed after the first load, apart from optional Excel import. **Get the app** in the header shows a QR code, the link, an Install button where the browser supports it, and iPhone/Android steps.

## Demo data

The **Load Demo Scenario** menu offers seven fictional profiles. Each ships a three-year ledger (2024–2026) generated deterministically, so the 2026 totals match the scenario's name exactly. The demos include a W-2G withholding row, prediction-contract losses that carry into the next year, a contract held more than a year (long-term), open positions that are excluded until they settle, a few records left in the review queue, and statement totals pre-filled for earlier years with one deliberate difference in the current year. Loading a scenario replaces the profile and ledger; the app asks first if the ledger contains your own records. Importing real statements removes the bundled demo rows.

| Scenario | State | 2026 highlights |
| --- | --- | --- |
| Standard Demo | OH | Itemizing, W-2G win, long-term contract, $2,600 carried from 2025 |
| Casual Winner | NV | $3,200 wins / $1,800 losses; prior-year losses wasted by the standard deduction |
| Standard Deduction Trap | CA | $40,000 wins / $38,000 losses |
| Ohio Estimate Demo | OH | $25,000 wins / $24,000 losses; Ohio does not offset losses in the proxy |
| Kalshi Trader | FL, MFJ | $19,300 contract net after a $4,400 carryforward from 2025 |
| Polymarket Trader | NY | $18,300 contract net incl. a long-term hold; $2,400 carryforward |
| Case Study 5 | OH | $30,000 wins / $28,000 losses, for comparing classifications |

All markets, amounts, and outcomes are invented sample data.

## Calculation model

See [`tax_engine.md`](tax_engine.md) for formulas, sources, and regression cases. In brief:

- Federal ordinary brackets, standard deductions, long-term capital-gain brackets, and NIIT thresholds are table-driven for tax years **2024–2027** (2027 from IRS Rev. Proc. 2026-35). Other years are not calculated: the app shows a notice and $0 estimates rather than reusing another year's tables.
- Wagering: winning records' net proceeds are winnings and losing stakes (plus fees) are losses. Deductible losses are 100% of losses for 2024–2025 and 90% for 2026 and 2027, capped at wagering gains, and only if itemizing beats the standard deduction.
- Prediction contracts: results are netted into short-term, long-term, and optional § 1256 (60/40) buckets, with the $3,000 ($1,500 MFS) capital-loss limit, carryforward, stacked long-term rates, and NIIT. Whether a contract is a capital asset or a § 165(d) wager is **not** determined by the app; the user's classification is used and platform defaults are flagged for review.
- State figures use one stored rate per state and a simplified loss flag; they are not state-return calculations. The table is a 2024 snapshot with verified later rate changes for 11 states (for example Ohio 2.75% from 2026). Every state estimate says whether its rate was updated or is a 2024 value that has not been re-checked for that year.
- The amount labelled as due after withholding is an activity-level estimate. It does not include other payments, credits, penalties, or a complete return.

## Review and recordkeeping

Records with unresolved tax treatment are included using the platform default and flagged. Reconcile ledger totals to original statements in the Activity tab. A source-reference field stores text only, not the underlying statement. The audit trace records inputs, formulas, results, selected rules, and limitations; it documents how an estimate was produced and does not validate tax treatment.

## Integrations and data

The platform cards and "Simulate Live Webhook / Sync" are demonstrations: there are no provider account connections or live feeds, and no credentials are collected. Excel import loads SheetJS from `vendor/xlsx.full.min.js` when that file is added (see `vendor/README.md`; then it also works offline), and otherwise from a CDN on demand. CSV import never needs it. Data is stored in the browser profile and is not a cloud backup; use encrypted backups.

## Run the prototype

Service workers and the install prompt need `http://localhost` or HTTPS, not `file://`:

```sh
npm run serve        # http://localhost:8080
```

Opening `index.html` directly still works for the app itself, without offline/PWA features.

```sh
npm test             # calculation, import, vault, demo-data, QR and stylesheet tests (Node 20+)
npm run test:ui      # browser tests; first time only: npm install && npm run setup:ui
npm run test:all     # everything above, in order
npm run build:css    # regenerate tailwind-lite.css after adding Tailwind classes to index.html or app.js
```

### Publishing and installing on a phone

The app is a static site: publish the project folder (for example by dragging it onto Netlify's deploy page, or connecting a repository). Phones can install it only from an HTTPS address.

- The **Get the app** QR code encodes the address of the page it is opened from. When the app is opened from `localhost`, a file, or a private network address, it encodes `APP_PUBLIC_URL` instead. Set that constant near the top of `app.js` if you publish somewhere else.
- `_headers` tells Netlify not to cache `index.html`, `app.js`, `sw.js`, or the manifest, so a redeploy reaches installed copies. If you change which files the service worker caches, bump `CACHE_NAME` in `sw.js`.
- Records live in each device's own browser storage and do not sync. Use Security &amp; Backup to move an encrypted backup between devices.
- The QR code is produced by a small built-in encoder (`QrEncoder` in `app.js`, byte mode, error-correction level M, up to 213 bytes), so it works offline.

### Styling without a CDN

`tailwind-lite.css` is generated by `tools/build-css.cjs`: a Tailwind-v3-compatible reset plus only the utility classes the app uses. If you add a class it does not support, `npm test` (and `npm run check:css`) fails and lists it; extend `FAMILIES` in the script.

## Project files

```text
index.html             Single-page interface
styles.css             App theme and component styles
tailwind-lite.css      Generated utility CSS (do not edit by hand)
app.js                 Tax engine, demo generator, ledger, imports/exports, UI
sw.js                  Offline app-shell service worker
_headers               Netlify cache/MIME headers (not served)
manifest.webmanifest   PWA manifest (with the icons below)
sample-transactions.csv  Sample statement for the importer
tax-engine.test.cjs    Engine and data tests (node --test)
tests/ui.test.cjs      Browser tests (Playwright; skipped when not installed)
tests/helpers/a11y-audit.cjs  In-page accessibility auditor used by the browser tests
.github/workflows/test.yml  Runs all tests automatically on GitHub
vendor/                Optional bundled third-party files (Excel library)
tools/build-css.cjs    Utility-CSS generator / checker
tools/build-icons.cjs  Regenerates icon.svg and the PNG icons (needs sharp)
icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png  Install icons
tools/serve.cjs        Tiny static server for local use
tax_engine.md          Engine contract, formulas, sources, regression cases
```

## Primary references for further review

- [Internal Revenue Code § 61](https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section61&num=0&edition=prelim) — gross income.
- [Internal Revenue Code § 165(d)](https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title26-section165&num=0&edition=prelim) — wagering-loss limitation; check the applicable tax-year version.
- [IRS Topic No. 419: Gambling Income and Losses](https://www.irs.gov/taxtopics/tc419) — reporting and recordkeeping overview.
- [IRS Instructions for Schedule A](https://www.irs.gov/instructions/i1040sca) — itemized gambling-loss deduction instructions.
- [IRS Instructions for Forms W-2G and 5754](https://www.irs.gov/instructions/iw2g) — reporting and withholding rules.
- [IRS Federal Income Tax Rates and Brackets](https://www.irs.gov/filing/federal-income-tax-rates-and-brackets) — annual bracket references.

Tax rules and forms change. As of the December 2026 rules review, proposals to restore a 100% wagering-loss deduction for 2026 had advanced in Congress but were not law. Consult current official guidance and a qualified tax professional for an actual filing position.

## Accessibility

The browser tests check, on every tab and in every dialog: fields have accessible names, dialogs have roles and labels and trap focus (Escape closes and focus returns to where you were), there is one `main` landmark and a skip link, headings do not skip levels, and text meets WCAG AA contrast at desktop and phone widths. Keyboard focus is always visible and the app honors the system "reduce motion" setting. This is an automated screen, not a substitute for testing with a screen reader and real devices.
