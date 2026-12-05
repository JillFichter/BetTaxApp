# Tax engine design and calculation contract

## Current engine behavior

`TaxCalculator.calculateAnnualLedger(profile, bets, taxYear)` is the dated, annual entry point (engine version 2.2.0). A record's settlement year controls the tax year. Pending records and settled records in other years are excluded. The engine creates three views from the same annual inputs: wagering, prediction-contract proxy, and combined. A record explicitly marked `wagering` or `capital` follows that choice. A record left at `review` falls back to its platform family and adds a warning; that fallback is an estimate assumption, not a taxability determination.

Every result carries `taxYear`, `taxEngineVersion`, federal source IDs, warnings, and an `auditTrail`. Each ledger audit record retains ID, date, platform, activity type, selected/applied treatment, proceeds, basis, fees, realized arithmetic, and the source reference. The Tax Estimate Calculation panel displays its trace; the year-end HTML report exports the trace and transaction arithmetic. Unsupported federal tax years throw instead of silently reusing another year's table.

## Implemented formulas

### Annual transaction realization

For each settled entry assigned to the selected year:

`realized net = gross proceeds − cost basis (stake) − fees`

For wagering treatment:

`G = sum(max(0, realized net)) for won records`

`L = sum(cost basis + recorded fees) for lost records`

### Federal wagering estimate

`loss rate = 100% for TY 2024–2025; 90% for TY 2026`

`allowable wagering loss = min(G, L × loss rate)`

`deduction = max(standard deduction, other itemized deductions + allowable wagering loss)`

`taxable income without activity = max(0, other income − max(standard deduction, other itemized deductions))`

`taxable income with wagering = max(0, other income + G − deduction)`

`incremental federal estimate = federal tax(taxable income with wagering) − federal tax(taxable income without activity)`

Federal tax uses progressive brackets for the selected year and status:

`T(x) = Σ rateᵢ × max(0, min(x, upperᵢ) − lowerᵢ)`

`estimated balance after withholding = incremental federal estimate + state proxy − entered federal withholding`

Withholding changes the estimated payment balance, not the estimated liability. This simplified model does not calculate all Form 1040 income, deductions, credits, AMT, estimated-tax penalties, business-gambler treatment, or every W-2G rule.

### Prediction-contract estimate

Each settled contract's `proceeds − basis − fees` goes into one bucket:

- short-term (held 365 days or fewer, or dates missing),
- long-term (settlement more than 365 days after acquisition), or
- § 1256 (Kalshi and ForecastEx only), taxed 40/60 short/long when the profile's § 1256 option is on and treated as short-term otherwise.

`netCapitalBuckets` offsets short against long, applies any carryforward-in to positive short-term then long-term gains, and returns the net. A net loss offsets ordinary income up to $3,000 ($1,500 MFS); the rest is the carryforward-out. Net gains are taxed as short-term at ordinary rates and long-term at stacked LTCG rates (`LTCG_BRACKETS_BY_YEAR`), plus 3.8% NIIT on the lesser of the gain and MAGI above the status threshold.

The app does not assert that a particular event contract is a capital asset, a § 1256 contract, or an IRC § 165(d) wager; it uses the user's classification (platform default, flagged, when unset). It does not model digital-asset rules, wash sales, straddles, or contract-specific tax law.

### Capital-loss carryforward across years

`calculateCarryforwardChain(profile, bets, throughYear)` walks consecutive years from the earliest supported ledger year. `profile.capitalLossCarryforwardIn` is the balance entering that first year; each later year receives the previous year's `capitalLossCarryforwardOut`. Years with no contract activity still absorb up to $3,000 of an existing carryover. Setting `profile.autoCarryforward = false` applies the manual figure to every year instead. Years without federal rules are ignored by the chain.

### 2026 wagering-loss limit and the repeal what-if

`lossDeductionRate` is 100% for 2024–2025 and 90% for 2026 (current law). `calculateLossCapImpact(profile)` recomputes the estimate at the law's rate and at 100% and reports the lost deduction and extra federal tax (zero when the standard deduction applies either way). `profile.assumeLossCapRepeal = true` applies 100% to 2026+ for comparison only; it adds the source ID `APP-SCENARIO-LOSS-CAP-REPEAL` and a warning to the trace and is off by default. As of the December 2026 review, a retroactive repeal had cleared a House committee but had not been enacted.

### Multi-year summary

`calculateMultiYearSummary(profile, bets)` returns one row per ledger year: wagering wins/losses/net, contract net, withholding, estimated combined tax, balance after withholding, carryforward in/out, the 90%-limit cost, and the count of records still flagged for review. The dashboard's year-by-year table renders these rows.

### State estimate

The state module uses one stored rate per state and a simplified loss flag. A loss-disallowance rule applies the rate to modeled gross wagering wins; a loss-allowance rule applies it to modeled net wagering wins; no-income-tax states use zero. Contract gains use the rate on positive net gain. It is an illustrative proxy, not an auditable state-return computation: it does not model state brackets or exemptions, local tax, domicile or part-year residency, nonresident sourcing, conformity to federal law, state wagering definitions, or deductions and credits. The `STATE-RULES-SIMPLIFIED` source ID identifies this internal approximation, not an official authority.

**Rates by year.** `TAX_CONSTANTS.states` is a 2024 snapshot of each state's flat or typical marginal rate (`STATE_RATE_BASELINE_YEAR`). `STATE_RATE_CHANGES` lists later changes that were verified, as `[first tax year, rate]`: IA 3.8% (2025), LA 3.0% (2025), ID 5.3% (2025), MS 4.4% (2025) then 4.0% (2026), NC 4.25% (2025) then 3.99% (2026), KY 3.5% (2026), OH 3.125% (2025) then flat 2.75% above $26,050 (2026), IN 3.0% (2025) then 2.95% (2026), MT 5.65% (2026) then 5.4% (2027), NE 5.2% (2025) then 4.55% (2026), OK 4.5% (2026). `getStateInfo(code, year)` resolves the rate and returns `rateStatus`: `updated` (a verified change applies), `baseline` (the 2024 snapshot, for 2024), `baseline-unchecked` (the 2024 value used for a later year that has not been re-checked), or `no-tax`. The dashboard notice and the calculation trace show this status, so a stale rate is never presented as current.

**What was not verified.** Secondary sources disagree on several states (for example Georgia is reported as 5.19%, 5.09%, and 4.99% for 2026, and Utah as 4.5% and 4.45%), so those rows were left at the 2024 value and are labelled unchecked. The loss-treatment flags (`allowsLosses`) were not re-verified either; Ohio's "no state loss deduction" was confirmed, while one source's claim that several other flagged states differ was not adopted without a primary source. Production-quality state support needs a versioned rule package per state sourced to its statutes, forms, and instructions.

### Form W-2G prompts

`getW2gExpectation(bet)` applies the sports-wagering tests from the IRS Instructions for Forms W-2G and 5754 (rev. January 2026): a Form W-2G is expected when winnings reduced by the wager reach the year's dollar test (`W2G_RULES.reportingThreshold`: $600 for 2024–2025, $2,000 for payments made in 2026, carried at $2,000 for 2027 until the next instructions) **and** the payout is at least 300 times the wager; 24% regular withholding is expected when that win minus the wager also exceeds $5,000. The review queue flags a reportable win with no W-2G or withholding recorded, and a win that required withholding where less than 24% was recorded. Slot machines, bingo, keno, poker, backup withholding, and payer-specific practices are not modeled, and the prompt does not determine whether a payer was actually required to file or withhold.

## Federal rule data and primary sources

| Source ID | Source / use |
| --- | --- |
| `IRS-2023-48-IRB` | [IRS Internal Revenue Bulletin 2023-48](https://www.irs.gov/irb/2023-48_IRB), TY 2024 brackets and standard deduction. |
| `IRS-2024-45-IRB` | [IRS Internal Revenue Bulletin 2024-45](https://www.irs.gov/irb/2024-45_IRB), TY 2025 rate-table source. |
| `IRS-2025-45-IRB` | [IRS Internal Revenue Bulletin 2025-45](https://www.irs.gov/irb/2025-45_IRB), rate provisions. |
| `IRS-2025-103` | [IRS TY 2026 inflation adjustments](https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2026-including-amendments-from-the-one-big-beautiful-bill), standard deduction and TY 2026 rate thresholds. |
| `IRS-2026-19-IRB` | [IRS Internal Revenue Bulletin 2026-19](https://www.irs.gov/irb/2026-19_IRB), describes the 90%-of-wagering-losses limit effective for taxable years beginning after December 31, 2025. |
| `IRS-REV-PROC-2026-35` | IRS Rev. Proc. 2026-35 (released 2026-11-05, news release IR-2026-133): TY 2027 ordinary rate tables (§ 3.01), long-term capital-gain breakpoints (§ 3.03), standard deduction (§ 3.15). |
| `IRS-TC419` | [IRS Topic 419](https://www.irs.gov/taxtopics/tc419), general gambling-income, loss, and records guidance. |
| `IRS-SCHEDULE-A` | [IRS Schedule A instructions](https://www.irs.gov/instructions/i1040sca), itemized deduction context. |
| `IRS-W2G` | [IRS Form W-2G](https://www.irs.gov/forms-pubs/about-form-w-2-g), withholding record context. |
| `IRS-FORM-8949` | [IRS Form 8949 overview](https://www.irs.gov/forms-pubs/about-form-8949), reporting reference only; does not establish that a prediction contract belongs on that form. |

TY 2024–2027 federal standard deductions, ordinary rate brackets, and long-term capital-gain breakpoints are held in `FEDERAL_TAX_YEAR_RULES`, `FEDERAL_BRACKETS_BY_YEAR`, and `LTCG_BRACKETS_BY_YEAR` in `app.js`; NIIT thresholds are statutory and not indexed. New tax years should be added with independently checked rates, deductions, effective dates, primary sources, and regression tests before becoming selectable for calculations.

### How the 2027 tables were verified

The 2027 figures come from Rev. Proc. 2026-35 as reported by the IRS announcement and several independent tax publications; the revenue procedure PDF itself was not opened. They were cross-checked by recomputing the revenue procedure's own base-tax column from the stored thresholds, which reproduces every figure exactly (see the 2027 regression case below). Two notes: the married-filing-separately top thresholds are half the joint thresholds as in prior years ($396,825), and the head-of-household 37% bracket starts at **$661,350** (one summary table printed $661,375; the practitioner source citing Table 2 and several others give $661,350). The 2027 wagering-loss limit stays at 90% under the 2025 amendment to § 165(d), which has no scheduled change for 2027. Re-check against the published revenue procedure before relying on any filing position.

## Regression cases run

The automated cases are in `tax-engine.test.cjs` and run with `npm test` (`node --test tax-engine.test.cjs`). In addition to the original arithmetic cases (bracket values, unsupported years, loss limits, itemization, withholding, ledger aggregation, audit output, import, vault, § 1256/LTCG/NIIT, session comparison, CSV mapping):

| Case | Expected / observed |
| --- | --- |
| Each demo scenario, TY 2026 | Wagering wins/losses, withholding, and contract net equal the scenario's stated figures; ledgers span 2024–2026; unique IDs; no future dates; deterministic output. |
| Kalshi Trader chain | 2025 net −$7,400 → $4,400 carryforward after the $3,000 MFJ offset; entering 2026 as $4,400, absorbed in full; manual-only mode gives a higher 2026 estimate. |
| Gap year | A $10,000 loss in 2024 leaves $7,000, then $4,000 after a ledger-free 2025, entering 2026 as $4,000. |
| Long-term hold | Polymarket Trader 2026 long-term net is $6,000. |
| 90% limit | $20,000 wins / $10,000 losses / $30,000 itemized, TY 2026: $1,000 of lost deduction and positive extra tax; no impact in TY 2025; what-if raises the deduction to $10,000 and is flagged in the trace. |
| 2027 tables | Base-tax figures from Rev. Proc. 2026-35 are reproduced: $60,349 (single/MFS at $264,550), $106,645.25 (MFS at $396,825), $37,098 / $84,714 / $120,698 (MFJ at $218,250 / $416,650 / $529,100), $58,480 (HOH at $264,550); standard deductions $16,600 / $33,200 / $24,925; long-term breakpoints $51,050 and $102,100; 90% wagering-loss limit; a 2026 capital loss carries into 2027 and a 2027 ledger calculates (clock pinned after the activity). |
| W-2G prompts | $5,510 win on a $10 stake in 2026: reportable, 24% = $1,320 expected; $2,505 on $5: reportable, no withholding required; 250x payout and $1,500 net: not reportable; the same $1,500 net on a $2 stake was reportable in 2025 ($600 test). Review-queue messages for missing withholding and possible W-2G. |
| State rates | OH 3.5% → 3.125% → 2.75% (2024–2026); MT 5.65% → 5.4% (2026–2027); IA 5.7% → 3.8%; unchanged states report `baseline-unchecked` after 2024; no-tax states stay at zero; the estimate uses the year's rate and the trace records its status. |
| Unsupported years | 2023 and 2028 are reported as unsupported; the chain skips them; the engine still throws rather than reusing a table. |
| Date normalization | `1/1/2026`, `12/31/2025`, `2/30/2026` (rejected), epoch seconds/milliseconds, and Excel serials give the same dates under Tokyo, New York, Auckland, and UTC. |
| Demo replacement | A saved real row causes bundled demo rows to be dropped on reload. |
| Stylesheet | `tailwind-lite.css` is current and every utility class referenced by `index.html` and `app.js` resolves. |

## Verification boundary

The regression suite verifies arithmetic and selected assumptions; it does not prove legal classification or validate all jurisdictions. Before relying on a filing position, reconcile against the platform's tax forms and statements and have the treatment reviewed by a qualified tax professional. State-specific production support requires a versioned state-rule package sourced to each jurisdiction's current statutes, regulations, forms, and instructions, plus a residence/source-state data model.

## Browser tests

`tests/ui.test.cjs` (`npm run test:ui`, needs Playwright and Chromium, skipped otherwise) loads the real app and fails on any page error, console error, or non-local network request. It covers every tab at desktop and phone widths with no sideways scroll; the footer and dynamic standard-deduction text; all seven scenarios and the year overview; year switching and Auto-Fund agreeing with the dashboard; the 90% notice and the repeal what-if moving the estimate by the same amount; a year with no rules (notice, $0, no crash); a wager logged at 22:00 New York time on December 31 staying in 2026; CSV import replacing demo rows; the install dialog and prompt; offline reload and deep-link fallback; and the manifest icons' real pixel sizes.
