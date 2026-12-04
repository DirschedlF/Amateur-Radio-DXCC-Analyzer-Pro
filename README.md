# Amateur Radio DXCC Analyzer Pro

**Version 2.10.0**

A high-performance, browser-based application for analyzing amateur radio logbooks in ADIF format, Log4OM SQLite databases, Ham Radio Deluxe (HRD) databases, and DXKeeper Access databases. Track your DXCC progress (Worked/Confirmed) across multiple bands and confirmation platforms with complete privacy - all processing happens client-side.

**Developed by Fritz (DK9RC)**

![Version](https://img.shields.io/badge/version-2.10.0-blue.svg)
![License](https://img.shields.io/badge/license-MIT-blue.svg)
![React](https://img.shields.io/badge/React-18.2-61DAFB?logo=react)
![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-3.4-38B2AC?logo=tailwind-css)

## Features

### Complete Privacy
- **100% Client-Side Processing** - Your logbook data never leaves your browser
- **No Server Communication** - No uploads, no tracking, no data storage
- **Secure by Design** - Uses browser's FileReader API for local file access

### Comprehensive Analysis
- **Multi-Band Tracking** - Analyze 160m, 80m, 60m, 40m, 30m, 20m, 17m, 15m, 12m, 10m, 6m bands
- **Confirmation Platforms** - Track confirmations from LOTW, eQSL, QRZ.com, and Paper QSL
- **Most Wanted Rankings** - Integrated GDXF Most Wanted DXCC rankings with mode-dependent data (Digital/CW/SSB/Mixed)
- **Callsign Prefix Display** - Shows main callsign prefix for each DXCC entity (e.g., P5, BS7, VE, KH7K)
- **Smart Status Detection** - Automatic detection of 'Confirmed' vs 'Worked' status
- **DXCC Entity Grouping** - Primary grouping by DXCC ID to eliminate country name inconsistencies
- **Built-in DXCC Lookup Table** - Resolves country names and continents from DXCC codes when ADIF fields are missing (ADIF 3.1.6 compliant, ~400 entities)
- **Deleted Entity Detection** - Identifies and marks deleted DXCC entities (e.g. German Democratic Republic, Canal Zone)
- **Context-Sensitive Display** - QSO counts, band status, and confirmation indicators adapt dynamically to active filters

### Advanced Filtering System
- **Search** - Filter by country name, DXCC ID, or callsign prefix (e.g., "VE", "P5", "BS7")
- **Status Filter** - View All / Confirmed Only / Worked Only / Not Worked / All Entities
- **Mode Filter** - Filter by operating mode (SSB, CW, Digital)
- **Operator Filter** - Filter by station callsign (e.g. DK9RC vs. 9A/DK9RC), shown only when multiple callsigns are present in the log
- **Continent Filter** - Filter by continent (EU, NA, AF, SA, AS, OC)
- **Confirmation Platform Filter** - Filter by LOTW, eQSL, QRZ, or Paper
- **Band Filter** - Focus analysis on a single band (160m-6m)
- **Date Range Filter** - Analyze specific time periods with presets (This Year, Last Year, Last 12 Months) or custom date range
- **SNR Filter** *(NEW in v2.9.0)* - Filter digital mode QSOs by Signal-to-Noise Ratio; separate RX and TX thresholds (-20 to +10 dB); perfect for FT2, FT8, FT4 quality control; supports ADIF and all database formats
- **Active Filter Tags** - Visual chips showing active filters with individual remove buttons and "Reset All"
- **Intelligent Filter Interaction** - Filters work together contextually: band status respects platform filter, confirmation checkmarks respect band filter, QSO counts respect both

### Column Sorting
- **All Columns Sortable** - Click any column header to sort (Country, DXCC, Prefix, MW Rank, Continent, QSOs, all bands, all platforms)
- **Most Wanted Ranking** - Sort by rarity (1 = most wanted, 340 = least wanted) with mode-dependent rankings
- **Smart Default Direction** - Bands, platforms, and QSOs start descending (C/checkmark/highest first); text columns start ascending; MW Rank sorts ascending (rarest first)
- **Visual Sort Indicators** - Chevron icons show current sort column and direction

### Visual Charts & Graphs
- **DXCC World Map** *(NEW in v2.8.0)* - Interactive world map displaying all DXCC entities as colored markers; color indicates status (Green=Confirmed, Amber=Worked, Red=Most Wanted Not Worked, Gray=Not Worked); includes fullscreen mode for detailed exploration; coordinates sourced from [dxcc-world-map](https://github.com/amazingproducer/dxcc-world-map) GeoJSON; hover tooltips show entity details; fully filter-reactive
- **DXCC by Continent** - Stacked bar chart showing Confirmed vs Worked entities per continent; adds "Not Worked" segment in "All Entities" view; bar heights stable regardless of band or platform filter
- **Band Activity** - Stacked bar chart visualizing DXCC coverage across all HF bands; adds "Not Worked" segment in "All Entities" view
- **Confirmation Platforms** - Horizontal bar chart comparing LOTW, eQSL, QRZ, and Paper confirmations
- **Band × Continent Heatmap** - Color-intensity grid revealing gaps in your DXCC coverage
- **DXCC Progress Over Time** *(NEW in v2.7.0)* - Cumulative area chart showing DXCC entities worked and confirmed over time with auto-granularity (monthly/yearly); "confirmed" follows the confirmation-platform filter; respects Mode, Operator, Band, and Continent filters; always shows full log history regardless of date filter
- **DXCC Challenge Progress Over Time** *(NEW)* - Cumulative worked and confirmed band points over time; follows the confirmation-platform filter (e.g. "LOTW" to compare with LoTW) plus Mode, Operator, Band and Continent; always shows full log history regardless of date filter
- **Filter-Reactive** - All charts and map update dynamically when filters are applied
- **Collapsible** - Toggle charts on/off via "Show Charts" button
- **Print Charts** - Dedicated button to print all charts in a 2×2 grid on a single A4 landscape page
- **Charts in Print Report** - When charts are visible, "Print Report" includes charts as the first page before the data table

### Interactive Dashboard
- **Real-Time Statistics** - Total QSOs, DXCC Worked, DXCC Confirmed, DXCC Missing, Confirmation Rate, DXCC Challenge
- **DXCC Challenge** *(NEW)* - Band points counted like Logbook of the World: one point per current entity and band, 10 bands 160m–6m (60m excluded), max 3,400; shows confirmed / worked points with a per-band breakdown on hover; "confirmed" follows the confirmation-platform filter, so you can compare with LoTW ("LOTW") or see what all confirmations would give ("All", "LOTW + QSL")
- **DXCC Missing Counter** - Shows how many active DXCC entities have not yet been worked (filter-aware)
- **Not Worked View** - Display only the DXCC entities you haven't worked yet
- **All Entities View** - Combined view of worked and not-worked entities for a complete DXCC overview
- **Filter-Aware Dashboard** - All six statistics update dynamically when filters are active
- **Comparison Display** - Shows "of X total" with absolute unfiltered totals when filters narrow the results
- **Results Counter** - "Showing X of Y entities" below the controls

### Last QSO Tracking & Stale Confirmations *(NEW in v2.3.0)*
- **Last QSO Tooltip (Country)** - Hover over any country name to see the date, band, and callsign of your most recent QSO with that entity
- **Last QSO Tooltip (Band Cell)** - Hover over any band cell to see the date and callsign of the last QSO on that band
- **Stale Confirmation Warning** - Worked (W) band cells with no confirmation for 5+ years show a 🕐 clock icon as a visual reminder to follow up
- **Last QSO in Print Report** - Date of most recent QSO shown next to each country name in printed output
- **Extended CSV Export** - Four new columns: `Last QSO` (date), `Last QSO Band`, `Last QSO Call`, `Stale` (Yes/No)
- **Smart CSV Filename** - Active filters are automatically embedded in the export filename (e.g., `dxcc-analysis_cw_confirmed_eu_20m.csv`)

### Modern Interface
- **Band Column Highlighting** - Active band filter highlights the selected column with a blue border and dims other bands for instant visual focus
- **Sticky Headers** - Keep columns visible while scrolling
- **Sticky Country Column** - Keep country names visible when scrolling horizontally
- **Responsive Design** - Works on desktop, tablet, and mobile devices
- **Configurable Pagination** - Choose 10, 15, 25, 50, or All entries per page; preference is remembered across sessions
- **File Info & Reload** - Displays loaded filename with quick reload button for re-importing
- **Column Configuration** - Show/hide individual band and confirmation columns; settings persist in localStorage
- **Keyboard Shortcuts** - `/` focuses search, `Esc` clears search, `←`/`→` navigates pages, `Ctrl+Shift+S` copies share link

### High Performance
- **Optimized for Large Logs** - Tested with 180,000+ QSOs with smooth performance
- **Efficient Parsing** - Regex-based ADIF tag extraction
- **Smart Memoization** - React hooks for performance optimization
- **Instant Results** - Real-time analysis and visualization

### Export & Share
- **CSV Export** - Download your analysis with current filters applied, RFC-4180 compliant (handles country names with commas); filename includes active filters
- **JSON Export** - Export filtered entity data as JSON for use with external tools
- **ADIF Export** - Export QSOs of filtered entities as ADIF file for re-import or sharing
- **Obsidian Export** - Export all worked DXCC entities as a ZIP file for direct import into an [Obsidian](https://obsidian.md) vault:
  - `DXCC/` — one `.md` per entity with YAML frontmatter, Obsidian callouts, band status table, QSL icons, and Wikipedia link
  - `DXCC Overview.md` — summary note with top 10 table and full entity list
  - `DXCC Overview - Not Worked.md` — all unworked active entities grouped by continent with Wikipedia links
  - `DXCC Dataview Queries.md` — 6 ready-to-use Dataview queries
  - Safe to re-export and overwrite; no user-editable sections in generated files
- **Wikipedia Links** *(NEW in v2.4.1)* - Clickable Wikipedia links for every DXCC entity in the table; Wikipedia URLs also included in CSV and JSON exports
- **Log4OM SQLite Import** *(NEW in v2.5.0)* - Direct import of Log4OM 2 database files without requiring an ADIF export; powered by sql.js (client-side WASM)
- **HRD Database Import** *(NEW in v2.5.1)* - Direct import of Ham Radio Deluxe `.hrdsql` logbook databases; auto-detected alongside Log4OM
- **DXKeeper Access Import** *(NEW in v2.6.0)* - Direct import of DXKeeper `.mdb`/`.accdb` Microsoft Access databases; pure JavaScript, no WASM required, works in standalone build
- **Share Link** - Copy a URL with all active filters encoded (Base64); recipients restore the exact same view
- **Print Report** - Professional print-friendly reports (A4 landscape), optionally with charts as first page; shows Last QSO date next to each country
- **Print Charts** - Print all 4 charts on a single A4 landscape page via dedicated button
- **PDF Generation** - Save reports as PDF via browser print dialog
- **Print-Only Filter Summary** - Active filters displayed in printed output
- **Preserved Filters** - Export and print respect all active filters including context-sensitive QSO counts and band status

## Live Demo

Try it now — no installation required:

**[▶ Launch DXCC Analyzer Pro](https://dirschedlf.github.io/Amateur-Radio-DXCC-Analyzer-Pro/)**

Just upload your ADIF file and start analyzing. Everything runs in your browser — no data is sent anywhere.

## Offline / Standalone Version

For use without an internet connection, a **single self-contained HTML file** is available as a release asset:

**[⬇ Download Standalone HTML](https://github.com/DirschedlF/Amateur-Radio-DXCC-Analyzer-Pro/releases/latest)**

Download `DXCC-Analyzer-Pro-vX.X.X-standalone.html`, save it anywhere on your computer, and open it directly in your browser. No server, no installation, no internet required — all JavaScript and CSS are inlined into the single file.

## Screenshots

### Dashboard with Charts
![DXCC Analyzer Charts View](docs/DXCC%20Analyzer%20Diagram%20View.png)
*Interactive charts showing DXCC progress by continent, band activity, confirmation platforms, and band × continent heatmap*

### Interactive Table View
![DXCC Analyzer Table View](docs/DXCC%20Analyzer%20List%20View.png)
*Sortable, filterable table with band-by-band confirmation status and Most Wanted rankings*

## Quick Start

### Prerequisites
- Node.js 18+ and npm

### Installation

```bash
# Clone the repository
git clone https://github.com/DirschedlF/Amateur-Radio-DXCC-Analyzer-Pro.git

# Navigate to project directory
cd "Amateur Radio DXCC Analyzer Pro"

# Install dependencies
npm install

# Start development server
npm run dev
```

The application will open at `http://localhost:3000`

### Build for Production

```bash
npm run build
```

The optimized build will be in the `dist/` directory.

## Usage

1. **Upload Your Logbook**
   - Click "Choose File" and select your ADIF file (.adi or .adif), Log4OM database (.SQLite), HRD logbook (.hrdsql), or DXKeeper database (.mdb/.accdb)
   - Supported formats: ADIF 3.x.x, Log4OM SQLite database, Ham Radio Deluxe database, DXKeeper Access database

2. **View Your Statistics**
   - Dashboard shows Total QSOs, DXCC Worked, DXCC Confirmed, DXCC Missing, and Confirmation Rate
   - All statistics update dynamically when filters are applied
   - "of X total" comparison shows absolute unfiltered values when filters are active

3. **Visualize Your Progress**
   - Click "Show Charts" to reveal interactive charts
   - View DXCC breakdown by continent, band activity, confirmation platforms, and band × continent heatmap
   - Charts update dynamically as you apply filters

4. **Explore Your Data**
   - Use the search bar to find specific countries, DXCC entities, or callsign prefixes (e.g., "VE", "P5", "KH7K")
   - Filter by status (All/Confirmed/Worked Only/Not Worked/All Entities), mode, operator, continent, confirmation platform, band, or date range
   - Use date presets (This Year, Last Year, Last 12 Months) or set a custom date range
   - Combine multiple filters for detailed analysis
   - Sort any column by clicking its header (including Most Wanted Rank for rarity-based sorting)
   - View mode-dependent Most Wanted rankings that automatically switch between Digital/CW/SSB/Mixed
   - Navigate through pages and adjust entries per page (10/15/25/50/All)

5. **Export & Share Results**
   - Click "CSV" to download your filtered analysis as spreadsheet (RFC-4180 compliant, includes filter info)
   - Click "JSON" to export filtered entity data for use with external tools
   - Click "ADIF" to export QSOs of filtered entities as ADIF file
   - Click "Share" (or `Ctrl+Shift+S`) to copy a URL with all active filters encoded — share your exact view with others
   - Click "Print Charts" to print the 4 charts on a single A4 page
   - Click "Print Report" to generate a professional print-friendly report (includes charts as first page when visible)
   - Save as PDF using your browser's print dialog
   - All exports and prints respect your current filters with context-sensitive data

6. **Customize Your View**
   - Click "Columns" to show/hide individual band and confirmation columns; settings are saved persistently
   - Use keyboard shortcuts: `/` to jump to search, `Esc` to clear search, `←`/`→` to navigate pages

## ADIF Field Support

### Database Import *(Log4OM v2.5.0+, HRD v2.5.1+, DXKeeper v2.6.0+)*

In addition to ADIF files, DXCC Analyzer Pro supports **direct import of logging software databases**:

**Log4OM 2** (`.SQLite`):

- **No ADIF export step needed** — open your Log4OM database directly
- **Native confirmation data** — reads Log4OM's JSON-structured confirmation records (LOTW, eQSL, QRZ.com, Paper QSL)

**Ham Radio Deluxe** (`.hrdsql`):

- **Direct logbook import** — open your HRD `.hrdsql` file without ADIF export
- **Standard confirmation fields** — reads LOTW, eQSL, QRZ, and Paper QSL status directly from HRD columns

**DXKeeper** (`.mdb` / `.accdb`):

- **Direct Access database import** — open your DXKeeper `.mdb` or `.accdb` file without ADIF export
- **Full confirmation support** — reads LOTW, eQSL, QRZ, and Paper QSL from `APP_DXKeeper_*` columns
- **Pure JavaScript** — no WebAssembly required; powered by mdb-reader; works in the standalone build
- **Tested with 173,000+ QSOs** — Access 97 through Access 2019 formats supported

**Common features:**

- **All filters supported** — mode, band, operator, date range, confirmation platform, continent
- **Auto-detection** — database type detected by file extension and table names
- **100% client-side** — your database never leaves your browser
- **Read-only access** — databases are never modified

### Required Fields
- `DXCC` - DXCC Entity ID (primary grouping key)
- `BAND` - Operating band

### Optional Fields
- `QSO_DATE` - QSO date in YYYYMMDD format (for date range filtering)
- `COUNTRY` - Country name (used as display name; resolved from built-in DXCC lookup table if missing)
- `CONT` - Continent code (resolved from built-in DXCC lookup table if missing)
- `MODE` - Operating mode (for mode filtering)
- `STATION_CALLSIGN` - Station callsign used (for operator filtering)
- `OPERATOR` - Operator callsign (fallback for operator filtering)
- `LOTW_QSL_RCVD` - LOTW confirmation status
- `EQSL_QSL_RCVD` - eQSL confirmation status
- `QSL_RCVD` - Paper QSL confirmation status
- `QRZCOM_QSL_RCVD` / `QRZ_QSL_RCVD` / `QRZCOM_QSO_DOWNLOAD_STATUS` - QRZ.com confirmation

**Note:** `QRZCOM_QSO_UPLOAD_STATUS` is intentionally **not** used for confirmation detection — it only indicates that a QSO was uploaded to QRZ.com, not that it was confirmed by the other station.

### Confirmation Logic
A QSO is marked as **Confirmed** if ANY confirmation field contains `Y` (Yes) or `V` (Verified):
- LOTW: `LOTW_QSL_RCVD = Y` or `V`
- eQSL: `EQSL_QSL_RCVD = Y` or `V`
- Paper: `QSL_RCVD = Y` or `V`
- QRZ.com: `QRZCOM_QSL_RCVD = Y` or `V`, `QRZ_QSL_RCVD = Y` or `V`, `QRZCOM_QSO_DOWNLOAD_STATUS = Y` or `V`

### Mode Categorization
QSOs are automatically categorized by operating mode:
- **SSB**: USB, LSB, AM
- **CW**: Morse code (CW)
- **Digital**: FT8, FT4, VARA HF, RTTY, PSK31, PSK63, JT65, JT9, WINMOR, ARDOP, PACTOR, and other HF digital modes
- **Unknown**: VHF/UHF modes (FM, DMR) and other modes not categorized above

### Most Wanted DXCC Rankings

The analyzer integrates **German DX Foundation (GDXF) Most Wanted** survey data to show how rare each DXCC entity is:

- **Mode-Dependent Rankings** - Rankings automatically switch based on your active mode filter:
  - **Digital Mode** → Shows Digital.csv rankings (FT8, RTTY, PSK, etc.)
  - **CW Mode** → Shows CW.csv rankings (Morse code)
  - **SSB Mode** → Shows Phone.csv rankings (voice modes)
  - **All Modes** → Shows Mixed.csv rankings (combined data)

- **Ranking Scale**: 1-340 (1 = most wanted/rarest, 340 = least wanted/most common)

- **Callsign Prefixes**: Each DXCC entity displays its main callsign prefix (e.g., P5, BS7, VE, KH7K)

- **Search by Prefix**: Use the search bar to find entities by callsign prefix (e.g., search "P5" to find North Korea)

- **Sortable Columns**: Click "MW Rank" to sort by rarity (ascending = rarest first)

- **Automatic Fallback**: If an entity has no ranking in the selected mode (e.g., UN HQ in Digital mode), it falls back to Mixed.csv data

**Example Rankings** (vary by mode):
| Entity | DXCC | Prefix | Digital Rank | CW Rank | SSB Rank | Mixed Rank |
|--------|------|--------|--------------|---------|----------|------------|
| North Korea | 344 | P5 | 9 | 1 | 1 | 1 |
| Scarborough Reef | 506 | BS7 | 1 | 7 | 5 | 5 |
| Kure Island | 138 | KH7K | 3 | 3 | 2 | 2 |

*Data source: [GDXF Most Wanted 2024 - Germany](https://gdxf.de/mostwanted/index.php?year=2024) by German DX Foundation (340 active DXCC entities)*

## Logging Software Compatibility

The analyzer supports QRZ.com confirmation fields from multiple logging applications:

| Software | QRZ Fields Recognized |
|----------|----------------------|
| **Log4OM** | `QRZCOM_QSO_DOWNLOAD_STATUS`, `QRZ_QSL_RCVD` |
| **WaveLog** | `QRZCOM_QSO_DOWNLOAD_STATUS` |
| **Standard ADIF** | `QRZCOM_QSL_RCVD` |

Country names and continents are automatically resolved from the built-in DXCC lookup table when ADIF files do not contain `COUNTRY` or `CONT` fields (common with Logger32, WSJT-X, N1MM, and WaveLog exports).

### Tested ADIF Sources

| Source | Status | Notes |
|--------|--------|-------|
| **Log4OM** Export | ✅ Works | Full support including Log4OM-specific QRZ fields |
| **Log4OM** SQLite DB | ✅ Works | Direct database import (new in v2.5.0), no ADIF export needed |
| **Ham Radio Deluxe** `.hrdsql` DB | ✅ Works | Direct database import (new in v2.5.1), no ADIF export needed |
| **DXKeeper** `.mdb`/`.accdb` DB | ✅ Works | Direct Access database import (new in v2.6.0), no ADIF export needed |
| **WaveLog** Export | ✅ Works | Country/continent resolved via built-in lookup table |
| **QRZ.com** Export | ✅ Works | QRZ confirmation fields fully recognized |
| **LOTW** Export | ✅ Works | LOTW confirmation status correctly detected |
| **Club Log** Export | ✅ Works | Confirmations displayed as Paper QSL |
| **Ham Radio Deluxe** ADIF Export | ✅ Works | Full ADIF support |
| **World Radio League** Export | ⚠️ Partial | Works, but no confirmation status included — all QSOs shown as Worked only |
| **WSJT-X** Log (wsjtx_log.adi) | ❌ Not supported | WSJT-X ADIF logs do not include the DXCC entity field, which is required for analysis |
| **eQSL** Export | ❌ Not supported | eQSL ADIF exports do not include the DXCC entity field, which is required for analysis |

### Tested Log Sizes

- Successfully tested with logs containing up to **170,000+ QSO records**
- QSO history dating back to **1976**
- Includes handling of **deleted DXCC entities** (e.g., German Democratic Republic, Canal Zone)

## Technology Stack

- **React 18** - Modern UI framework with hooks
- **Vite 7** - Lightning-fast build tool and dev server
- **Tailwind CSS** - Utility-first CSS framework
- **Recharts** - Composable charting library built on React and D3
- **Lucide React** - Beautiful, consistent icons
- **JavaScript ES6+** - Modern JavaScript features

## Project Structure

```
Amateur Radio DXCC Analyzer Pro/
├── src/
│   ├── components/
│   │   └── DXCCAnalyzer.jsx    # Main application component (~1500 lines)
│   ├── utils/
│   │   ├── dxccEntities.js      # DXCC entity lookup table (ADIF 3.1.6, ~400 entities)
│   │   │                        # Exports: lookupDXCC(), getAllActiveDXCC(), getWikipediaUrl()
│   │   ├── challenge.js         # DXCC Challenge band points (pure helpers + unit tests in challenge.test.js)
│   │   ├── mostWantedData.js    # Most Wanted rankings integration (GDXF data)
│   │   ├── Digital.csv          # Most Wanted rankings for Digital modes (340 entities)
│   │   ├── CW.csv               # Most Wanted rankings for CW (340 entities)
│   │   ├── Phone.csv            # Most Wanted rankings for SSB/Phone (340 entities)
│   │   └── Mixed.csv            # Most Wanted rankings for all modes (340 entities)
│   ├── hooks/                   # Custom React hooks (future)
│   ├── App.jsx                  # Root component
│   ├── main.jsx                 # Application entry point
│   └── index.css                # Global styles with Tailwind & print
├── docs/                        # Public documentation (GitHub)
│   ├── README.md                # Documentation overview
│   ├── DESIGN_DECISIONS.md      # Architecture Decision Records (ADR)
│   ├── ELEVATOR_PITCH.md        # Project overview (English)
│   └── ELEVATOR_PITCH_DE.md     # Project overview (German)
├── public/                      # Static assets
├── index.html                   # HTML template
├── package.json                 # Dependencies and scripts
├── vite.config.js              # Vite configuration
├── tailwind.config.js          # Tailwind CSS configuration
├── CLAUDE.md                    # AI assistant guidance (detailed architecture)
└── README.md                    # This file
```

## Development

### Available Scripts

- `npm run dev` - Start development server with hot reload
- `npm run build` - Build optimized production bundle
- `npm run preview` - Preview production build locally
- `npm run lint` - Run ESLint to check code quality
- `npm test` - Run unit tests (Node's built-in test runner)

### Code Architecture

The application uses a **single-file component architecture** for the main analyzer:

1. **ADIF Parser** - Regex-based extraction of ADIF tags
2. **SQLite Parser** - Log4OM and HRD database reader via sql.js WASM (auto-detected by table names)
3. **Access Parser** - DXKeeper `.mdb`/`.accdb` reader via mdb-reader (pure JS, no WASM)
4. **Analysis Engine** - Band matrix calculation with per-band/per-platform QSO tracking and confirmation logic
5. **Display Helpers** - Context-sensitive functions (`getDisplayQsos`, `getDisplayBandStatus`, `getDisplayConfirmation`) that adapt output to active filters
6. **Chart Data Aggregation** - Memoized computation of continent breakdown, band activity, platform comparison, and band × continent heatmap data (respects column visibility)
7. **React Components** - UI rendering with hooks for state management
8. **Export Module** - CSV (RFC-4180), JSON, and ADIF export from filtered data
9. **Share Module** - URL-based filter state encoding/decoding (Base64)
10. **Column Config Module** - Persistent band/confirmation column visibility via localStorage

See `CLAUDE.md` for detailed architecture documentation.

## Performance Considerations

- **Optimized Parsing**: Efficient regex patterns avoid backtracking
- **Memoized Calculations**: `useMemo` prevents unnecessary re-renders
- **Pagination**: Configurable items per page (default 15) keeps DOM size manageable
- **Incremental Rendering**: Large logs are processed without blocking the UI

Tested with logs containing over 180,000 QSOs with smooth performance.

## Browser Compatibility

- Chrome/Edge 90+
- Firefox 88+
- Safari 14+
- Opera 76+

Requires modern browser with ES6+ support and FileReader API.

## Contributing

Contributions are welcome! Please feel free to submit issues or pull requests.

### Development Guidelines

1. Maintain the single-file component architecture
2. Preserve client-side-only processing (no API calls)
3. Test with large ADIF files (100,000+ QSOs)
4. Follow existing code style (ESLint configuration)
5. Update CLAUDE.md for architectural changes

## License

MIT License - See LICENSE file for details

**📖 What does the MIT License mean for you?** Read our plain-language explanation: [MIT License Explained](docs/MIT_LICENSE_EXPLAINED.md) (German)

## Author

**Fritz Dirschedl (DK9RC)**
- QRZ.com: [DK9RC](https://www.qrz.com/db/DK9RC)
- GitHub: [@DirschedlF](https://github.com/DirschedlF)
- Repository: [Amateur-Radio-DXCC-Analyzer-Pro](https://github.com/DirschedlF/Amateur-Radio-DXCC-Analyzer-Pro)

## Acknowledgments

- Built for the amateur radio community
- ADIF format specification by ADIF.org
- Inspired by the need for privacy-preserving logbook analysis tools

## Support

For questions, issues, or feature requests, please open an issue on GitHub.

## Roadmap

Future enhancements under consideration:
- [x] 160m, 60m, and 6m band support
- [x] Visual charts and graphs (continent breakdown, band activity, confirmation platforms, band × continent heatmap)
- [x] Built-in DXCC entity lookup table with deleted entity detection
- [x] WaveLog QRZ.com confirmation field support
- [x] Most Wanted DXCC rankings integration (GDXF data)
- [x] Mode-dependent Most Wanted rankings (Digital/CW/SSB/Mixed)
- [x] Callsign prefix display for all DXCC entities
- [x] Prefix-based search functionality
- [ ] Dark/Light theme toggle
- [ ] Multi-file comparison
- [x] Print-friendly report generation
- [x] Mode-specific analysis (SSB, CW, Digital)
- [x] 80m, 160m, 60m, 6m band support
- [x] Column sorting with smart default directions
- [x] Continent filter
- [x] Confirmation platform filter (LOTW, eQSL, QRZ, Paper)
- [x] Band filter
- [x] Operator/callsign filter
- [x] Context-sensitive filter interaction
- [x] Active filter tags with reset
- [x] Filter-aware dashboard statistics
- [x] Results counter
- [x] CSV export with filter info
- [x] Print-only filter summary
- [x] Configurable pagination (10/15/25/50/All)
- [x] Filename display with reload button
- [x] Date range filter with presets and custom range
- [x] Not Worked / All Entities status views
- [x] DXCC Missing dashboard counter
- [x] Continent lookup table priority over ADIF data for reliability
- [x] Unfiltered totals comparison in dashboard ("of X total")
- [x] Printable charts (dedicated "Print Charts" button + charts in Print Report)
- [x] Band column highlighting when band filter is active
- [x] Obsidian vault export (ZIP with entity notes, overview, not-worked list, Dataview queries)
- [x] Wikipedia links in table, CSV, and JSON export (curated slugs for all special cases)
- [x] Log4OM SQLite direct import (no ADIF export step required)
- [x] Ham Radio Deluxe (.hrdsql) direct database import with auto-detection
- [x] DXKeeper (.mdb/.accdb) Access database direct import (pure JS, works in standalone)

---

**73 de DK9RC**

*Happy DXing!*
