# DXCC Challenge (Band Points) — Design

**Date:** 2026-12-04 · **Size:** small change · **Status:** awaiting approval

## Intent

Show the DXCC Challenge standing (band points, counted like Logbook of the World) next to the
existing DXCC statistics, and its development over time.

Two uses:
1. **Compare with LoTW** — with the confirmation-platform filter set to "LOTW", the confirmed
   point count should match what LoTW shows for the DXCC Challenge.
2. **"What if"** — with other platform filters ("All", "LOTW + QSL", eQSL, …) see the points
   those confirmations would yield.

## Rules (LoTW DXCC Challenge)

- One point per unique **(current DXCC entity, band)** combination.
- **10 bands:** 160m, 80m, 40m, 30m, 20m, 17m, 15m, 12m, 10m, 6m — **60m excluded**.
- **Deleted entities excluded.**
- Maximum = active entities × 10 (3,400 with 340 active entities).
- **Worked point:** at least one QSO on that entity/band.
- **Confirmed point:** at least one QSO confirmed **on the selected platform** (`confirmMatches()`
  semantics; filter "All" = any platform).

## Filter behaviour

| Filter | Effect on points |
|---|---|
| Mode, Operator, Date range, SNR | Apply (pre-analysis, via `analyzedData`) |
| Continent, Search | Apply |
| Confirmation platform | Decides what counts as confirmed |
| Band | Only that band counts; 60m → 0 points with hint "not Challenge-relevant" |
| Status | Ignored (not meaningful for band points) |

## Approaches considered

- **A) New dashboard card + own full-width chart** — *chosen.* Always visible, follows the
  existing progress-chart pattern, both charts appear in print.
- B) Toggle DXCC/Challenge inside the existing progress chart — saves space, but never shows both
  and print only shows one.
- C) Separate section with per-band table — most information, most effort; the band matrix already
  carries this indirectly.

User picked **A, with a per-band breakdown tooltip on the card**.

## Design

1. **Dashboard card "DXCC Challenge"** (6th card): `confirmed / worked` points, sub-line
   "of 3,400 max". Grid becomes 6 columns (`md:grid-cols-6`); print styles in `index.css` that
   target `md:grid-cols-5` must be updated accordingly.
2. **Card hover tooltip:** per-band table (band · confirmed · worked), the 10 Challenge bands.
3. **`challengeStats` useMemo** — derived from `analyzedData` with continent/search/band/platform
   filters applied; per band counts entities with `bands[b]` non-null (worked) and band
   confirmation on the selected platform (confirmed). Deleted entities skipped.
4. **Chart "DXCC Challenge Progress Over Time"** — full-width AreaChart directly below
   "DXCC Progress Over Time", same structure and placement rules (outside the 2-column grid, print
   width fix `width={1040}`).
   - Two series: **worked** and **confirmed** band points, cumulative.
   - X axis = QSO date, same auto-granularity (monthly ≤ 3 years, yearly otherwise), same
     zero-point.
   - Like the DXCC progress chart: computed from raw `logData.qsos`, **ignores the date range
     filter**; respects the same filters as the DXCC chart (mode, operator, continent, band) plus
     the confirmation platform. *(My call: consistent with the existing chart.)*
   - Confirmed point date = date of the **earliest QSO** on that entity/band that is confirmed on
     the selected platform (confirmation receipt dates are not available in the data).
5. Hidden in "Not Worked" view, like the other charts.

## Non-goals

- No parsing of confirmation receipt dates (`LOTW_QSLRDATE` etc.).
- No mode-specific Challenge (Challenge is mixed-mode; mode filter still narrows QSOs).
- No change to the existing DXCC progress chart.

## Left to the builder

- Colours (follow existing palette: amber worked, green confirmed).
- Refactoring the bucketing logic of `progressData` into a shared helper so both charts use it.
- Updating CLAUDE.md / README feature lists.
