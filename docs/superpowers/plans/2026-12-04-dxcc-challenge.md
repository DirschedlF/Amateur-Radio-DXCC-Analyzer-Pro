# DXCC Challenge (Band Points) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show DXCC Challenge band points (LoTW rules) as a 6th dashboard card with per-band hover breakdown, plus a cumulative "DXCC Challenge Progress Over Time" chart — both reacting to the active filters.

**Architecture:** All counting logic lives in a new pure module `src/utils/challenge.js` (no imports, unit-tested with Node's built-in test runner). `DXCCAnalyzer.jsx` only wires memos and renders. The existing month/year bucketing in `progressData` is extracted into `buildCumulativeSeries()` so both progress charts share it.

**Tech Stack:** React 18, Recharts 3, Tailwind, Vite; tests via `node --test` (Node 24, no new dependency).

**Spec:** `docs/superpowers/specs/2026-12-04-dxcc-challenge-design.md`

## Global Constraints

- Challenge bands, exactly: `['160m','80m','40m','30m','20m','17m','15m','12m','10m','6m']` — **60m never counts**.
- Only **current** entities count: `lookupDXCC(id)` exists **and** `deleted === false`. Unknown IDs (e.g. DXCC `0` for /MM) do not count.
- Max points = active entity count × number of counted bands (340 × 10 = 3,400 unfiltered).
- Confirmed = confirmed on the selected platform filter value: `all` = any of lotw/eqsl/qsl/qrz; `lotwqsl` = lotw OR qsl; otherwise that single platform.
- Card: Mode, Operator, Date, SNR (via `analyzedData`), Continent, Search, Band, Platform apply; Status filter ignored.
- Chart: ignores date range filter (like DXCC chart); applies Mode, Operator, Continent, Band, Platform. X axis = QSO date. Confirmed point date = earliest QSO on that entity/band confirmed on the selected platform.
- Colours: worked `#eab308` (amber), confirmed `#22c55e` (green).
- No new npm dependencies. Zero network requests (privacy guarantee).
- Do not change the existing DXCC progress chart's visible behaviour.

## Review Focus

1. **DXCC 0 / unknown IDs** (maritime mobile, malformed) — must not add points; tested in Task 1 (`computeChallengeStats`) and Task 3 (`computeChallengeTimeline`).
2. **Band filter = 60m** — card shows 0 points with hint "60m not Challenge-relevant"; chart hidden. Tested in Task 1 and Task 3.
3. **Same entity/band worked many times, confirmed only on a later QSO** — exactly one worked point (earliest date) and one confirmed point (date of the earliest *confirmed* QSO). Tested in Task 3.
4. **Band spelling variants** (`"20M"`, `"20m"`) — counted as the same band; tested in Task 3.
5. **QSOs without `QSO_DATE`** — ignored by the timeline, still counted on the card (card reads `analyzedData`, which already handles them). Tested in Task 3.

---

### Task 1: Pure challenge core + test runner

**Files:**
- Create: `src/utils/challenge.js`
- Create: `src/utils/challenge.test.js`
- Modify: `package.json` (scripts)
- Modify: `src/components/DXCCAnalyzer.jsx:677-682` (use `getConfirmFlags`), `:61-62` (delegate `confirmMatches` to `matchesPlatform`)

**Interfaces:**
- Produces:
  - `export const CHALLENGE_BANDS: string[]` (the 10 bands above, in that order)
  - `export function getConfirmFlags(qso: object): { lotw: boolean, eqsl: boolean, qsl: boolean, qrz: boolean }` — same field rules as current `analyzeQSOs()` lines 677–682 (Y/V, case-insensitive; QRZ from `QRZCOM_QSL_RCVD`, `QRZ_QSL_RCVD`, `QRZCOM_QSO_DOWNLOAD_STATUS`; never `QRZCOM_QSO_UPLOAD_STATUS`)
  - `export function matchesPlatform(rec: object|null|undefined, platform: 'all'|'lotw'|'eqsl'|'qsl'|'qrz'|'lotwqsl'): boolean`
  - `export function computeChallengeStats(entries: Array<[id: string, data: object]>, opts: { band: string /* 'all' or band */, platform: string, isActive: (id: string) => boolean, activeCount: number }): { worked: number, confirmed: number, max: number, relevant: boolean, perBand: { [band]: { worked: number, confirmed: number } } }`
    - `data` is an `analyzedData` value (uses `data.bands[b]` non-null = worked, `matchesPlatform(data.bandConfirmations[b], platform)` = confirmed).
    - `band === 'all'` → counts all `CHALLENGE_BANDS`, `max = activeCount * 10`, `relevant = true`.
    - `band` in `CHALLENGE_BANDS` → only that band, `max = activeCount`, `perBand` has only that key.
    - `band` not in `CHALLENGE_BANDS` (60m) → `{ worked: 0, confirmed: 0, max: 0, relevant: false, perBand: {} }`.

- [ ] **Step 1: Add test script** — in `package.json` scripts: `"test": "node --test \"src/**/*.test.js\""`.

- [ ] **Step 2: Write failing tests** in `src/utils/challenge.test.js` using `node:test` + `node:assert/strict`. Helper `entity(bands, confs)` builds `{ bands: {...all 11 bands null, ...bands}, bandConfirmations: {... each {lotw,eqsl,qsl,qrz} false, ...confs} }`.

```js
test('CHALLENGE_BANDS excludes 60m and has 10 bands', () => {
  assert.equal(CHALLENGE_BANDS.length, 10)
  assert.ok(!CHALLENGE_BANDS.includes('60m'))
})
test('getConfirmFlags: Y/V count, upload status ignored', () => {
  assert.deepEqual(getConfirmFlags({ LOTW_QSL_RCVD: 'v', QRZCOM_QSO_UPLOAD_STATUS: 'Y' }),
    { lotw: true, eqsl: false, qsl: false, qrz: false })
  assert.equal(getConfirmFlags({ QRZCOM_QSO_DOWNLOAD_STATUS: 'Y' }).qrz, true)
  assert.equal(getConfirmFlags({ LOTW_QSL_RCVD: 'R' }).lotw, false)
})
test('matchesPlatform: all / single / lotwqsl', () => {
  const r = { lotw: false, eqsl: true, qsl: false, qrz: false }
  assert.equal(matchesPlatform(r, 'all'), true)
  assert.equal(matchesPlatform(r, 'lotw'), false)
  assert.equal(matchesPlatform({ ...r, eqsl: false, qsl: true }, 'lotwqsl'), true)
  assert.equal(matchesPlatform(undefined, 'all'), false)
})
test('computeChallengeStats counts entity-band points, skips 60m, deleted and unknown ids', () => {
  const entries = [
    ['291', entity({ '20m': 'C', '40m': 'W', '60m': 'C' }, { '20m': { lotw: true }, '60m': { lotw: true } })],
    ['0',   entity({ '20m': 'W' })],          // /MM — not an entity
    ['999', entity({ '20m': 'C' }, { '20m': { lotw: true } })], // deleted
  ]
  const isActive = id => id === '291'
  const s = computeChallengeStats(entries, { band: 'all', platform: 'all', isActive, activeCount: 340 })
  assert.equal(s.worked, 2); assert.equal(s.confirmed, 1); assert.equal(s.max, 3400)
  assert.deepEqual(s.perBand['20m'], { worked: 1, confirmed: 1 })
  assert.equal(s.perBand['60m'], undefined)
})
test('computeChallengeStats: platform decides confirmed', () => {
  const entries = [['291', entity({ '20m': 'C' }, { '20m': { eqsl: true } })]]
  const s = computeChallengeStats(entries, { band: 'all', platform: 'lotw', isActive: () => true, activeCount: 340 })
  assert.equal(s.worked, 1); assert.equal(s.confirmed, 0)
})
test('computeChallengeStats: band filter and 60m', () => {
  const entries = [['291', entity({ '20m': 'C', '40m': 'W' }, { '20m': { lotw: true } })]]
  const opts = { platform: 'all', isActive: () => true, activeCount: 340 }
  const b20 = computeChallengeStats(entries, { ...opts, band: '20m' })
  assert.deepEqual([b20.worked, b20.confirmed, b20.max, b20.relevant], [1, 1, 340, true])
  const b60 = computeChallengeStats(entries, { ...opts, band: '60m' })
  assert.deepEqual([b60.worked, b60.max, b60.relevant], [0, 0, false])
})
```

- [ ] **Step 3: Run** `npm test` — Expected: FAIL (module `./challenge.js` not found).

- [ ] **Step 4: Implement** the four exports in `src/utils/challenge.js` (no imports).

- [ ] **Step 5: Run** `npm test` — Expected: all tests PASS.

- [ ] **Step 6: Reuse in component.** In `DXCCAnalyzer.jsx` import `{ CHALLENGE_BANDS, getConfirmFlags, matchesPlatform, computeChallengeStats, computeChallengeTimeline, buildCumulativeSeries }` as each becomes available (here: first three). Replace lines 677–682 with `const { lotw: isLotw, eqsl: isEqsl, qsl: isQsl, qrz: isQrz } = getConfirmFlags(qso)`. Make `confirmMatches` return `matchesPlatform(rec, platform)` (existing callers never pass `'all'`, so behaviour is unchanged).

- [ ] **Step 7: Verify** `npm run lint` and `npm run build` succeed; `npm run dev`, load `.testdata/DF2RG.mdb`, check DXCC Worked/Confirmed card values and the LOTW+QSL filter result are identical to before the change (note them before Step 6).

- [ ] **Step 8: Commit**
```bash
git add package.json src/utils/challenge.js src/utils/challenge.test.js src/components/DXCCAnalyzer.jsx
git commit -m "feat: add DXCC Challenge counting core with unit tests"
```

---

### Task 2: Shared cumulative-series bucketing

**Files:**
- Modify: `src/utils/challenge.js`, `src/utils/challenge.test.js`
- Modify: `src/components/DXCCAnalyzer.jsx:1441-1491` (`progressData` uses the helper)

**Interfaces:**
- Produces: `export function buildCumulativeSeries(seriesDates: { [key: string]: string[] /* YYYYMMDD */ }): Array<{ period: string, label: string, [key]: number }> | null`
  - Returns `null` when every series is empty.
  - Range = earliest to latest month across **all** series. Same rules as current `progressData`: yearly when span (lastYear − firstYear + 1) > 3, else monthly; no gaps; zero-point one period before the first (all keys 0); `period` = `'YYYY'` or `'YYYY-MM'`; `label` = `'YYYY'` or `` `${Mon} 'YY` `` (English 3-letter months).
  - Each row has every key from `seriesDates` as cumulative count.

- [ ] **Step 1: Write failing tests**

```js
test('buildCumulativeSeries monthly with zero-point and gap fill', () => {
  const r = buildCumulativeSeries({ worked: ['20240115', '20240320'], confirmed: ['20240301'] })
  assert.deepEqual(r.map(x => x.period), ['2023-12', '2024-01', '2024-02', '2024-03'])
  assert.deepEqual(r.map(x => x.worked), [0, 1, 1, 2])
  assert.deepEqual(r.map(x => x.confirmed), [0, 0, 0, 1])
  assert.equal(r[0].label, "Dec '23")
})
test('buildCumulativeSeries switches to yearly above 3 years', () => {
  const r = buildCumulativeSeries({ worked: ['20180101', '20220601'] })
  assert.deepEqual(r.map(x => x.period), ['2017', '2018', '2019', '2020', '2021', '2022'])
  assert.deepEqual(r.map(x => x.worked), [0, 1, 1, 1, 1, 2])
})
test('buildCumulativeSeries returns null when empty', () => {
  assert.equal(buildCumulativeSeries({ worked: [], confirmed: [] }), null)
})
```

- [ ] **Step 2: Run** `npm test` — Expected: the three new tests FAIL.
- [ ] **Step 3: Implement** `buildCumulativeSeries` by moving the bucketing code out of `progressData`, generalised over keys.
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Refactor `progressData`** to end with `return buildCumulativeSeries({ worked: dates })` (keep the early `if (!dates.length) return null`).
- [ ] **Step 6: Verify** `npm run lint`, `npm run build`; in `npm run dev` with `DF2RG.mdb` the DXCC Progress chart looks identical (yearly axis, same end value as DXCC Worked with no filters), and with a short log (`.testdata/Log4OM.SQLite` or a date-limited ADIF) still monthly.
- [ ] **Step 7: Commit** `refactor: extract cumulative series bucketing for progress charts`

---

### Task 3: Challenge timeline dates

**Files:**
- Modify: `src/utils/challenge.js`, `src/utils/challenge.test.js`

**Interfaces:**
- Produces: `export function computeChallengeTimeline(qsos: object[], opts: { band: string, platform: string, continent: string /* 'all' or code */, isActive: (id) => boolean, getCont: (id: string, qso: object) => string }): { worked: string[], confirmed: string[] }`
  - One entry per (entity, Challenge band): earliest `QSO_DATE` → `worked`; earliest `QSO_DATE` of a QSO where `matchesPlatform(getConfirmFlags(qso), platform)` → `confirmed`.
  - Band normalised with `toLowerCase()`; non-Challenge bands ignored; `band !== 'all'` restricts to that band (60m → both arrays empty).
  - Skips QSOs without `DXCC` or `QSO_DATE`, inactive IDs, and entities whose `getCont` ≠ `continent` (when not `'all'`).
  - Output is directly usable as `buildCumulativeSeries(result)`.

- [ ] **Step 1: Write failing tests**

```js
const opts = { band: 'all', platform: 'all', continent: 'all', isActive: id => id !== '0', getCont: () => 'EU' }
test('timeline: one worked point per entity-band at earliest date, confirmed at earliest confirmed QSO', () => {
  const qsos = [
    { DXCC: '230', BAND: '20m', QSO_DATE: '20200101' },
    { DXCC: '230', BAND: '20M', QSO_DATE: '20210505', LOTW_QSL_RCVD: 'Y' },
    { DXCC: '230', BAND: '20m', QSO_DATE: '20220101', LOTW_QSL_RCVD: 'Y' },
    { DXCC: '230', BAND: '60m', QSO_DATE: '20200101', LOTW_QSL_RCVD: 'Y' },
    { DXCC: '0',   BAND: '20m', QSO_DATE: '20200101' },
    { DXCC: '230', BAND: '40m' },                       // no date
  ]
  assert.deepEqual(computeChallengeTimeline(qsos, opts), { worked: ['20200101'], confirmed: ['20210505'] })
})
test('timeline: platform, band and continent filters', () => {
  const qsos = [
    { DXCC: '230', BAND: '20m', QSO_DATE: '20200101', EQSL_QSL_RCVD: 'Y' },
    { DXCC: '291', BAND: '40m', QSO_DATE: '20200202', LOTW_QSL_RCVD: 'Y' },
  ]
  const getCont = id => (id === '291' ? 'NA' : 'EU')
  assert.deepEqual(computeChallengeTimeline(qsos, { ...opts, platform: 'lotw' }).confirmed, ['20200202'])
  assert.deepEqual(computeChallengeTimeline(qsos, { ...opts, band: '20m' }).worked, ['20200101'])
  assert.deepEqual(computeChallengeTimeline(qsos, { ...opts, band: '60m' }), { worked: [], confirmed: [] })
  assert.deepEqual(computeChallengeTimeline(qsos, { ...opts, continent: 'NA', getCont }).worked, ['20200202'])
})
```

- [ ] **Step 2: Run** `npm test` — Expected: new tests FAIL.
- [ ] **Step 3: Implement** in one pass over `qsos` with a `Map` keyed `` `${id}|${band}` `` holding `{ w, c }` earliest dates; array order irrelevant.
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** `feat: compute DXCC Challenge timeline dates`

---

### Task 4: Dashboard card with per-band tooltip

**Files:**
- Modify: `src/components/DXCCAnalyzer.jsx` (new memo near `filteredStats` ~line 1103; card in stats grid ~line 2397–2445)
- Modify: `src/index.css:157-171, 331` (print rules for 6 cards)

**Interfaces:**
- Consumes: `computeChallengeStats`, `CHALLENGE_BANDS` (Task 1).
- Produces: `challengeStats` memo in `DXCCAnalyzer` (shape = `computeChallengeStats` return value) and module-level helper `isActiveEntity(id) => { const e = lookupDXCC(id); return !!e && !e.deleted }` (used again in Task 5).

- [ ] **Step 1: Add `challengeStats` useMemo.** Entries = `Object.entries(analyzedData)` filtered by search (same predicate as `filteredData` lines 988–994: country, id, prefix) and continent; then `computeChallengeStats(entries, { band: filterBand, platform: filterConfirmation, isActive: isActiveEntity, activeCount: getAllActiveDXCC().length })`. Deps: `analyzedData, searchTerm, filterContinent, filterBand, filterConfirmation`. Status filter deliberately not used. Extract the search predicate into a small local function `matchesSearch(id, data, term)` and use it in both places (DRY).

- [ ] **Step 2: Render the card** as 6th item; grid class `md:grid-cols-6`. Content:
  - Title: `DXCC Challenge` plus, when `filterConfirmation !== 'all'`, a small suffix `(${CONFIRM_FILTER_LABELS[filterConfirmation]})`.
  - Value: `{confirmed} / {worked}` — confirmed `text-green-500`, worked `text-yellow-500`, `text-3xl font-bold`, numbers formatted with `toLocaleString('en-US')`.
  - Sub-line: `of {max} max`; when `!relevant`: `60m not Challenge-relevant`.
  - Hover panel: card gets `relative group`; absolutely positioned panel `hidden group-hover:block print:hidden z-20 bg-gray-900 border border-gray-700 rounded-lg p-2 text-xs` right-aligned under the card, with a table `Band | Confirmed | Worked` for each key in `perBand` (in `CHALLENGE_BANDS` order). Not shown when `!relevant`.

- [ ] **Step 3: Print CSS** — change the three `.grid.md\:grid-cols-5` selectors (lines 157–171) and the `[data-print-mode]` one (line 331) to `md\:grid-cols-6`, with `repeat(6, 1fr)`.

- [ ] **Step 4: Verify** `npm run lint`, `npm run build`. In `npm run dev` with `DF2RG.mdb`:
  - Platform "LOTW": confirmed value matches LoTW's DXCC Challenge figure for that account (user to compare; note the numbers in the task report).
  - Platform "All" ≥ "LOTW + QSL" ≥ "LOTW" for confirmed; worked identical for all three.
  - Band "20m": `max` = 340, values ≤ 340; Band "60m": 0 with hint, no hover panel.
  - Continent "AF" and a search term reduce the numbers; Status "Confirmed Only" does not change them.
  - Hover panel lists 10 bands whose sums equal the card values.
  - Print preview (Print Report): 6 cards in one row, panel not printed.

- [ ] **Step 5: Commit** `feat: add DXCC Challenge dashboard card with per-band breakdown`

---

### Task 5: Challenge progress chart + docs

**Files:**
- Modify: `src/components/DXCCAnalyzer.jsx` (memo after `progressData` ~line 1492; chart block after the DXCC progress block ~line 2668)
- Modify: `src/index.css:49, 217` (print rules for `.progress-chart-card` — reuse the class, check page-break behaviour)
- Modify: `CLAUDE.md`, `README.md` (feature lists; CLAUDE.md also: test command, `src/utils/challenge.js` in File Structure, line count of `DXCCAnalyzer.jsx` corrected)

**Interfaces:**
- Consumes: `computeChallengeTimeline` (Task 3), `buildCumulativeSeries` (Task 2), `isActiveEntity` (Task 4).
- Produces: `challengeProgressData` memo (array from `buildCumulativeSeries` or `null`).

- [ ] **Step 1: Share filtered QSOs.** Extract the mode+operator filtering at the top of `progressData` (lines 1403–1406) into a `progressQsos` useMemo (deps `logData, filterMode, filterOperator`); `progressData` and the new memo both consume it.

- [ ] **Step 2: Add `challengeProgressData` useMemo** = `buildCumulativeSeries(computeChallengeTimeline(progressQsos, { band: filterBand, platform: filterConfirmation, continent: filterContinent, isActive: isActiveEntity, getCont: (id, q) => lookupDXCC(id)?.cont || q.CONT || '' }))`. Deps: `progressQsos, filterBand, filterConfirmation, filterContinent`.

- [ ] **Step 3: Render the chart** directly below the DXCC progress block, same wrapper classes (`progress-chart-card …`), same condition style: `showCharts && challengeProgressData && filterStatus !== 'notworked'`. Title `DXCC Challenge Progress Over Time`; subtitle joins `Cumulative band points (worked / confirmed)`, `via ${CONFIRM_FILTER_LABELS[filterConfirmation]}` when not `all`, `in ${filterContinent}`, `on ${filterBand}`. Same `ResponsiveContainer`, axes, tooltip label formatter as the DXCC chart. Two `Area`s, `type="linear"`, `dot={false}`, not stacked: `worked` (amber, gradient id `challengeWorked`) and `confirmed` (green, gradient id `challengeConfirmed`), with `<Legend />`. Tooltip formatter maps keys to `Worked` / `Confirmed`.

- [ ] **Step 4: Verify** `npm test`, `npm run lint`, `npm run build`, `BUILD_MODE=singlefile npm run build` (standalone must still build). In `npm run dev` with `DF2RG.mdb`:
  - Last point of the chart with no filters equals the card values **when no date filter is set**.
  - Setting a date preset changes the card but not the chart.
  - Platform, continent, band change the chart; 60m hides it; "Not Worked" hides it.
  - Print Charts / Print Report: chart on the page with correct width (1040), not blank.

- [ ] **Step 5: Update docs** — CLAUDE.md: Dashboard section (6 cards incl. DXCC Challenge, rules, filter behaviour), Visual Charts (new chart), File Structure (`challenge.js`, `challenge.test.js`), Development Commands (`npm test`). README: feature list entry in the existing order (do not rearrange sections).

- [ ] **Step 6: Commit** `feat: add DXCC Challenge progress chart`
