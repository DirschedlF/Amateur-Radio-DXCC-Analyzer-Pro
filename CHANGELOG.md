# Changelog

All notable changes to **Amateur Radio DXCC Analyzer Pro** are documented here.
Earlier releases are described in the [GitHub Releases](https://github.com/DirschedlF/Amateur-Radio-DXCC-Analyzer-Pro/releases).

## [2.10.1] - 2026-12-06

### Fixed
- **DXCC World Map coordinates** — West Malaysia (299) was keyed under the deleted GDR entity
  (229) and appeared in central China; it now sits on the Malay Peninsula.
- Amsterdam & St. Paul Is. (10) and Kerguelen Is. (131) each get their own position (Kerguelen
  previously showed Amsterdam's coordinates).
- Monaco (260) and Republic of Kosovo (522) had no coordinates and fell back to the centre of
  Europe; all 340 active entities now have specific coordinates.

### Changed
- The DXCC World Map is now shown after the DXCC Challenge Progress Over Time chart.

## [2.10.0] - 2026-12-04

### Added
- **DXCC Challenge dashboard card** — band points counted like Logbook of the World: one point per
  current DXCC entity and band, 10 bands 160m–6m (60m excluded), deleted entities and unknown IDs
  (e.g. DXCC 0) excluded, max 3,400. Shows `confirmed / worked` points; hovering the card lists
  confirmed/worked points per band.
  - "Confirmed" follows the confirmation-platform filter: **LOTW** to compare with your LoTW
    account, **LOTW + QSL** for ARRL-accepted confirmations, **All** for every platform.
  - Mode, Operator, Date, SNR, Search, Continent, Band and Platform filters apply; the Status
    filter is ignored. Band filter 60m shows "not Challenge-relevant".
- **DXCC Challenge Progress Over Time** chart — cumulative worked and confirmed band points, full
  log history (ignores the date filter, like the DXCC progress chart).
- **Confirmed series in DXCC Progress Over Time** — the chart now shows entities worked (amber)
  and confirmed (green); "confirmed" follows the confirmation-platform filter.
- Unit tests (`npm test`, Node's built-in test runner) for the new counting logic in
  `src/utils/challenge.js`.

### Changed
- Dashboard has 6 statistic cards (print layout adjusted).
- Progress-chart bucketing (monthly/yearly) moved into a shared helper `buildCumulativeSeries()`.
- Per-QSO confirmation flags and the platform match moved into `getConfirmFlags()` /
  `matchesPlatform()` (same rules as before).
- Print Report: the DXCC Challenge chart shares the page with the DXCC progress chart; Print
  Charts gives it its own page.

### Notes
- Tip: when your log contains QSOs from other locations (e.g. `9A/DK9RC`), set the **Operator**
  filter to your home callsign to match the numbers of your LoTW account.
