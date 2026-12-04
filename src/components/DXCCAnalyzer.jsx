import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { Upload, Download, Search, Filter, Printer, ChevronUp, ChevronDown, X, BarChart3, RefreshCw, Calendar, Share2, Eye, EyeOff, FileJson, Radio, Clock, BookOpen } from 'lucide-react'
import { Cell, BarChart, Bar, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { lookupDXCC, getAllActiveDXCC, getWikipediaUrl } from '../utils/dxccEntities'
import { getMostWantedData, getDXCCPrefix } from '../utils/mostWantedData'
import { getCoordinates, hasSpecificCoordinates } from '../utils/dxccCoordinates'
import { CHALLENGE_BANDS, getConfirmFlags, matchesPlatform, buildCumulativeSeries, computeChallengeStats, computeChallengeTimeline } from '../utils/challenge'
import DXCCWorldMap from './DXCCWorldMap'
import initSqlJs from 'sql.js'
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
// mdb-reader and buffer are dynamically imported in parseDXKeeperFile() to avoid
// Node.js global polyfill issues on initial page load

/**
 * DXCC Analyzer Pro - Main Component
 *
 * Single-file component for analyzing ADIF amateur radio logbooks.
 * Tracks DXCC entities across multiple bands with confirmation status.
 */
// Current DXCC entity? Unknown IDs (e.g. 0 = maritime mobile) and deleted entities are not.
// Used for DXCC Challenge band points, which only count current entities.
const isActiveEntity = (id) => {
  const e = lookupDXCC(id)
  return !!e && !e.deleted
}

// Global search: country name, DXCC ID, or callsign prefix (term already lower-cased)
const matchesSearch = (id, data, term) =>
  data.country.toLowerCase().includes(term) ||
  id.includes(term) ||
  (data.prefix && data.prefix.toLowerCase().includes(term))

function DXCCAnalyzer() {
  const [logData, setLogData] = useState(null)
  const [fileName, setFileName] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [filterStatus, setFilterStatus] = useState('all') // 'all', 'confirmed', 'worked'
  const [filterMode, setFilterMode] = useState('all') // 'all', 'ssb', 'cw', 'digital'
  const [filterOperator, setFilterOperator] = useState('all')
  const [filterContinent, setFilterContinent] = useState('all')
  const [filterConfirmation, setFilterConfirmation] = useState('all')
  const [filterBand, setFilterBand] = useState('all')
  const [sortColumn, setSortColumn] = useState('country')
  const [sortDirection, setSortDirection] = useState('asc')
  const [currentPage, setCurrentPage] = useState(1)
  const [showCharts, setShowCharts] = useState(false)
  const [printMode, setPrintMode] = useState('none') // 'none' | 'charts' | 'report'
  const containerRef = useRef(null)
  const [itemsPerPage, setItemsPerPage] = useState(() => {
    try { const v = Number(localStorage.getItem('dxcc-items-per-page')); return [10,15,25,50,0].includes(v) ? v : 15 } catch { return 15 }
  })
  const [filterDatePreset, setFilterDatePreset] = useState('all') // 'all', 'thisyear', 'lastyear', 'last12m', 'custom'
  const [filterDateFrom, setFilterDateFrom] = useState('')   // 'YYYY-MM-DD' format for <input type="date">
  const [filterDateTo, setFilterDateTo] = useState('')       // 'YYYY-MM-DD' format for <input type="date">
  const [shareCopied, setShareCopied] = useState(false)      // Share button feedback
  const [showColumnConfig, setShowColumnConfig] = useState(false) // Column config panel visibility
  const [filterSnrRcvd, setFilterSnrRcvd] = useState('all')  // RX SNR filter (my reception)
  const [filterSnrSent, setFilterSnrSent] = useState('all')  // TX SNR filter (their reception of me)

  // Supported bands
  const BANDS = ['160m', '80m', '60m', '40m', '30m', '20m', '17m', '15m', '12m', '10m', '6m']

  // --- Feature 11: Column visibility (localStorage persisted) ---
  const ALL_BAND_COLUMNS = BANDS
  const ALL_CONFIRM_COLUMNS = ['lotw', 'eqsl', 'qrz', 'qsl']
  const CONFIRM_LABELS = { lotw: 'LOTW', eqsl: 'eQSL', qrz: 'QRZ', qsl: 'QSL' }

  // Confirmation-platform filter values: the four real platforms plus the ARRL-DXCC
  // composite "lotwqsl" — award credit is granted for a LoTW match OR a paper QSL card,
  // so this option matches an entity/band confirmed by either.
  const CONFIRM_FILTER_LABELS = { lotw: 'LOTW', eqsl: 'eQSL', qrz: 'QRZ', qsl: 'QSL', lotwqsl: 'LOTW + QSL' }

  // Does a confirmation record satisfy the platform filter? `rec` is the entity `data`
  // object or a `data.bandConfirmations[band]` object; both carry lotw/eqsl/qrz/qsl booleans.
  const confirmMatches = (rec, platform) => matchesPlatform(rec, platform)


  const loadColumnVisibility = () => {
    try {
      const stored = localStorage.getItem('dxcc-hidden-columns')
      return stored ? new Set(JSON.parse(stored)) : new Set()
    } catch { return new Set() }
  }
  const [hiddenColumns, setHiddenColumns] = useState(() => loadColumnVisibility())

  const toggleColumn = (col) => {
    setHiddenColumns(prev => {
      const next = new Set(prev)
      if (next.has(col)) next.delete(col)
      else next.add(col)
      try { localStorage.setItem('dxcc-hidden-columns', JSON.stringify([...next])) } catch {}
      return next
    })
  }
  const visibleBands = ALL_BAND_COLUMNS.filter(b => !hiddenColumns.has(b))
  const visibleConfirm = ALL_CONFIRM_COLUMNS.filter(c => !hiddenColumns.has(c))

  // Mode categories (HF modes only - VHF/UHF modes like FM, DMR excluded)
  const MODE_CATEGORIES = {
    ssb: ['SSB', 'USB', 'LSB', 'AM'],
    cw: ['CW'],
    digital: [
      // WSJT-X Modes
      'FT8', 'FT4', 'JT65', 'JT9', 'JT4', 'WSPR', 'Q65',
      // RTTY & PSK
      'RTTY', 'PSK', 'PSK31', 'PSK63', 'PSK125', 'QPSK', 'BPSK',
      // Other Digital
      'MFSK', 'OLIVIA', 'CONTESTIA', 'HELL', 'MT63', 'DOMINO', 'THROB',
      // Winlink & Data Modes
      'VARA', 'WINMOR', 'ARDOP', 'PACTOR',
      // Packet & APRS
      'PACKET', 'APRS', 'AX25',
      // Other HF Digital
      'FSK', 'AFSK'
    ]
  }

  /**
   * Categorize mode into SSB, CW, or Digital
   * @param {string} mode - Mode from ADIF
   * @returns {string} Category: 'ssb', 'cw', 'digital', or 'unknown'
   */
  const categorizeMode = (mode) => {
    if (!mode) return 'unknown'
    const upperMode = mode.toUpperCase().trim()

    // Check digital modes first (more specific)
    for (const digitalMode of MODE_CATEGORIES.digital) {
      if (upperMode === digitalMode || upperMode.startsWith(digitalMode + ' ') || upperMode.includes(digitalMode)) {
        return 'digital'
      }
    }

    // Then check CW
    if (upperMode === 'CW' || upperMode.startsWith('CW ')) {
      return 'cw'
    }

    // Finally check SSB modes
    for (const ssbMode of MODE_CATEGORIES.ssb) {
      if (upperMode === ssbMode || upperMode.startsWith(ssbMode + ' ')) {
        return 'ssb'
      }
    }

    return 'unknown'
  }

  /**
   * Get date range boundaries for a preset
   * @param {string} preset - Date preset: 'all', 'thisyear', 'lastyear', 'last12m', 'custom'
   * @returns {Object} { from: 'YYYYMMDD'|null, to: 'YYYYMMDD'|null }
   */
  const getDateRange = (preset) => {
    const now = new Date()
    const year = now.getFullYear()
    const pad = (n) => String(n).padStart(2, '0')

    switch (preset) {
      case 'thisyear':
        return { from: `${year}0101`, to: `${year}1231` }
      case 'lastyear':
        return { from: `${year - 1}0101`, to: `${year - 1}1231` }
      case 'last12m': {
        const toDate = `${year}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
        const fromDate = new Date(now)
        fromDate.setFullYear(fromDate.getFullYear() - 1)
        const fromStr = `${fromDate.getFullYear()}${pad(fromDate.getMonth() + 1)}${pad(fromDate.getDate())}`
        return { from: fromStr, to: toDate }
      }
      case 'custom':
        return {
          from: filterDateFrom ? filterDateFrom.replace(/-/g, '') : null,
          to: filterDateTo ? filterDateTo.replace(/-/g, '') : null
        }
      default: // 'all'
        return { from: null, to: null }
    }
  }

  /**
   * Parse ADIF file content
   * @param {string} content - Raw ADIF file content
   * @returns {Array} Array of QSO objects
   */
  const parseADIF = (content) => {
    const qsos = []
    const adifTagRegex = /<(\w+):(\d+)(?::(\w))?>([^<]*)/gi

    // Split by <EOR> or <eor> to get individual records
    const records = content.split(/<eor>/i)

    records.forEach(record => {
      if (!record.trim()) return

      const qso = {}
      let match

      // Extract all fields from the record
      while ((match = adifTagRegex.exec(record)) !== null) {
        const fieldName = match[1].toUpperCase()
        const declaredLength = parseInt(match[2], 10)
        const rawValue = match[4]
        // Respect ADIF declared field length to avoid capturing extra data
        const value = (declaredLength > 0 && rawValue.length > declaredLength)
          ? rawValue.substring(0, declaredLength).trim()
          : rawValue.trim()
        qso[fieldName] = value
      }

      if (Object.keys(qso).length > 0) {
        qsos.push(qso)
      }
    })

    return qsos
  }

  /**
   * Parse a Log4OM 2 SQLite database file (.SQLite) and return QSO array
   * compatible with parseADIF() output format.
   * @param {ArrayBuffer} buffer - Raw file bytes
   * @returns {Promise<Array>} Array of QSO objects
   */
  /**
   * Open a SQLite database read-only with integrity check.
   * @param {ArrayBuffer} buffer - Raw file bytes
   * @returns {Promise<{db: object, tableNames: string[]}>}
   */
  const openSQLiteDB = async (buffer) => {
    const SQL = await initSqlJs({
      locateFile: () => sqlWasmUrl
    })
    const db = new SQL.Database(new Uint8Array(buffer))
    db.run('PRAGMA query_only = ON')

    // Verify database integrity (detects corruption from concurrent writes)
    const intCheck = db.exec('PRAGMA integrity_check')
    if (intCheck.length && intCheck[0].values[0][0] !== 'ok') {
      db.close()
      throw new Error('SQLite integrity check failed — the database may have been modified during read. Please try again or use a copy of the file.')
    }

    const tables = db.exec("SELECT name FROM sqlite_master WHERE type='table'")
    const tableNames = tables.length ? tables[0].values.map(r => r[0]) : []
    return { db, tableNames }
  }

  /**
   * Discover columns in a table with case-insensitive matching.
   * @returns {{ selectCols: string[], idx: object, dbColumns: string[] }}
   */
  const discoverColumns = (db, tableName, neededCols) => {
    const schemaResult = db.exec(`PRAGMA table_info('${tableName}')`)
    if (!schemaResult.length) return null
    const dbColumns = schemaResult[0].values.map(row => row[1])
    const colMap = {}
    dbColumns.forEach(col => { colMap[col.toLowerCase()] = col })
    const findCol = (name) => colMap[name.toLowerCase()] || null
    const selectCols = neededCols.map(c => findCol(c)).filter(Boolean)
    const idx = {}
    selectCols.forEach((col, i) => { idx[col.toLowerCase()] = i })
    return { selectCols, idx, dbColumns, findCol }
  }

  /**
   * Parse a Log4OM 2 SQLite database (.SQLite) — table "Log" with JSON confirmations.
   */
  const parseLog4OM = (db, schema) => {
    const { selectCols, idx } = schema
    const CT_MAP = {
      'LOTW':   'LOTW_QSL_RCVD',
      'EQSL':   'EQSL_QSL_RCVD',
      'QSL':    'QSL_RCVD',
      'QRZCOM': 'QRZCOM_QSL_RCVD',
    }

    const result = db.exec(`SELECT ${selectCols.map(c => `"${c}"`).join(', ')} FROM Log`)
    if (!result.length) return []

    const qsos = []
    result[0].values.forEach(row => {
      const dxcc = row[idx.dxcc]
      if (!dxcc) return

      const qso = {
        DXCC:             String(dxcc),
        COUNTRY:          row[idx.country] || '',
        BAND:             (row[idx.band] || '').toLowerCase(),
        CONT:             row[idx.cont] || '',
        MODE:             row[idx.mode] || '',
        // Worked station's callsign — Log4OM 2 names this column "Callsign"; older/other
        // schemas may use "Call". Fall back across both.
        CALL:             row[idx.callsign] || row[idx.call] || '',
        STATION_CALLSIGN: row[idx.stationcallsign] || '',
        OPERATOR:         row[idx.operator] || '',
        RST_SENT:         row[idx.rstsent] || '',
        RST_RCVD:         row[idx.rstrcvd] || '',
      }

      // Convert ISO datetime "2024-10-04 07:00:00Z" → YYYYMMDD
      const rawDate = row[idx.qsodate] || ''
      qso.QSO_DATE = rawDate.replace(/^(\d{4})-(\d{2})-(\d{2}).*$/, '$1$2$3')

      // Parse confirmation JSON array
      const confJson = row[idx.qsoconfirmations]
      if (confJson) {
        try {
          const confs = JSON.parse(confJson)
          confs.forEach(c => {
            const field = CT_MAP[c.CT]
            if (field) qso[field] = c.R === 'Yes' ? 'Y' : 'N'
          })
        } catch { /* malformed JSON — skip confirmations */ }
      }

      qsos.push(qso)
    })
    return qsos
  }

  /**
   * Parse a Ham Radio Deluxe database (.hrdsql) — table "TABLE_HRD_CONTACTS_V07"
   * with COL_ prefixed columns mapping directly to ADIF field names.
   */
  const parseHRD = (db, schema) => {
    const { selectCols, idx } = schema

    const result = db.exec(`SELECT ${selectCols.map(c => `"${c}"`).join(', ')} FROM TABLE_HRD_CONTACTS_V07`)
    if (!result.length) return []

    const qsos = []
    result[0].values.forEach(row => {
      const dxcc = row[idx.col_dxcc]
      if (!dxcc) return

      const qso = {
        DXCC:                        String(dxcc),
        COUNTRY:                     row[idx.col_country] || '',
        BAND:                        (row[idx.col_band] || '').toLowerCase(),
        CONT:                        row[idx.col_cont] || '',
        MODE:                        row[idx.col_mode] || '',
        CALL:                        row[idx.col_call] || '',
        STATION_CALLSIGN:            row[idx.col_station_callsign] || '',
        OPERATOR:                    row[idx.col_operator] || '',
        LOTW_QSL_RCVD:               row[idx.col_lotw_qsl_rcvd] || '',
        EQSL_QSL_RCVD:               row[idx.col_eqsl_qsl_rcvd] || '',
        QSL_RCVD:                    row[idx.col_qsl_rcvd] || '',
        QRZCOM_QSO_DOWNLOAD_STATUS:  row[idx.col_qrzcom_qso_download_status] || '',
        RST_SENT:                    row[idx.col_rst_sent] || '',
        RST_RCVD:                    row[idx.col_rst_rcvd] || '',
      }

      // Convert ISO date "2024-10-08" → YYYYMMDD
      const rawDate = row[idx.col_qso_date] || ''
      qso.QSO_DATE = rawDate.replace(/-/g, '')

      qsos.push(qso)
    })
    return qsos
  }

  /**
   * Parse a SQLite database file — auto-detects Log4OM (.SQLite) and HRD (.hrdsql).
   * @param {ArrayBuffer} buffer - Raw file bytes
   * @returns {Promise<Array>} Array of QSO objects
   */
  const parseSQLiteFile = async (buffer) => {
    const { db, tableNames } = await openSQLiteDB(buffer)

    try {
      // Detect database type by table names
      const isHRD = tableNames.some(t => t.toUpperCase().startsWith('TABLE_HRD_CONTACTS'))
      const isLog4OM = tableNames.some(t => t === 'Log')

      if (isHRD) {
        const hrdTable = tableNames.find(t => t.toUpperCase().startsWith('TABLE_HRD_CONTACTS'))
        const neededCols = [
          'COL_DXCC', 'COL_COUNTRY', 'COL_BAND', 'COL_CONT', 'COL_QSO_DATE',
          'COL_MODE', 'COL_CALL', 'COL_STATION_CALLSIGN', 'COL_OPERATOR',
          'COL_LOTW_QSL_RCVD', 'COL_EQSL_QSL_RCVD', 'COL_QSL_RCVD',
          'COL_QRZCOM_QSO_DOWNLOAD_STATUS',
          'COL_RST_SENT', 'COL_RST_RCVD'
        ]
        const schema = discoverColumns(db, hrdTable, neededCols)
        if (!schema || !schema.findCol('COL_DXCC')) {
          throw new Error('Required column "COL_DXCC" not found in ' + hrdTable)
        }
        return parseHRD(db, schema)
      }

      if (isLog4OM) {
        const neededCols = ['dxcc', 'country', 'band', 'cont', 'qsodate', 'mode', 'callsign', 'call', 'stationcallsign', 'operator', 'qsoconfirmations', 'rstsent', 'rstrcvd']
        const schema = discoverColumns(db, 'Log', neededCols)
        if (!schema || !schema.findCol('dxcc')) {
          throw new Error('Required column "dxcc" not found in Log table')
        }
        if (!schema.findCol('callsign') && !schema.findCol('call')) {
          console.warn('[Log4OM] no worked-callsign column found. Available columns:', schema.dbColumns)
        }
        return parseLog4OM(db, schema)
      }

      throw new Error('Unsupported database format. Expected Log4OM (table "Log") or HRD (table "TABLE_HRD_CONTACTS_V07"). Found tables: ' + tableNames.join(', '))
    } finally {
      db.close()
    }
  }

  /**
   * Parse a DXKeeper Access database (.mdb/.accdb) — table "QSOs"
   * Field mapping: DXCCID→DXCC, Band(→lowercase)→BAND, QSO_Begin(Date)→QSO_DATE,
   *   Mode→MODE, CONT→CONT, STATION_CALLSIGN, Operator→OPERATOR,
   *   APP_DXKeeper_LotW_QSL_RCVD→LOTW_QSL_RCVD, APP_DXKeeper_EQSL_QSL_RCVD→EQSL_QSL_RCVD,
   *   QSL_Rcvd→QSL_RCVD, APP_DXKeeper_QRZcom_QSL_Rcvd→QRZCOM_QSL_RCVD
   *
   * Safety: Read-only by design.
   *   - The browser FileReader API provides an in-memory ArrayBuffer copy; no file handle is retained.
   *   - mdb-reader parses the Access binary format in pure JavaScript without the Jet/ACE engine,
   *     so no lock files (.ldb/.laccdb) are created and no write-back to disk occurs.
   *   - The original database file is never modified (mtime/ctime unchanged).
   *
   * @param {ArrayBuffer} arrayBuffer - Raw file bytes (in-memory copy from FileReader)
   * @returns {Promise<Array>} Array of QSO objects compatible with parseADIF() output
   */
  const parseDXKeeperFile = async (arrayBuffer) => {
    const { default: MDBReader } = await import('mdb-reader')
    const buf = globalThis.Buffer.from(new Uint8Array(arrayBuffer))
    const reader = new MDBReader(buf)
    const tableNames = reader.getTableNames()

    if (!tableNames.includes('QSOs')) {
      throw new Error(
        'Unsupported Access database format. Expected DXKeeper (table "QSOs"). ' +
        'Found tables: ' + tableNames.join(', ')
      )
    }

    const table = reader.getTable('QSOs')
    const rows = table.getData()

    return rows.map(row => {
      // Convert JS Date → YYYYMMDD; DXKeeper uses year 4000 as null-date placeholder
      const date = row['QSO_Begin']
      let qsoDate = ''
      if (date instanceof Date && date.getFullYear() < 3000) {
        const y = date.getUTCFullYear()
        const m = String(date.getUTCMonth() + 1).padStart(2, '0')
        const d = String(date.getUTCDate()).padStart(2, '0')
        qsoDate = `${y}${m}${d}`
      }

      return {
        DXCC:            row['DXCCID']?.toString()                  || '',
        COUNTRY:         '',  // resolved from DXCC ID via lookupDXCC() in analyzeQSOs()
        BAND:            row['Band']?.toLowerCase()                  || '',  // "17M" → "17m"
        CONT:            row['CONT']                                  || '',
        QSO_DATE:        qsoDate,
        MODE:            row['Mode']                                  || '',
        CALL:            row['Call'] || row['CALL']                   || '',  // DXKeeper column is "Call"
        STATION_CALLSIGN: row['STATION_CALLSIGN']                    || '',
        OPERATOR:        row['Operator']                              || '',
        LOTW_QSL_RCVD:   row['APP_DXKeeper_LotW_QSL_RCVD']         || '',
        EQSL_QSL_RCVD:   row['APP_DXKeeper_EQSL_QSL_RCVD']         || '',
        QSL_RCVD:        row['QSL_Rcvd']                             || '',
        QRZCOM_QSL_RCVD: row['APP_DXKeeper_QRZcom_QSL_Rcvd']       || '',
        RST_SENT:        row['RST_Sent']                             || '',
        RST_RCVD:        row['RST_Rcvd']                             || '',
      }
    })
  }

  /**
   * Check if a QSO is confirmed
   * @param {Object} qso - QSO record
   * @returns {boolean} True if confirmed
   */
  const isConfirmed = (qso) => {
    const confirmFields = [
      'LOTW_QSL_RCVD',
      'EQSL_QSL_RCVD',
      'QSL_RCVD',
      'QRZCOM_QSL_RCVD',
      'QRZ_QSL_RCVD',
      'QRZCOM_QSO_DOWNLOAD_STATUS'
      // Note: QRZCOM_QSO_UPLOAD_STATUS is intentionally excluded - it only means
      // "uploaded to QRZ" not "confirmed by QRZ". Upload ≠ Confirmation.
    ]

    return confirmFields.some(field =>
      ['Y', 'V'].includes(qso[field]?.toUpperCase())
    )
  }

  // Format YYYYMMDD → YYYY-MM-DD for display
  const formatQsoDate = (yyyymmdd) => {
    if (!yyyymmdd || yyyymmdd.length !== 8) return null
    return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`
  }

  // Returns true if the given YYYYMMDD date is more than 5 years ago
  const isOlderThan5Years = (yyyymmdd) => {
    if (!yyyymmdd) return false
    const year = parseInt(yyyymmdd.slice(0, 4), 10)
    const month = parseInt(yyyymmdd.slice(4, 6), 10) - 1
    const day = parseInt(yyyymmdd.slice(6, 8), 10)
    const qsoDate = new Date(year, month, day)
    const fiveYearsAgo = new Date()
    fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5)
    return qsoDate < fiveYearsAgo
  }

  // Max QSO lines to list in a band badge's hover tooltip before collapsing the rest
  const MAX_TOOLTIP_QSOS = 15

  /**
   * Build the multi-line native-title tooltip for a Worked/Confirmed band badge:
   * every QSO on that band as "YYYY-MM-DD  CALL  (✓ if confirmed)", newest first,
   * capped at MAX_TOOLTIP_QSOS with an "…and N more" line.
   * @param {Array<{call: string|null, date: string|null, confirmed: boolean, lotw: boolean, eqsl: boolean, qsl: boolean, qrz: boolean}>} qsoList
   * @param {boolean} stale - append the "no confirmation in 5+ years" note
   * @param {string} platform - active confirmation-platform filter; when not 'all',
   *   the ✓ marks confirmation on that platform (or the "lotwqsl" composite) rather than any platform
   * @returns {string|undefined} tooltip text, or undefined when there is nothing to show
   */
  const buildBandQsoTooltip = (qsoList, stale, platform) => {
    if (!qsoList || qsoList.length === 0) return undefined
    const byPlatform = platform && platform !== 'all'
    const sorted = [...qsoList].sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    const lines = sorted.slice(0, MAX_TOOLTIP_QSOS).map(q => {
      const d = formatQsoDate(q.date) || 'unknown date'
      const confirmed = byPlatform ? confirmMatches(q, platform) : q.confirmed
      return `${d}  ${q.call || '—'}${confirmed ? '  ✓' : ''}`
    })
    const parts = [`${qsoList.length} QSO${qsoList.length === 1 ? '' : 's'} on this band:`, ...lines]
    if (sorted.length > MAX_TOOLTIP_QSOS) parts.push(`…and ${sorted.length - MAX_TOOLTIP_QSOS} more`)
    if (stale) parts.push('– no confirmation in 5+ years')
    return parts.join('\n')
  }

  /**
   * Parse RST/Signal Report field to extract dB value for digital modes
   * @param {string} rstString - RST field value (e.g., "-10", "+05", "599")
   * @returns {number|null} dB value or null if not parseable
   */
  const parseSignalReport = (rstString) => {
    if (!rstString) return null
    const trimmed = rstString.trim()
    // Match +/- followed by digits (digital mode SNR format)
    const match = trimmed.match(/^([+-]\d+)$/)
    if (!match) return null  // Not dB format (likely traditional RST like "599")
    return parseInt(match[1], 10)
  }

  /**
   * Analyze QSOs and build DXCC matrix (with optional mode, operator, and date filter)
   * @param {Array} qsos - Array of QSO records
   * @param {string} modeFilter - Optional mode filter: 'all', 'ssb', 'cw', 'digital'
   * @param {string} operatorFilter - Optional operator callsign filter
   * @param {string|null} dateFrom - Optional start date in YYYYMMDD format
   * @param {string|null} dateTo - Optional end date in YYYYMMDD format
   * @returns {Object} DXCC analysis data
   */
  const analyzeQSOs = (qsos, modeFilter = 'all', operatorFilter = 'all', dateFrom = null, dateTo = null, snrRcvdFilter = 'all', snrSentFilter = 'all') => {
    const dxccData = {}

    // Filter QSOs by mode category and operator if specified
    let filteredQsos = modeFilter === 'all'
      ? qsos
      : qsos.filter(qso => categorizeMode(qso.MODE) === modeFilter)

    if (operatorFilter !== 'all') {
      filteredQsos = filteredQsos.filter(qso => {
        const call = (qso.STATION_CALLSIGN || qso.OPERATOR || '').toUpperCase()
        return call === operatorFilter
      })
    }

    // Filter QSOs by date range if specified
    if (dateFrom || dateTo) {
      filteredQsos = filteredQsos.filter(qso => {
        const d = qso.QSO_DATE
        if (!d) return false
        if (dateFrom && d < dateFrom) return false
        if (dateTo && d > dateTo) return false
        return true
      })
    }

    // Filter QSOs by SNR thresholds if specified
    if (snrRcvdFilter !== 'all' || snrSentFilter !== 'all') {
      filteredQsos = filteredQsos.filter(qso => {
        let passRcvd = true
        let passSent = true

        if (snrRcvdFilter !== 'all') {
          const threshold = parseInt(snrRcvdFilter, 10)
          const snr = parseSignalReport(qso.RST_RCVD)
          passRcvd = (snr !== null && snr >= threshold)
        }

        if (snrSentFilter !== 'all') {
          const threshold = parseInt(snrSentFilter, 10)
          const snr = parseSignalReport(qso.RST_SENT)
          passSent = (snr !== null && snr >= threshold)
        }

        return passRcvd && passSent
      })
    }

    filteredQsos.forEach(qso => {
      const dxccId = qso.DXCC
      if (!dxccId) return

      const band = qso.BAND
      const confirmed = isConfirmed(qso)

      // Resolve country and continent: lookup table preferred for continent (more reliable),
      // ADIF preferred for country name (user may have custom names)
      const dxccLookup = lookupDXCC(dxccId)
      const country = qso.COUNTRY || dxccLookup?.name || 'Unknown'
      const continent = dxccLookup?.cont || qso.CONT || ''
      const deleted = dxccLookup?.deleted || false

      // Initialize DXCC entry if not exists
      if (!dxccData[dxccId]) {
        // Get Most Wanted data based on current mode filter
        const mwData = getMostWantedData(dxccId, modeFilter === 'all' ? 'All' : modeFilter === 'ssb' ? 'SSB' : modeFilter === 'cw' ? 'CW' : 'Digital')
        const prefix = getDXCCPrefix(dxccId, modeFilter === 'all' ? 'All' : modeFilter === 'ssb' ? 'SSB' : modeFilter === 'cw' ? 'CW' : 'Digital')

        dxccData[dxccId] = {
          country,
          cont: continent,
          deleted,
          prefix: prefix || '',
          mostWantedRank: mwData?.rank || null,
          total: 0,
          lotw: false,
          eqsl: false,
          qrz: false,
          qsl: false,
          bands: {},
          bandQsos: {},
          bandConfirmations: {},
          platformQsos: { lotw: 0, eqsl: 0, qrz: 0, qsl: 0, lotwqsl: 0 },
          bandPlatformQsos: {},
          lastQso: null,
          lastQsoCall: null,
          lastQsoBand: null,
          bandLastQso: {},
          bandLastQsoCall: {},
          firstQso: null,           // Earliest QSO date (YYYYMMDD) — for progress chart
          firstConfirmedDate: null, // Earliest confirmed QSO date (YYYYMMDD) — for progress chart
          bandFirstQso: {},         // Earliest QSO date per band (YYYYMMDD) — for band-filtered progress chart
          bandQsoList: {}           // All QSOs per band: [{ call, date, confirmed }] — for band badge hover tooltip
        }

        BANDS.forEach(b => {
          dxccData[dxccId].bands[b] = null
          dxccData[dxccId].bandQsos[b] = 0
          dxccData[dxccId].bandConfirmations[b] = { lotw: false, eqsl: false, qrz: false, qsl: false }
          dxccData[dxccId].bandPlatformQsos[b] = { lotw: 0, eqsl: 0, qrz: 0, qsl: 0, lotwqsl: 0 }
          dxccData[dxccId].bandLastQso[b] = null
          dxccData[dxccId].bandLastQsoCall[b] = null
          dxccData[dxccId].bandFirstQso[b] = null
          dxccData[dxccId].bandQsoList[b] = []
        })
      }

      dxccData[dxccId].total++

      // Track last QSO date (global and per band)
      const qsoDate = qso.QSO_DATE || null
      const qsoCall = qso.CALL || null
      if (qsoDate) {
        if (!dxccData[dxccId].lastQso || qsoDate > dxccData[dxccId].lastQso) {
          dxccData[dxccId].lastQso = qsoDate
          dxccData[dxccId].lastQsoCall = qsoCall
          dxccData[dxccId].lastQsoBand = band ? band.toLowerCase() : null
        }
        // Track first QSO date (for progress chart)
        if (!dxccData[dxccId].firstQso || qsoDate < dxccData[dxccId].firstQso) {
          dxccData[dxccId].firstQso = qsoDate
        }
      }

      // Track confirmation platforms and count confirmed QSOs per platform
      // ADIF standard: Y = Yes (confirmed), V = Verified (confirmed) - both count as confirmed
      const { lotw: isLotw, eqsl: isEqsl, qsl: isQsl, qrz: isQrz } = getConfirmFlags(qso)
      // Note: QRZCOM_QSO_UPLOAD_STATUS is excluded - it means "uploaded to QRZ", not "confirmed"

      if (isLotw) { dxccData[dxccId].lotw = true; dxccData[dxccId].platformQsos.lotw++ }
      if (isEqsl) { dxccData[dxccId].eqsl = true; dxccData[dxccId].platformQsos.eqsl++ }
      if (isQsl) { dxccData[dxccId].qsl = true; dxccData[dxccId].platformQsos.qsl++ }
      if (isQrz) { dxccData[dxccId].qrz = true; dxccData[dxccId].platformQsos.qrz++ }
      // ARRL-DXCC composite: one count per QSO credited by LoTW or a paper QSL
      if (isLotw || isQsl) dxccData[dxccId].platformQsos.lotwqsl++

      // Track first confirmed QSO date (for progress chart)
      if (confirmed && qsoDate) {
        if (!dxccData[dxccId].firstConfirmedDate || qsoDate < dxccData[dxccId].firstConfirmedDate) {
          dxccData[dxccId].firstConfirmedDate = qsoDate
        }
      }

      // Update band status, count, and per-band confirmations
      if (band && BANDS.includes(band.toLowerCase())) {
        const normalizedBand = band.toLowerCase()
        const currentStatus = dxccData[dxccId].bands[normalizedBand]
        dxccData[dxccId].bandQsos[normalizedBand]++

        // Track last and first QSO date per band
        if (qsoDate) {
          if (!dxccData[dxccId].bandLastQso[normalizedBand] || qsoDate > dxccData[dxccId].bandLastQso[normalizedBand]) {
            dxccData[dxccId].bandLastQso[normalizedBand] = qsoDate
            dxccData[dxccId].bandLastQsoCall[normalizedBand] = qsoCall
          }
          if (!dxccData[dxccId].bandFirstQso[normalizedBand] || qsoDate < dxccData[dxccId].bandFirstQso[normalizedBand]) {
            dxccData[dxccId].bandFirstQso[normalizedBand] = qsoDate
          }
        }

        // Record every QSO on this band for the band badge's hover tooltip.
        // Keep the per-platform flags so the tooltip's ✓ can follow the platform filter.
        dxccData[dxccId].bandQsoList[normalizedBand].push({
          call: qsoCall, date: qsoDate, confirmed,
          lotw: isLotw, eqsl: isEqsl, qsl: isQsl, qrz: isQrz
        })

        if (confirmed) {
          dxccData[dxccId].bands[normalizedBand] = 'C'
        } else if (!currentStatus) {
          dxccData[dxccId].bands[normalizedBand] = 'W'
        }

        // Track per-band confirmation platforms and counts
        const bc = dxccData[dxccId].bandConfirmations[normalizedBand]
        const bpq = dxccData[dxccId].bandPlatformQsos[normalizedBand]
        if (isLotw) { bc.lotw = true; bpq.lotw++ }
        if (isEqsl) { bc.eqsl = true; bpq.eqsl++ }
        if (isQsl) { bc.qsl = true; bpq.qsl++ }
        if (isQrz) { bc.qrz = true; bpq.qrz++ }
        if (isLotw || isQsl) bpq.lotwqsl++
      }
    })

    return dxccData
  }

  /**
   * Handle file upload — supports ADIF (.adi/.adif), Log4OM (.SQLite), HRD (.hrdsql), and DXKeeper (.mdb/.accdb)
   */
  const handleFileUpload = (event) => {
    const file = event.target.files[0]
    if (!file) return

    setFileName(file.name)
    const isSQLite = /\.(sqlite|hrdsql)$/i.test(file.name)
    const isMDB = /\.(mdb|accdb)$/i.test(file.name)

    if (isSQLite && __SINGLEFILE__) {
      alert('SQLite database import is not available in the standalone version. Please use the hosted version or export your log as ADIF.')
      return
    }

    if (isMDB) {
      const reader = new FileReader()
      reader.onload = async (e) => {
        try {
          const qsos = await parseDXKeeperFile(e.target.result)
          setLogData({ qsos, totalQSOs: qsos.length })
          setCurrentPage(1)
        } catch (err) {
          alert('Failed to read Access database: ' + err.message)
        }
      }
      reader.readAsArrayBuffer(file)
    } else if (isSQLite) {
      const reader = new FileReader()
      reader.onload = async (e) => {
        try {
          const qsos = await parseSQLiteFile(e.target.result)
          setLogData({ qsos, totalQSOs: qsos.length })
          setCurrentPage(1)
        } catch (err) {
          alert('Failed to read SQLite database: ' + err.message)
        }
      }
      reader.readAsArrayBuffer(file)
    } else {
      const reader = new FileReader()
      reader.onload = (e) => {
        const qsos = parseADIF(e.target.result)
        setLogData({ qsos, totalQSOs: qsos.length })
        setCurrentPage(1)
      }
      reader.readAsText(file)
    }
  }

  // Extract available operator callsigns from QSO data
  const availableOperators = useMemo(() => {
    if (!logData) return []
    const operators = new Set()
    logData.qsos.forEach(qso => {
      const call = qso.STATION_CALLSIGN || qso.OPERATOR
      if (call) operators.add(call.toUpperCase())
    })
    return [...operators].sort()
  }, [logData])

  // Extract min/max QSO dates from log data (for date input constraints)
  const dateRange = useMemo(() => {
    if (!logData) return { min: '', max: '' }
    let minDate = null
    let maxDate = null
    logData.qsos.forEach(qso => {
      const d = qso.QSO_DATE
      if (d && d.length === 8) {
        if (!minDate || d < minDate) minDate = d
        if (!maxDate || d > maxDate) maxDate = d
      }
    })
    // Convert YYYYMMDD to YYYY-MM-DD for <input type="date">
    const toISO = (d) => d ? `${d.substring(0, 4)}-${d.substring(4, 6)}-${d.substring(6, 8)}` : ''
    return { min: toISO(minDate), max: toISO(maxDate) }
  }, [logData])

  // Reanalyze data when mode, operator, date, or SNR filters change
  const analyzedData = useMemo(() => {
    if (!logData) return null
    const { from, to } = getDateRange(filterDatePreset)
    return analyzeQSOs(logData.qsos, filterMode, filterOperator, from, to, filterSnrRcvd, filterSnrSent)
  }, [logData, filterMode, filterOperator, filterDatePreset, filterDateFrom, filterDateTo, filterSnrRcvd, filterSnrSent])

  // Unfiltered stats: absolute totals across all modes/operators/dates (for "of X total" display)
  const unfilteredStats = useMemo(() => {
    if (!logData) return null
    const allData = analyzeQSOs(logData.qsos)
    const dxccEntries = Object.entries(allData)
    const worked = dxccEntries.length
    const confirmed = dxccEntries.filter(([_, data]) =>
      BANDS.some(band => data.bands[band] === 'C')
    ).length
    const totalQSOs = dxccEntries.reduce((sum, [_, data]) => sum + data.total, 0)
    return { totalQSOs, worked, confirmed, percentage: worked > 0 ? ((confirmed / worked) * 100).toFixed(1) : 0 }
  }, [logData])

  // Calculate statistics
  const stats = useMemo(() => {
    if (!analyzedData) return null

    const dxccEntries = Object.entries(analyzedData)
    const worked = dxccEntries.length
    const confirmed = dxccEntries.filter(([_, data]) =>
      BANDS.some(band => data.bands[band] === 'C')
    ).length

    // Calculate total QSOs for current mode filter
    const totalQSOs = dxccEntries.reduce((sum, [_, data]) => sum + data.total, 0)

    // Count missing: active entities from lookup table that are NOT in the analyzed data
    const allActive = getAllActiveDXCC()
    const totalActive = allActive.length
    const workedIds = new Set(Object.keys(analyzedData))
    const missing = allActive.filter(entity => !workedIds.has(entity.id)).length

    return {
      totalQSOs,
      worked,
      confirmed,
      missing,
      totalActive,
      percentage: worked > 0 ? ((confirmed / worked) * 100).toFixed(1) : 0
    }
  }, [analyzedData])

  // Derive available continents from data (include all continents when showing missing/all entities)
  const availableContinents = useMemo(() => {
    const continents = new Set()
    if (analyzedData) {
      Object.values(analyzedData).forEach(data => {
        if (data.cont) continents.add(data.cont)
      })
    }
    // Always include all continents from lookup table for not-worked/all-entities modes
    getAllActiveDXCC().forEach(entity => {
      if (entity.cont) continents.add(entity.cont)
    })
    return [...continents].sort()
  }, [analyzedData])

  // Build "not worked" DXCC entries (entities from lookup table not in analyzed data)
  const missingDXCC = useMemo(() => {
    const allActive = getAllActiveDXCC()
    const workedIds = analyzedData ? new Set(Object.keys(analyzedData)) : new Set()

    return allActive
      .filter(entity => !workedIds.has(entity.id))
      .map(entity => {
        const emptyBands = {}
        const emptyBandQsos = {}
        const emptyBandConfirmations = {}
        const emptyBandPlatformQsos = {}
        const emptyBandLastQso = {}
        BANDS.forEach(b => {
          emptyBands[b] = null
          emptyBandQsos[b] = 0
          emptyBandConfirmations[b] = { lotw: false, eqsl: false, qrz: false, qsl: false }
          emptyBandPlatformQsos[b] = { lotw: 0, eqsl: 0, qrz: 0, qsl: 0, lotwqsl: 0 }
          emptyBandLastQso[b] = null
        })

        // Get Most Wanted data based on current mode filter
        const modeForLookup = filterMode === 'all' ? 'All' : filterMode === 'ssb' ? 'SSB' : filterMode === 'cw' ? 'CW' : 'Digital'
        const mwData = getMostWantedData(entity.id, modeForLookup)
        const prefix = getDXCCPrefix(entity.id, modeForLookup)

        return [entity.id, {
          country: entity.name,
          cont: entity.cont,
          deleted: false,
          prefix: prefix || '',
          mostWantedRank: mwData?.rank || null,
          total: 0,
          lotw: false,
          eqsl: false,
          qrz: false,
          qsl: false,
          bands: emptyBands,
          bandQsos: emptyBandQsos,
          bandConfirmations: emptyBandConfirmations,
          platformQsos: { lotw: 0, eqsl: 0, qrz: 0, qsl: 0, lotwqsl: 0 },
          bandPlatformQsos: emptyBandPlatformQsos,
          lastQso: null,
          lastQsoCall: null,
          lastQsoBand: null,
          bandLastQso: emptyBandLastQso,
          bandLastQsoCall: Object.fromEntries(BANDS.map(b => [b, null]))
        }]
      })
  }, [analyzedData, filterMode])

  // Get display QSO count (respects band and confirmation filters)
  const getDisplayQsos = (data) => {
    if (filterBand !== 'all' && filterConfirmation !== 'all') {
      return data.bandPlatformQsos[filterBand]?.[filterConfirmation] || 0
    }
    if (filterBand !== 'all') return data.bandQsos[filterBand] || 0
    if (filterConfirmation !== 'all') return data.platformQsos[filterConfirmation] || 0
    return data.total
  }

  // Get display confirmation status (respects band filter)
  const getDisplayConfirmation = (data, platform) => {
    if (filterBand !== 'all') return confirmMatches(data.bandConfirmations[filterBand], platform)
    return confirmMatches(data, platform)
  }

  // Get display band status (respects confirmation platform filter)
  const getDisplayBandStatus = (data, band) => {
    const status = data.bands[band]
    if (!status) return null
    if (filterConfirmation !== 'all') {
      if (confirmMatches(data.bandConfirmations[band], filterConfirmation)) return 'C'
      if (data.bandQsos[band] > 0) return 'W'
      return null
    }
    return status
  }

  // Filter and search data
  const filteredData = useMemo(() => {
    if (!analyzedData) return []

    // Determine base entries based on status filter
    let entries
    if (filterStatus === 'notworked') {
      if (filterBand !== 'all') {
        // Band filter active: "not worked" means not worked ON THIS BAND
        // Include globally missing + analyzed entities without activity on this band
        const notWorkedOnBand = Object.entries(analyzedData)
          .filter(([_, data]) => data.bands[filterBand] === null)
        entries = [...missingDXCC, ...notWorkedOnBand]
      } else {
        entries = [...missingDXCC]
      }
    } else if (filterStatus === 'allentities') {
      entries = [...Object.entries(analyzedData), ...missingDXCC]
    } else {
      entries = Object.entries(analyzedData)
    }

    // Apply search filter (country name, DXCC ID, or prefix)
    if (searchTerm) {
      const term = searchTerm.toLowerCase()
      entries = entries.filter(([id, data]) => matchesSearch(id, data, term))
    }

    // Apply continent filter
    if (filterContinent !== 'all') {
      entries = entries.filter(([_, data]) => data.cont === filterContinent)
    }

    // Apply band filter (skip for notworked - already handled above, skip for allentities - should show all 340 entities)
    if (filterBand !== 'all' && filterStatus !== 'notworked' && filterStatus !== 'allentities') {
      entries = entries.filter(([_, data]) =>
        data.bands[filterBand] === 'C' || data.bands[filterBand] === 'W'
      )
    }

    // Apply confirmation platform filter (skip for notworked)
    if (filterConfirmation !== 'all' && filterStatus !== 'notworked') {
      if (filterBand !== 'all') {
        entries = entries.filter(([_, data]) => confirmMatches(data.bandConfirmations[filterBand], filterConfirmation))
      } else {
        entries = entries.filter(([_, data]) => confirmMatches(data, filterConfirmation))
      }
    }

    // Apply status filter (respects active band filter)
    const bandsToCheck = filterBand !== 'all' ? [filterBand] : BANDS
    if (filterStatus === 'confirmed') {
      entries = entries.filter(([_, data]) =>
        bandsToCheck.some(band => data.bands[band] === 'C')
      )
    } else if (filterStatus === 'worked') {
      entries = entries.filter(([_, data]) =>
        bandsToCheck.every(band => data.bands[band] !== 'C') &&
        bandsToCheck.some(band => data.bands[band] === 'W')
      )
    }
    // 'notworked' and 'allentities' need no additional status filtering here

    // Sort
    return entries.sort((a, b) => {
      const [idA, dataA] = a
      const [idB, dataB] = b
      let comparison = 0

      if (sortColumn === 'country') {
        comparison = dataA.country.localeCompare(dataB.country)
      } else if (sortColumn === 'dxcc') {
        comparison = parseInt(idA) - parseInt(idB)
      } else if (sortColumn === 'prefix') {
        comparison = (dataA.prefix || '').localeCompare(dataB.prefix || '')
      } else if (sortColumn === 'mostWantedRank') {
        // Lower rank number = more wanted, so null ranks go to end
        const rankA = dataA.mostWantedRank ?? 999999
        const rankB = dataB.mostWantedRank ?? 999999
        comparison = rankA - rankB
      } else if (sortColumn === 'cont') {
        comparison = (dataA.cont || '').localeCompare(dataB.cont || '')
      } else if (sortColumn === 'qsos') {
        comparison = getDisplayQsos(dataA) - getDisplayQsos(dataB)
      } else if (BANDS.includes(sortColumn)) {
        const statusOrder = { 'C': 2, 'W': 1 }
        const valA = statusOrder[getDisplayBandStatus(dataA, sortColumn)] || 0
        const valB = statusOrder[getDisplayBandStatus(dataB, sortColumn)] || 0
        comparison = valA - valB
      } else if (['lotw', 'eqsl', 'qrz', 'qsl'].includes(sortColumn)) {
        const confA = filterBand !== 'all' ? (dataA.bandConfirmations[filterBand]?.[sortColumn] || false) : dataA[sortColumn]
        const confB = filterBand !== 'all' ? (dataB.bandConfirmations[filterBand]?.[sortColumn] || false) : dataB[sortColumn]
        comparison = (confA === confB) ? 0 : confA ? 1 : -1
      }

      return sortDirection === 'asc' ? comparison : -comparison
    })
  }, [analyzedData, missingDXCC, searchTerm, filterStatus, filterContinent, filterConfirmation, filterBand, sortColumn, sortDirection])

  // Check if any filter is active
  const hasActiveFilters = searchTerm || filterStatus !== 'all' || filterMode !== 'all' || filterOperator !== 'all' || filterContinent !== 'all' || filterConfirmation !== 'all' || filterBand !== 'all' || filterDatePreset !== 'all' || filterSnrRcvd !== 'all' || filterSnrSent !== 'all'

  // Calculate filtered statistics (based on what's shown in the table)
  const filteredStats = useMemo(() => {
    if (!filteredData.length) return { totalQSOs: 0, worked: 0, confirmed: 0, missing: stats?.totalActive || 0, percentage: 0 }

    const bandsToCheck = filterBand !== 'all' ? [filterBand] : BANDS
    // Only count entities that have actual QSOs (exclude not-worked entries)
    const workedEntries = filteredData.filter(([_, data]) => data.total > 0)
    const worked = workedEntries.length
    const confirmed = workedEntries.filter(([_, data]) =>
      bandsToCheck.some(band => data.bands[band] === 'C')
    ).length
    const totalQSOs = workedEntries.reduce((sum, [_, data]) => sum + getDisplayQsos(data), 0)

    // Calculate missing: for band filter, count entities NOT worked on that specific band
    // For other filters, count how many active entities are not in the filtered worked set
    let missing = stats?.missing || 0
    if (filterBand !== 'all' && analyzedData) {
      // Count entities from ALL analyzed data that have activity on this band
      const workedOnBand = Object.values(analyzedData).filter(data => data.bands[filterBand] !== null).length
      missing = (stats?.totalActive || 0) - workedOnBand
    } else if (hasActiveFilters && analyzedData) {
      // For other post-analysis filters (continent, search, etc.), use worked count from filtered data
      missing = (stats?.totalActive || 0) - worked
    }

    return {
      totalQSOs,
      worked,
      confirmed,
      missing: Math.max(0, missing),
      percentage: worked > 0 ? ((confirmed / worked) * 100).toFixed(1) : 0
    }
  }, [filteredData, filterBand, filterConfirmation, stats, analyzedData, hasActiveFilters])

  // DXCC Challenge band points (LoTW rules: current entities x 10 bands, no 60m).
  // Pre-analysis filters (mode/operator/date/SNR) apply via analyzedData; search, continent,
  // band and confirmation platform apply here. The status filter is deliberately ignored.
  const challengeStats = useMemo(() => {
    if (!analyzedData) return null
    let entries = Object.entries(analyzedData)
    if (searchTerm) {
      const term = searchTerm.toLowerCase()
      entries = entries.filter(([id, data]) => matchesSearch(id, data, term))
    }
    if (filterContinent !== 'all') {
      entries = entries.filter(([, data]) => data.cont === filterContinent)
    }
    return computeChallengeStats(entries, {
      band: filterBand,
      platform: filterConfirmation,
      isActive: isActiveEntity,
      activeCount: getAllActiveDXCC().length
    })
  }, [analyzedData, searchTerm, filterContinent, filterBand, filterConfirmation])

  // Chart data aggregation (only for entities with actual QSOs)
  const chartData = useMemo(() => {
    if (!filteredData.length) return null
    if (filterStatus === 'notworked') return null

    // Build chart base entries WITHOUT the platform filter applied.
    // The continent and band charts show overall worked/confirmed status —
    // the platform filter only affects the table, not the shape of the DXCC landscape.
    if (!analyzedData) return null
    let chartBaseEntries = Object.entries(analyzedData)

    // Apply search (same as filteredData)
    if (searchTerm) {
      const term = searchTerm.toLowerCase()
      chartBaseEntries = chartBaseEntries.filter(([id, data]) =>
        data.country.toLowerCase().includes(term) ||
        id.includes(term) ||
        (data.prefix && data.prefix.toLowerCase().includes(term))
      )
    }
    // Apply continent filter
    if (filterContinent !== 'all') {
      chartBaseEntries = chartBaseEntries.filter(([_, data]) => data.cont === filterContinent)
    }
    // Apply status filter — always uses ALL bands (not filtered band),
    // so entity counts per continent stay stable when band filter changes.
    // The band filter only affects the color split (Confirmed/Worked/Not Worked).
    if (filterStatus === 'confirmed') {
      chartBaseEntries = chartBaseEntries.filter(([_, data]) =>
        BANDS.some(band => data.bands[band] === 'C')
      )
    } else if (filterStatus === 'worked') {
      chartBaseEntries = chartBaseEntries.filter(([_, data]) =>
        BANDS.every(band => data.bands[band] !== 'C') &&
        BANDS.some(band => data.bands[band] === 'W')
      )
    }

    // Use only worked entries for charts (exclude not-worked entities in allentities mode)
    const chartEntries = chartBaseEntries.filter(([_, data]) => data.total > 0)

    // In "All Entities" mode, also include not-confirmed entities per continent/band
    const isAllEntities = filterStatus === 'allentities'

    // All active entries including not-worked (only relevant for allentities mode).
    // Filter missingDXCC by continent filter so they don't pollute other continents.
    let allEntries
    if (isAllEntities) {
      let filteredMissing = missingDXCC
      if (filterContinent !== 'all') {
        filteredMissing = missingDXCC.filter(([_, data]) => data.cont === filterContinent)
      }
      if (searchTerm) {
        const term = searchTerm.toLowerCase()
        filteredMissing = filteredMissing.filter(([id, data]) =>
          data.country.toLowerCase().includes(term) ||
          id.includes(term) ||
          (data.prefix && data.prefix.toLowerCase().includes(term))
        )
      }
      allEntries = [...chartBaseEntries, ...filteredMissing]
    } else {
      allEntries = chartEntries
    }

    // In allentities mode we can still show charts even if no QSOs (all not-worked)
    if (!chartEntries.length && !isAllEntities) return null
    if (!allEntries.length) return null

    // Helper: check if an entity counts as "confirmed" given active band + platform filters
    const isChartConfirmed = (data) => {
      if (filterConfirmation !== 'all') {
        // Platform filter active: confirmed = confirmed on this specific platform
        if (filterBand !== 'all') {
          return confirmMatches(data.bandConfirmations[filterBand], filterConfirmation)
        }
        return confirmMatches(data, filterConfirmation)
      }
      // No platform filter: confirmed = any confirmation on the relevant band(s)
      if (filterBand !== 'all') {
        return data.bands[filterBand] === 'C'
      }
      return BANDS.some(band => data.bands[band] === 'C')
    }

    // Helper: check if entity has activity on the relevant band(s) for "worked" count
    const isChartWorked = (data) => {
      if (filterBand !== 'all') {
        return data.bands[filterBand] === 'C' || data.bands[filterBand] === 'W'
      }
      return true // entity is in chartEntries so it has total > 0
    }

    // Continent breakdown
    // Total bar height = all worked entities in that continent (stable regardless of filters).
    // Color split respects both band filter and platform filter:
    //   - confirmed  = confirmed on filtered platform (or any platform) on filtered band (or any band)
    //   - workedOnly = worked but not confirmed per above definition
    //   - notWorked  = no activity on filtered band (always shown when band filter active, for height consistency)
    const contMap = {}
    chartEntries.forEach(([_, data]) => {
      const cont = data.cont || 'Unknown'
      if (!contMap[cont]) contMap[cont] = { total: 0, bandConfirmed: 0, bandWorked: 0 }
      contMap[cont].total++
      if (isChartWorked(data)) {
        contMap[cont].bandWorked++
        if (isChartConfirmed(data)) contMap[cont].bandConfirmed++
      }
    })
    // In All Entities mode: count the full universe (including not-worked entities)
    if (isAllEntities) {
      allEntries.forEach(([_, data]) => {
        const cont = data.cont || 'Unknown'
        if (!contMap[cont]) contMap[cont] = { total: 0, bandConfirmed: 0, bandWorked: 0 }
        if (data.total === 0) contMap[cont].total++ // add not-worked entities to total
      })
    }
    const continentData = Object.entries(contMap)
      .map(([name, counts]) => {
        const confirmed = counts.bandConfirmed
        const workedOnly = counts.bandWorked - counts.bandConfirmed
        const notWorked = Math.max(0, counts.total - counts.bandWorked)
        return {
          name,
          confirmed,
          workedOnly,
          notWorked: isAllEntities ? notWorked : (filterBand !== 'all' ? notWorked : undefined)
        }
      })
      .sort((a, b) => (b.confirmed + b.workedOnly + (b.notWorked || 0)) - (a.confirmed + a.workedOnly + (a.notWorked || 0)))

    // Band activity (respects all filters + column visibility)
    const bandsToShow = filterBand !== 'all' ? [filterBand] : visibleBands
    const bandData = bandsToShow.map(band => {
      let confirmed = 0
      let workedOnly = 0
      chartEntries.forEach(([_, data]) => {
        const bandStatus = data.bands[band]
        if (bandStatus === null) return // no activity on this band
        // For band chart: "confirmed" respects platform filter per this specific band
        const bandConfirmed = filterConfirmation !== 'all'
          ? confirmMatches(data.bandConfirmations[band], filterConfirmation)
          : bandStatus === 'C'
        if (bandConfirmed) confirmed++
        else workedOnly++ // has activity but not confirmed per current filter
      })
      let notWorked
      if (isAllEntities) {
        // notWorked = never worked on this band: total entities - confirmed - workedOnly
        // Use allEntries (platform-filter-free) as universe
        notWorked = Math.max(0, allEntries.length - confirmed - workedOnly)
      }
      return { name: band, confirmed, workedOnly, notWorked }
    })

    // Platform comparison
    const platformCounts = { lotw: 0, eqsl: 0, qrz: 0, qsl: 0 }
    chartEntries.forEach(([_, data]) => {
      if (filterBand !== 'all') {
        if (data.bandConfirmations[filterBand]?.lotw) platformCounts.lotw++
        if (data.bandConfirmations[filterBand]?.eqsl) platformCounts.eqsl++
        if (data.bandConfirmations[filterBand]?.qrz) platformCounts.qrz++
        if (data.bandConfirmations[filterBand]?.qsl) platformCounts.qsl++
      } else {
        if (data.lotw) platformCounts.lotw++
        if (data.eqsl) platformCounts.eqsl++
        if (data.qrz) platformCounts.qrz++
        if (data.qsl) platformCounts.qsl++
      }
    })
    const platformData = [
      { name: 'LOTW', count: platformCounts.lotw, fill: '#3b82f6' },
      { name: 'eQSL', count: platformCounts.eqsl, fill: '#8b5cf6' },
      { name: 'QRZ', count: platformCounts.qrz, fill: '#f59e0b' },
      { name: 'QSL', count: platformCounts.qsl, fill: '#ef4444' }
    ]

    // Band x Continent heatmap (respects all filters)
    const allConts = [...new Set(chartEntries.map(([_, d]) => d.cont).filter(Boolean))].sort()
    const heatmapData = allConts.map(cont => {
      const row = { continent: cont }
      bandsToShow.forEach(band => {
        let confirmed = 0
        let worked = 0
        chartEntries.forEach(([_, data]) => {
          if (data.cont !== cont) return
          const status = getDisplayBandStatus(data, band)
          if (status === 'C') confirmed++
          else if (status === 'W') worked++
        })
        row[band] = confirmed + worked
        row[`${band}_c`] = confirmed
        row[`${band}_w`] = worked
      })
      return row
    })

    return { continentData, bandData, platformData, heatmapData, allConts, bandsToShow }
  }, [filteredData, analyzedData, missingDXCC, searchTerm, filterStatus, filterContinent, filterBand, hiddenColumns])

  // Map data for world map visualization
  // Includes ALL entities (worked + not worked) with their coordinates and status
  const mapData = useMemo(() => {
    if (!analyzedData) return null

    // Helper functions (same logic as chart data)
    const isChartConfirmed = (data) => {
      if (filterBand !== 'all') {
        // Band filter active
        if (filterConfirmation !== 'all') {
          // Platform filter active too — check specific band+platform combo
          return confirmMatches(data.bandConfirmations?.[filterBand], filterConfirmation)
        }
        // Band filter only — check any confirmation on that band
        const bandConf = data.bandConfirmations?.[filterBand]
        return bandConf && (bandConf.lotw || bandConf.eqsl || bandConf.qrz || bandConf.qsl)
      }
      // No band filter
      if (filterConfirmation !== 'all') {
        // Platform filter only — any band with that platform confirmed
        return confirmMatches(data, filterConfirmation)
      }
      // No filters — any confirmation on any band
      return data.lotw || data.eqsl || data.qrz || data.qsl
    }

    const isChartWorked = (data) => {
      if (filterBand !== 'all') {
        // Band filter active — check if entity has C or W on that band
        return data.bands?.[filterBand] === 'C' || data.bands?.[filterBand] === 'W'
      }
      // No band filter — entity is in analyzedData, so it's worked
      return data.total > 0
    }

    // Build map entries from analyzedData + missingDXCC
    const allEntities = [...Object.entries(analyzedData)]

    // Add missing entities if "All Entities" view active
    if (filterStatus === 'allentities' && missingDXCC) {
      allEntities.push(...missingDXCC.map(([id, data]) => [id, data]))
    }

    // Apply filters (same logic as chartData)
    const filtered = allEntities.filter(([id, data]) => {
      // Search filter
      if (searchTerm) {
        const term = searchTerm.toLowerCase()
        const country = (data.country || '').toLowerCase()
        const prefix = (data.prefix || '').toLowerCase()
        if (!country.includes(term) && !id.includes(term) && !prefix.includes(term)) {
          return false
        }
      }

      // Continent filter
      if (filterContinent !== 'all' && data.cont !== filterContinent) {
        return false
      }

      // Status filter (unless "All Entities" which shows everything)
      if (filterStatus !== 'allentities') {
        if (filterStatus === 'confirmed' && !isChartConfirmed(data)) return false
        if (filterStatus === 'worked' && (isChartConfirmed(data) || !isChartWorked(data))) return false
        if (filterStatus === 'notworked' && isChartWorked(data)) return false
      }

      return true
    })

    // Map to marker data structure
    return filtered.map(([id, data]) => {
      const coords = getCoordinates(id)
      const confirmed = isChartConfirmed(data)
      const worked = isChartWorked(data)

      return {
        dxccId: id,
        country: data.country || lookupDXCC(id)?.name || 'Unknown',
        cont: data.cont || '',
        coords: coords,
        hasSpecificCoords: hasSpecificCoordinates(id),
        status: confirmed ? 'confirmed' : worked ? 'worked' : 'notworked',
        total: data.total || 0,
        lastQso: data.lastQso || null,
        mostWantedRank: data.mostWantedRank || null,
      }
    })
  }, [analyzedData, missingDXCC, filterStatus, filterContinent, filterBand, filterConfirmation, searchTerm])

  // Cumulative DXCC progress over time (worked entities only)
  // Computed directly from raw logData.qsos — intentionally ignores the date range filter
  // so the chart always shows the full history regardless of the table's date filter.
  // Respects: mode, operator, band, continent filters.
  // Raw QSOs with mode + operator filters (same logic as analyzeQSOs) but NO date filter —
  // shared by both progress charts.
  const progressQsos = useMemo(() => {
    if (!logData?.qsos?.length) return null
    let qsos = filterMode === 'all' ? logData.qsos : logData.qsos.filter(q => categorizeMode(q.MODE) === filterMode)
    if (filterOperator !== 'all') {
      qsos = qsos.filter(q => (q.STATION_CALLSIGN || q.OPERATOR || '').toUpperCase() === filterOperator)
    }
    return qsos
  }, [logData, filterMode, filterOperator])

  const progressData = useMemo(() => {
    if (!progressQsos) return null
    const qsos = progressQsos

    // Build per-entity earliest QSO date (global + per band) and continent in one pass
    const entityFirstQso = {}      // dxccId -> YYYYMMDD
    const entityBandFirstQso = {}  // dxccId -> { band -> YYYYMMDD }
    const entityCont = {}          // dxccId -> continent string

    qsos.forEach(q => {
      const dxccId = q.DXCC
      const qsoDate = q.QSO_DATE
      if (!dxccId || !qsoDate) return

      if (!entityCont[dxccId]) {
        entityCont[dxccId] = lookupDXCC(dxccId)?.cont || q.CONT || ''
      }
      if (!entityFirstQso[dxccId] || qsoDate < entityFirstQso[dxccId]) {
        entityFirstQso[dxccId] = qsoDate
      }
      const band = q.BAND?.toLowerCase()
      if (band && BANDS.includes(band)) {
        if (!entityBandFirstQso[dxccId]) entityBandFirstQso[dxccId] = {}
        if (!entityBandFirstQso[dxccId][band] || qsoDate < entityBandFirstQso[dxccId][band]) {
          entityBandFirstQso[dxccId][band] = qsoDate
        }
      }
    })

    // Collect first-worked dates, respecting band + continent filters
    const dates = Object.keys(entityFirstQso)
      .filter(id => filterContinent === 'all' || entityCont[id] === filterContinent)
      .map(id => filterBand !== 'all' ? entityBandFirstQso[id]?.[filterBand] : entityFirstQso[id])
      .filter(Boolean)

    if (!dates.length) return null

    return buildCumulativeSeries({ worked: dates })
  }, [progressQsos, filterBand, filterContinent])

  // Cumulative DXCC Challenge band points over time (worked + confirmed).
  // Like progressData: ignores the date range filter; respects mode, operator, continent, band
  // and the confirmation platform (which decides what counts as a confirmed point).
  const challengeProgressData = useMemo(() => {
    if (!progressQsos) return null
    return buildCumulativeSeries(computeChallengeTimeline(progressQsos, {
      band: filterBand,
      platform: filterConfirmation,
      continent: filterContinent,
      isActive: isActiveEntity,
      getCont: (id, q) => lookupDXCC(id)?.cont || q.CONT || ''
    }))
  }, [progressQsos, filterBand, filterConfirmation, filterContinent])

  // Reset all filters
  const resetAllFilters = () => {
    setSearchTerm('')
    setFilterMode('all')
    setFilterOperator('all')
    setFilterStatus('all')
    setFilterContinent('all')
    setFilterConfirmation('all')
    setFilterBand('all')
    setFilterDatePreset('all')
    setFilterDateFrom('')
    setFilterDateTo('')
    setFilterSnrRcvd('all')
    setFilterSnrSent('all')
    setCurrentPage(1)
  }

  // --- Feature 9: URL Share ---
  const buildShareUrl = useCallback(() => {
    const params = new URLSearchParams()
    if (searchTerm)              params.set('q', searchTerm)
    if (filterStatus !== 'all')  params.set('status', filterStatus)
    if (filterMode !== 'all')    params.set('mode', filterMode)
    if (filterOperator !== 'all') params.set('op', filterOperator)
    if (filterContinent !== 'all') params.set('cont', filterContinent)
    if (filterConfirmation !== 'all') params.set('conf', filterConfirmation)
    if (filterBand !== 'all')    params.set('band', filterBand)
    if (filterDatePreset !== 'all') params.set('date', filterDatePreset)
    if (filterDateFrom)          params.set('from', filterDateFrom)
    if (filterDateTo)            params.set('to', filterDateTo)
    if (filterSnrRcvd !== 'all') params.set('snr_rx', filterSnrRcvd)
    if (filterSnrSent !== 'all') params.set('snr_tx', filterSnrSent)
    const query = params.toString()
    return `${window.location.origin}${window.location.pathname}${query ? '?' + query : ''}`
  }, [searchTerm, filterStatus, filterMode, filterOperator, filterContinent, filterConfirmation, filterBand, filterDatePreset, filterDateFrom, filterDateTo, filterSnrRcvd, filterSnrSent])

  const handleShare = () => {
    const url = buildShareUrl()
    navigator.clipboard?.writeText(url).then(() => {
      setShareCopied(true)
      setTimeout(() => setShareCopied(false), 2000)
    }).catch(() => {
      // Fallback: update browser URL bar
      window.history.pushState({}, '', url)
      setShareCopied(true)
      setTimeout(() => setShareCopied(false), 2000)
    })
  }

  // Restore filters from URL params on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.has('q'))      setSearchTerm(params.get('q'))
    if (params.has('status')) setFilterStatus(params.get('status'))
    if (params.has('mode'))   setFilterMode(params.get('mode'))
    if (params.has('op'))     setFilterOperator(params.get('op'))
    if (params.has('cont'))   setFilterContinent(params.get('cont'))
    if (params.has('conf'))   setFilterConfirmation(params.get('conf'))
    if (params.has('band'))   setFilterBand(params.get('band'))
    if (params.has('date'))   setFilterDatePreset(params.get('date'))
    if (params.has('from'))   setFilterDateFrom(params.get('from'))
    if (params.has('to'))     setFilterDateTo(params.get('to'))
    if (params.has('snr_rx')) setFilterSnrRcvd(params.get('snr_rx'))
    if (params.has('snr_tx')) setFilterSnrSent(params.get('snr_tx'))
  }, [])

  // --- Feature 10: Keyboard Shortcuts (searchInputRef only, effect moved after pagination) ---
  const searchInputRef = useRef(null)

  // --- Feature 13: Obsidian Export ---
  const exportToObsidian = () => {
    if (!filteredData.length || !analyzedData) return

    const now = new Date()
    const exportDate = now.toISOString().split('T')[0]
    const exportTime = now.toISOString().replace('T', ' ').substring(0, 16)

    const BANDS_ALL = ['160m', '80m', '60m', '40m', '30m', '20m', '17m', '15m', '12m', '10m', '6m']
    const BAND_STATUS_LABEL = { C: '✅ Confirmed', W: '⬜ Worked', null: '—' }

    // Only export worked entities (not the missingDXCC placeholders)
    const workedEntries = filteredData.filter(([_, data]) => data.total > 0)

    const files = []

    // ── Individual Entity Notes ──────────────────────────────────────────
    workedEntries.forEach(([id, data]) => {
      const isConfirmedEntity = BANDS_ALL.some(b => data.bands[b] === 'C')
      const status = isConfirmedEntity ? 'confirmed' : 'worked'

      // Build tags list
      const tags = ['dxcc', 'amateur-radio']
      if (data.cont) tags.push(`continent/${data.cont}`)
      tags.push(status)
      if (data.deleted) tags.push('deleted-entity')

      // Frontmatter
      const frontmatter = [
        '---',
        `dxcc_id: ${id}`,
        `country: "${data.country.replace(/"/g, "'")}"`  ,
        `prefix: "${data.prefix || ''}"`  ,
        `continent: ${data.cont || 'unknown'}`,
        `status: ${status}`,
        `total_qsos: ${data.total}`,
        `lotw: ${data.lotw}`,
        `eqsl: ${data.eqsl}`,
        `qrz: ${data.qrz}`,
        `qsl: ${data.qsl}`,
        data.mostWantedRank ? `most_wanted_rank: ${data.mostWantedRank}` : `most_wanted_rank: null`,
        data.lastQso ? `last_qso: ${formatQsoDate(data.lastQso)}` : `last_qso: null`,
        data.deleted ? `deleted: true` : `deleted: false`,
        (() => { const url = getWikipediaUrl(id); return url ? `wikipedia: "${url}"` : `wikipedia: null` })(),
        `tags:`,
        ...tags.map(t => `  - ${t}`),
        `updated: ${exportDate}`,
        '---',
      ].join('\n')

      // Band status table
      const bandRows = BANDS_ALL.map(band => {
        const status = data.bands[band]
        const label = BAND_STATUS_LABEL[status] || '—'
        const lastQso = data.bandLastQso?.[band] ? formatQsoDate(data.bandLastQso[band]) : ''
        const lastCall = data.bandLastQsoCall?.[band] || ''
        const detail = lastQso ? ` *(${lastQso}${lastCall ? ', ' + lastCall : ''})*` : ''
        return `| ${band.padEnd(4)} | ${label}${detail} |`
      }).join('\n')

      // Confirmation section
      const confirmIcons = [
        `LoTW: ${data.lotw ? '✅' : '❌'}`,
        `eQSL: ${data.eqsl ? '✅' : '❌'}`,
        `QRZ: ${data.qrz ? '✅' : '❌'}`,
        `QSL: ${data.qsl ? '✅' : '❌'}`,
      ].join('  ·  ')

      const body = [
        `# ${data.country}${data.prefix ? ` (${data.prefix})` : ''}`,
        '',
        `> [!info] DXCC Entity ${id}${data.deleted ? ' *(deleted)*' : ''}`,
        `> Continent: **${data.cont || 'unknown'}** · Total QSOs: **${data.total}** · Status: **${status}**`,
        data.mostWantedRank ? `> Most Wanted Rank: **#${data.mostWantedRank}**` : '',
        '',
        '## QSL Status',
        '',
        confirmIcons,
        '',
        (() => { const url = getWikipediaUrl(id); return url ? `[Wikipedia: ${data.country}](${url})` : '' })(),
        '',
        '## Band Activity',
        '',
        '| Band | Status |',
        '|------|--------|',
        bandRows,
        '',
        '---',
        `*Exported from [[DXCC Overview]] on ${exportTime} by DXCC Analyzer Pro*`,
      ].filter(line => line !== null).join('\n')

      // Sanitize filename: replace characters invalid in most filesystems
      const safeName = data.country.replace(/[\/\\:*?"<>|]/g, '-')
      files.push({
        name: `DXCC/${safeName} (${id}).md`,
        content: frontmatter + '\n\n' + body,
      })
    })

    // ── Overview Note ────────────────────────────────────────────────────
    const totalWorked = workedEntries.length
    const totalConfirmed = workedEntries.filter(([_, d]) => BANDS_ALL.some(b => d.bands[b] === 'C')).length
    const confirmRate = totalWorked > 0 ? ((totalConfirmed / totalWorked) * 100).toFixed(1) : 0

    // Top 10 by QSOs
    const top10 = [...workedEntries]
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 10)
      .map(([id, d]) => `| [[${d.country.replace(/[\/\\:*?"<>|]/g, '-')} (${id})\|${d.country}]] | ${d.prefix || '-'} | ${d.cont} | ${d.total} | ${d.lotw ? '✅' : '❌'} |`)
      .join('\n')

    // Active filters summary
    const filterParts = []
    if (filterMode !== 'all') filterParts.push(`Mode: ${activeFilterLabels.mode[filterMode]}`)
    if (filterStatus !== 'all') filterParts.push(`Status: ${activeFilterLabels.status[filterStatus]}`)
    if (filterContinent !== 'all') filterParts.push(`Continent: ${filterContinent}`)
    if (filterBand !== 'all') filterParts.push(`Band: ${filterBand}`)
    if (filterConfirmation !== 'all') filterParts.push(`Platform: ${activeFilterLabels.confirmation[filterConfirmation]}`)
    if (filterDatePreset !== 'all') filterParts.push(`Date: ${getDateFilterLabel()}`)
    if (filterSnrRcvd !== 'all') filterParts.push(`RX SNR: ${activeFilterLabels.snr[filterSnrRcvd]}`)
    if (filterSnrSent !== 'all') filterParts.push(`TX SNR: ${activeFilterLabels.snr[filterSnrSent]}`)
    if (searchTerm) filterParts.push(`Search: "${searchTerm}"`)
    const filtersNote = filterParts.length > 0
      ? `> [!warning] Filtered Export\n> This export includes only a filtered subset: ${filterParts.join(' · ')}\n`
      : ''

    const overviewFrontmatter = [
      '---',
      `title: DXCC Overview`,
      `callsign: DK9RC`,
      `total_worked: ${totalWorked}`,
      `total_confirmed: ${totalConfirmed}`,
      `confirmation_rate: ${confirmRate}`,
      `export_date: ${exportDate}`,
      `tags:`,
      `  - dxcc`,
      `  - amateur-radio`,
      `  - overview`,
      '---',
    ].join('\n')

    const overviewBody = [
      '# DXCC Overview',
      '',
      `> [!success] Progress as of ${exportDate}`,
      `> **Worked:** ${totalWorked} · **Confirmed:** ${totalConfirmed} · **Rate:** ${confirmRate}%`,
      '',
      filtersNote,
      '## Top 10 Entities by QSOs',
      '',
      '| Entity | Prefix | Cont | QSOs | LoTW |',
      '|--------|--------|------|------|------|',
      top10,
      '',
      '## All Entities',
      '',
      workedEntries
        .sort((a, b) => a[1].country.localeCompare(b[1].country))
        .map(([id, d]) => {
          const safeName = d.country.replace(/[\/\\:*?"<>|]/g, '-')
          const isConf = BANDS_ALL.some(b => d.bands[b] === 'C')
          return `- ${isConf ? '✅' : '⬜'} [[${safeName} (${id})|${d.country}]]${d.prefix ? ` *(${d.prefix})*` : ''} — ${d.total} QSOs`
        })
        .join('\n'),
      '',
      '---',
      `*Generated by DXCC Analyzer Pro on ${exportTime} — 73 de DK9RC*`,
    ].join('\n')

    files.push({
      name: 'DXCC Overview.md',
      content: overviewFrontmatter + '\n\n' + overviewBody,
    })

    // ── Dataview Queries Note ────────────────────────────────────────────
    const dvFolder = '!Amateur Radio/Radio - DXCC Analysis/DXCC'
    const dataviewContent = [
      '---',
      'title: DXCC Dataview Queries',
      'tags:',
      '  - dxcc',
      '  - amateur-radio',
      '  - dataview',
      '  - reference',
      '---',
      '',
      '# DXCC Dataview Queries',
      '',
      '> [!info] Voraussetzung',
      '> Das **Dataview**-Plugin muss installiert und aktiviert sein.',
      `> Alle Queries gehen davon aus, dass die Entity-Notes im Ordner \`${dvFolder}/\` liegen.`,
      '',
      '---',
      '',
      '## 1 — Unconfirmed Entities (Worked, aber nicht bestätigt)',
      '',
      '```dataview',
      'TABLE prefix, continent, total_qsos, last_qso AS "Last QSO"',
      `FROM "${dvFolder}"`,
      'WHERE status = "worked"',
      'SORT continent ASC',
      '```',
      '',
      '---',
      '',
      '## 2 — Entities nach Kontinent gruppiert',
      '',
      '```dataview',
      'TABLE rows.file.link AS "Entity", rows.prefix AS "Prefix", rows.total_qsos AS "QSOs"',
      `FROM "${dvFolder}"`,
      'WHERE status != "missing"',
      'GROUP BY continent',
      'SORT continent ASC',
      '```',
      '',
      '---',
      '',
      '## 3 — Top 20 nach QSO-Zahl',
      '',
      '```dataview',
      'TABLE prefix, continent, total_qsos AS "QSOs", status',
      `FROM "${dvFolder}"`,
      'WHERE status != "missing"',
      'SORT total_qsos DESC',
      'LIMIT 20',
      '```',
      '',
      '---',
      '',
      '## 4 — Entities ohne LoTW-Bestätigung',
      '',
      '```dataview',
      'TABLE prefix, continent, total_qsos AS "QSOs", last_qso AS "Last QSO"',
      `FROM "${dvFolder}"`,
      'WHERE lotw = false AND status = "confirmed"',
      'SORT continent ASC',
      '```',
      '',
      '---',
      '',
      '## 5 — Wikipedia-Links aller Entities',
      '',
      '```dataview',
      'TABLE prefix, continent, total_qsos AS "QSOs", wikipedia AS "Wikipedia"',
      `FROM "${dvFolder}"`,
      'WHERE wikipedia != null',
      'SORT country ASC',
      '```',
      '',
      '---',
      '',
      '## 6 — Aktivitäts-Timeline (letzte 15 QSOs)',
      '',
      '```dataview',
      'TABLE country, prefix, last_qso AS "Last QSO", total_qsos AS "QSOs"',
      `FROM "${dvFolder}"`,
      'WHERE last_qso != null',
      'SORT last_qso DESC',
      'LIMIT 15',
      '```',
      '',
      '---',
      '',
      `*Queries für [[DXCC Overview]] · DK9RC · Exportiert ${exportDate}*`,
    ].join('\n')

    files.push({
      name: 'DXCC Dataview Queries.md',
      content: dataviewContent,
    })

    // ── Not Worked Overview ──────────────────────────────────────────────
    const workedIds = new Set(workedEntries.map(([id]) => id))
    const allActive = getAllActiveDXCC()
    const notWorkedEntities = allActive
      .filter(entity => !workedIds.has(entity.id))
      .sort((a, b) => a.cont.localeCompare(b.cont) || a.name.localeCompare(b.name))

    const CONT_NAMES = {
      AF: 'Africa', AN: 'Antarctica', AS: 'Asia',
      EU: 'Europe', NA: 'North America', OC: 'Oceania', SA: 'South America'
    }

    // Group by continent
    const notWorkedByCont = {}
    notWorkedEntities.forEach(entity => {
      const cont = entity.cont || '??'
      if (!notWorkedByCont[cont]) notWorkedByCont[cont] = []
      notWorkedByCont[cont].push(entity)
    })

    const notWorkedFrontmatter = [
      '---',
      'title: DXCC Overview - Not Worked',
      `callsign: DK9RC`,
      `total_not_worked: ${notWorkedEntities.length}`,
      `export_date: ${exportDate}`,
      'tags:',
      '  - dxcc',
      '  - amateur-radio',
      '  - not-worked',
      '  - overview',
      '---',
    ].join('\n')

    const notWorkedBody = [
      '# DXCC Overview \u2014 Not Worked',
      '',
      `> [!warning] ${notWorkedEntities.length} Entities noch nicht gearbeitet`,
      `> Stand: ${exportDate} \u00b7 Gearbeitet: ${workedEntries.length} \u00b7 Gesamt aktiv: ${allActive.length}`,
      '',
      ...Object.entries(notWorkedByCont)
        .sort((a, b) => (CONT_NAMES[a[0]] || a[0]).localeCompare(CONT_NAMES[b[0]] || b[0]))
        .flatMap(([cont, entities]) => [
          `## ${CONT_NAMES[cont] || cont} (${entities.length})`,
          '',
          '| Entity | DXCC# | Wikipedia |',
          '|--------|-------|-----------|',
          ...entities.map(entity => {
            const wpUrl = getWikipediaUrl(entity.id)
            const wpLink = wpUrl ? `[\u2197](${wpUrl})` : '\u2014'
            return `| ${entity.name} | ${entity.id} | ${wpLink} |`
          }),
          '',
        ]),
      '---',
      `*Generiert von DXCC Analyzer Pro \u00b7 ${exportTime} \u00b7 73 de DK9RC*`,
    ].join('\n')

    files.push({
      name: 'DXCC Overview - Not Worked.md',
      content: notWorkedFrontmatter + '\n\n' + notWorkedBody,
    })

    // ── Build ZIP and trigger download ───────────────────────────────────
    // Simple ZIP builder (no external library needed)
    // Uses the File System Access API if available, otherwise falls back to
    // downloading files individually (up to a user-defined batch).
    // For simplicity we use a pure-JS micro-zip approach.
    const utf8 = new TextEncoder()

    const toU32LE = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b }
    const toU16LE = (n) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, n, true); return b }

    // CRC-32 table
    const crcTable = (() => {
      const t = new Uint32Array(256)
      for (let i = 0; i < 256; i++) {
        let c = i
        for (let j = 0; j < 8; j++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
        t[i] = c
      }
      return t
    })()
    const crc32 = (data) => {
      let crc = 0xFFFFFFFF
      for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8)
      return (crc ^ 0xFFFFFFFF) >>> 0
    }

    const concat = (...arrays) => {
      const total = arrays.reduce((s, a) => s + a.length, 0)
      const out = new Uint8Array(total)
      let offset = 0
      for (const a of arrays) { out.set(a, offset); offset += a.length }
      return out
    }

    const localHeaders = []
    const centralHeaders = []
    let offset = 0
    const dosDate = (() => {
      const d = new Date()
      return ((d.getFullYear() - 1980) << 25 | (d.getMonth() + 1) << 21 | d.getDate() << 16 |
               d.getHours() << 11 | d.getMinutes() << 5 | (d.getSeconds() >> 1)) >>> 0
    })()
    const dosDateBytes = toU32LE(dosDate)

    for (const file of files) {
      const nameBytes = utf8.encode(file.name)
      const dataBytes = utf8.encode(file.content)
      const crc = crc32(dataBytes)
      const localHeader = concat(
        new Uint8Array([0x50, 0x4B, 0x03, 0x04]), // local file header signature
        toU16LE(20),         // version needed
        toU16LE(0),          // general purpose bit flag
        toU16LE(0),          // compression method (stored)
        dosDateBytes,        // last mod time+date
        toU32LE(crc),        // crc-32
        toU32LE(dataBytes.length), // compressed size
        toU32LE(dataBytes.length), // uncompressed size
        toU16LE(nameBytes.length),
        toU16LE(0),          // extra field length
        nameBytes,
        dataBytes,
      )
      const centralHeader = concat(
        new Uint8Array([0x50, 0x4B, 0x01, 0x02]), // central directory signature
        toU16LE(20),         // version made by
        toU16LE(20),         // version needed
        toU16LE(0),          // general purpose bit flag
        toU16LE(0),          // compression method
        dosDateBytes,
        toU32LE(crc),
        toU32LE(dataBytes.length),
        toU32LE(dataBytes.length),
        toU16LE(nameBytes.length),
        toU16LE(0),          // extra field length
        toU16LE(0),          // file comment length
        toU16LE(0),          // disk number start
        toU16LE(0),          // internal attributes
        toU32LE(0),          // external attributes
        toU32LE(offset),     // relative offset of local header
        nameBytes,
      )
      localHeaders.push(localHeader)
      centralHeaders.push(centralHeader)
      offset += localHeader.length
    }

    const centralStart = offset
    const centralSize = centralHeaders.reduce((s, h) => s + h.length, 0)
    const eocd = concat(
      new Uint8Array([0x50, 0x4B, 0x05, 0x06]), // end of central directory signature
      toU16LE(0),            // disk number
      toU16LE(0),            // disk with start of central directory
      toU16LE(files.length), // entries on this disk
      toU16LE(files.length), // total entries
      toU32LE(centralSize),
      toU32LE(centralStart),
      toU16LE(0),            // comment length
    )

    const zipBytes = concat(...localHeaders, ...centralHeaders, eocd)
    const blob = new Blob([zipBytes], { type: 'application/zip' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `dxcc-obsidian-${exportDate}.zip`
    a.click()
    URL.revokeObjectURL(url)
  }

  // --- Feature 12a: JSON Export ---
  const exportToJSON = () => {
    if (!filteredData.length) return
    const output = filteredData.map(([id, data]) => ({
      dxccId: id,
      country: data.country,
      prefix: data.prefix || null,
      mostWantedRank: data.mostWantedRank || null,
      deleted: data.deleted || false,
      continent: data.cont,
      totalQsos: getDisplayQsos(data),
      bands: Object.fromEntries(BANDS.map(b => [b, getDisplayBandStatus(data, b) || null])),
      confirmations: {
        lotw: !!getDisplayConfirmation(data, 'lotw'),
        eqsl: !!getDisplayConfirmation(data, 'eqsl'),
        qrz:  !!getDisplayConfirmation(data, 'qrz'),
        qsl:  !!getDisplayConfirmation(data, 'qsl'),
      },
      wikipediaUrl: getWikipediaUrl(id) || null
    }))
    const json = JSON.stringify({ exportedAt: new Date().toISOString(), count: output.length, entities: output }, null, 2)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'dxcc-analysis.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  // --- Feature 12b: ADIF Export ---
  const exportToADIF = () => {
    const qsoList = logData?.qsos
    if (!qsoList?.length) return
    // Build set of DXCC IDs currently in filteredData
    const filteredIds = new Set(filteredData.map(([id]) => id))
    // Filter original QSOs to only those matching visible entities (respecting pre-analysis filters too)
    const { from: dateFrom, to: dateTo } = getDateRange(filterDatePreset)
    const matchingQsos = qsoList.filter(qso => {
      if (!filteredIds.has(qso.DXCC)) return false
      if (filterMode !== 'all' && categorizeMode(qso.MODE) !== filterMode) return false
      if (filterOperator !== 'all') {
        const call = (qso.STATION_CALLSIGN || qso.OPERATOR || '').toUpperCase()
        if (call !== filterOperator.toUpperCase()) return false
      }
      if (dateFrom || dateTo) {
        const d = qso.QSO_DATE || ''
        if (dateFrom && d < dateFrom) return false
        if (dateTo && d > dateTo) return false
      }
      return true
    })

    if (!matchingQsos.length) return

    const lines = ['ADIF Export from DXCC Analyzer Pro', `<ADIF_VER:5>3.1.6`, `<PROGRAMID:16>DXCCAnalyzerPro`, '<EOH>', '']
    matchingQsos.forEach(qso => {
      const fields = Object.entries(qso)
        .filter(([, v]) => v != null && v !== '')
        .map(([k, v]) => { const s = String(v); return `<${k}:${s.length}>${s}` })
        .join(' ')
      lines.push(fields + ' <EOR>')
    })

    const blob = new Blob([lines.join('\n')], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'dxcc-filtered.adif'
    a.click()
    URL.revokeObjectURL(url)
  }

  // Get human-readable date filter label
  const getDateFilterLabel = () => {
    if (filterDatePreset === 'all') return ''
    if (filterDatePreset === 'custom') {
      const from = filterDateFrom || dateRange.min || '...'
      const to = filterDateTo || dateRange.max || '...'
      return `${from} – ${to}`
    }
    return activeFilterLabels.date[filterDatePreset]
  }

  // Active filter labels for display
  const activeFilterLabels = {
    mode: { ssb: 'SSB', cw: 'CW', digital: 'Digital' },
    status: { confirmed: 'Confirmed', worked: 'Worked Only', notworked: 'Not Worked', allentities: 'All Entities' },
    confirmation: CONFIRM_FILTER_LABELS,
    date: { thisyear: 'This Year', lastyear: 'Last Year', last12m: 'Last 12 Months', custom: 'Custom Range' },
    snr: {
      '-20': '-20 dB or higher',
      '-15': '-15 dB or higher',
      '-10': '-10 dB or higher',
      '-5': '-5 dB or higher',
      '0': '0 dB or higher',
      '+5': '+5 dB or higher',
      '+10': '+10 dB or higher'
    }
  }

  // Pagination
  const showAll = itemsPerPage === 0
  const totalPages = showAll ? 1 : Math.ceil(filteredData.length / itemsPerPage)
  const paginatedData = showAll
    ? filteredData
    : filteredData.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
      )

  // --- Feature 10: Keyboard Shortcuts (placed after pagination so showAll/totalPages are defined) ---
  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = document.activeElement?.tagName
      const isInput = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA'

      if (e.key === 'Escape') {
        if (searchTerm) {
          setSearchTerm('')
          setCurrentPage(1)
        } else {
          document.activeElement?.blur()
        }
        return
      }

      if (isInput) return

      if (e.key === '/') {
        e.preventDefault()
        searchInputRef.current?.focus()
        return
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 's') {
        e.preventDefault()
        handleShare()
        return
      }

      if (!showAll && totalPages > 1) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault()
          setCurrentPage(p => Math.min(totalPages, p + 1))
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault()
          setCurrentPage(p => Math.max(1, p - 1))
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, showAll, totalPages])

  /**
   * Export to CSV
   */
  const exportToCSV = () => {
    if (!filteredData.length) return

    // RFC-4180 compliant CSV cell escaping
    const csvCell = (val) => {
      const s = String(val ?? '')
      // Quote if contains comma, double-quote, or newline
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`
      }
      return s
    }
    const csvRow = (cells) => cells.map(csvCell).join(',')

    // Build filter info line
    const filters = []
    if (searchTerm) filters.push(`Search: ${searchTerm}`)
    if (filterStatus !== 'all') filters.push(`Status: ${activeFilterLabels.status[filterStatus]}`)
    if (filterMode !== 'all') filters.push(`Mode: ${activeFilterLabels.mode[filterMode]}`)
    if (filterOperator !== 'all') filters.push(`Operator: ${filterOperator}`)
    if (filterContinent !== 'all') filters.push(`Continent: ${filterContinent}`)
    if (filterConfirmation !== 'all') filters.push(`Platform: ${activeFilterLabels.confirmation[filterConfirmation]}`)
    if (filterBand !== 'all') filters.push(`Band: ${filterBand}`)
    if (filterDatePreset !== 'all') filters.push(`Date: ${getDateFilterLabel()}`)
    if (filterSnrRcvd !== 'all') filters.push(`RX SNR: ${activeFilterLabels.snr[filterSnrRcvd]}`)
    if (filterSnrSent !== 'all') filters.push(`TX SNR: ${activeFilterLabels.snr[filterSnrSent]}`)

    const headers = ['DXCC ID', 'Country', 'Prefix', 'Most Wanted Rank', 'Deleted', 'Continent', 'Total QSOs', ...BANDS, 'LOTW', 'eQSL', 'QRZ', 'QSL', 'Last QSO', 'Last QSO Band', 'Last QSO Call', 'Stale', 'Wikipedia']
    const rows = filteredData.map(([id, data]) => {
      const isStale = BANDS.some(band =>
        getDisplayBandStatus(data, band) === 'W' && isOlderThan5Years(data.bandLastQso?.[band])
      )
      return [
        id,
        data.country,
        data.prefix || '',
        data.mostWantedRank || '',
        data.deleted ? 'Yes' : '',
        data.cont,
        getDisplayQsos(data),
        ...BANDS.map(band => getDisplayBandStatus(data, band) || ''),
        getDisplayConfirmation(data, 'lotw') ? 'Yes' : 'No',
        getDisplayConfirmation(data, 'eqsl') ? 'Yes' : 'No',
        getDisplayConfirmation(data, 'qrz') ? 'Yes' : 'No',
        getDisplayConfirmation(data, 'qsl') ? 'Yes' : 'No',
        formatQsoDate(data.lastQso) || '',
        data.lastQsoBand || '',
        data.lastQsoCall || '',
        isStale ? 'Yes' : 'No',
        getWikipediaUrl(id) || ''
      ]
    })

    const csvLines = []
    if (filters.length > 0) {
      csvLines.push(csvCell(`Filtered by: ${filters.join(' | ')}`))
    }
    csvLines.push(csvRow(headers))
    rows.forEach(r => csvLines.push(csvRow(r)))

    // Build filename from active filters (fixed order, sanitized for filesystem)
    const sanitize = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    const filenameParts = ['dxcc-analysis']
    if (filterMode !== 'all') filenameParts.push(sanitize(activeFilterLabels.mode[filterMode]))
    if (filterOperator !== 'all') filenameParts.push(sanitize(filterOperator))
    if (filterDatePreset !== 'all') filenameParts.push(sanitize(getDateFilterLabel()))
    if (filterStatus !== 'all') filenameParts.push(sanitize(activeFilterLabels.status[filterStatus]))
    if (filterContinent !== 'all') filenameParts.push(sanitize(filterContinent))
    if (filterBand !== 'all') filenameParts.push(sanitize(filterBand))
    if (filterConfirmation !== 'all') filenameParts.push(sanitize(activeFilterLabels.confirmation[filterConfirmation]))
    if (searchTerm) filenameParts.push(sanitize(searchTerm))
    const filename = filenameParts.join('_') + '.csv'

    const csv = csvLines.join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  /**
   * Print charts only (2x2 grid, no table)
   */
  const handlePrintCharts = () => {
    setPrintMode('charts')
  }

  /**
   * Print full report (optionally with charts if visible)
   */
  const handlePrintReport = () => {
    if (showCharts && chartData) {
      setPrintMode('report')
    } else {
      window.print()
    }
  }

  // Print orchestration: when printMode changes, render print charts then trigger window.print()
  useEffect(() => {
    if (printMode === 'none') return

    // Set data-print-mode attribute immediately so CSS rules apply
    if (containerRef.current) {
      containerRef.current.dataset.printMode = printMode
    }

    // Wait for React to re-render with new height, then wait for Recharts SVG animation
    const frameId = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        // Give Recharts enough time to fully recalculate and render SVG bars at new height
        // 1200ms: covers 5 charts resizing simultaneously + default 400ms Recharts animation
        const timerId = setTimeout(() => {
          const cleanup = () => {
            setPrintMode('none')
            if (containerRef.current) {
              delete containerRef.current.dataset.printMode
            }
          }

          window.addEventListener('afterprint', cleanup, { once: true })
          window.print()

          // Fallback cleanup if afterprint doesn't fire
          setTimeout(() => {
            if (containerRef.current?.dataset.printMode) {
              cleanup()
            }
          }, 1000)
        }, 1200)

        return () => clearTimeout(timerId)
      })
    })

    return () => cancelAnimationFrame(frameId)
  }, [printMode])

  /**
   * Handle column sort
   */
  const handleSort = (column) => {
    if (sortColumn === column) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc')
    } else {
      setSortColumn(column)
      // Bands and confirmation columns default to descending (show C/✓ first)
      const descFirst = BANDS.includes(column) || ['lotw', 'eqsl', 'qrz', 'qsl', 'qsos'].includes(column)
      setSortDirection(descFirst ? 'desc' : 'asc')
    }
    setCurrentPage(1)
  }

  const sortIndicator = (column) => {
    if (sortColumn !== column) return <span className="ml-1 text-gray-600 text-xs">&#9650;</span>
    return sortDirection === 'asc'
      ? <ChevronUp className="inline w-4 h-4 ml-1" />
      : <ChevronDown className="inline w-4 h-4 ml-1" />
  }

  return (
    <div ref={containerRef} className="container mx-auto px-4 py-8 max-w-[1800px]">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-4xl font-bold mb-2 text-center">DXCC Analyzer Pro</h1>
        <p className="text-gray-400 text-center">Amateur Radio Logbook Analysis Tool v2.9.3</p>
        {logData && fileName && (
          <>
            {/* Screen: Filename + Reload Button */}
            <div className="flex items-center justify-center gap-3 mt-3 print:hidden">
              <span className="text-gray-400 text-sm">📄 {fileName}</span>
              <label className="inline-flex items-center gap-1 px-3 py-1 bg-gray-700 hover:bg-gray-600 rounded-lg cursor-pointer transition text-sm">
                <RefreshCw className="w-4 h-4" />
                Reload
                <input
                  type="file"
                  accept={__SINGLEFILE__ ? ".adi,.adif,.mdb,.accdb" : ".adi,.adif,.sqlite,.SQLite,.hrdsql,.mdb,.accdb"}
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            {/* Print: Filename + Active Filters */}
            <div className="hidden print:block text-center mt-2 text-sm">
              <div className="font-medium">File: {fileName}</div>
              {hasActiveFilters && (
                <div className="text-xs mt-1">
                  Filters: {[
                    filterMode !== 'all' && `Mode: ${activeFilterLabels.mode[filterMode]}`,
                    filterOperator !== 'all' && `Operator: ${filterOperator}`,
                    filterStatus !== 'all' && `Status: ${activeFilterLabels.status[filterStatus]}`,
                    filterContinent !== 'all' && `Continent: ${filterContinent}`,
                    filterConfirmation !== 'all' && `Platform: ${activeFilterLabels.confirmation[filterConfirmation]}`,
                    filterBand !== 'all' && `Band: ${filterBand}`,
                    filterDatePreset !== 'all' && `Date: ${getDateFilterLabel()}`,
                    filterSnrRcvd !== 'all' && `RX SNR: ${activeFilterLabels.snr[filterSnrRcvd]}`,
                    filterSnrSent !== 'all' && `TX SNR: ${activeFilterLabels.snr[filterSnrSent]}`,
                    searchTerm && `Search: "${searchTerm}"`
                  ].filter(Boolean).join(' | ')}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* File Upload */}
      {!logData && (
        <div className="bg-gray-800 rounded-lg p-12 text-center border-2 border-dashed border-gray-600">
          <Upload className="mx-auto mb-4 w-16 h-16 text-gray-500" />
          <h2 className="text-2xl font-semibold mb-2">Upload Your Logbook</h2>
          <p className="text-gray-400 mb-6">{__SINGLEFILE__ ? 'Supports ADIF (.adi/.adif) and DXKeeper (.mdb/.accdb)' : 'Supports ADIF (.adi/.adif), Log4OM (.SQLite), HRD (.hrdsql), and DXKeeper (.mdb/.accdb)'} — all processing happens locally in your browser</p>
          <label className="inline-block px-6 py-3 bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer transition">
            <span>Choose File</span>
            <input
              type="file"
              accept={__SINGLEFILE__ ? ".adi,.adif,.mdb,.accdb" : ".adi,.adif,.sqlite,.SQLite,.hrdsql,.mdb,.accdb"}
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>
      )}

      {/* Dashboard */}
      {logData && (
        <>
          {/* Statistics */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-4 mb-4">
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-gray-400 text-sm mb-1">Total QSOs</div>
              <div className="text-3xl font-bold">
                {hasActiveFilters ? filteredStats.totalQSOs : stats.totalQSOs}
              </div>
              {hasActiveFilters && filteredStats.totalQSOs !== unfilteredStats.totalQSOs && (
                <div className="text-gray-500 text-xs mt-1 print:hidden">of {unfilteredStats.totalQSOs} total</div>
              )}
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-gray-400 text-sm mb-1">DXCC Worked</div>
              <div className="text-3xl font-bold text-yellow-500">
                {hasActiveFilters ? filteredStats.worked : stats.worked}
              </div>
              {hasActiveFilters && filteredStats.worked !== unfilteredStats.worked && (
                <div className="text-gray-500 text-xs mt-1 print:hidden">of {unfilteredStats.worked} total</div>
              )}
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-gray-400 text-sm mb-1">DXCC Confirmed</div>
              <div className="text-3xl font-bold text-green-500">
                {hasActiveFilters ? filteredStats.confirmed : stats.confirmed}
              </div>
              {hasActiveFilters && filteredStats.confirmed !== unfilteredStats.confirmed && (
                <div className="text-gray-500 text-xs mt-1 print:hidden">of {unfilteredStats.confirmed} total</div>
              )}
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-gray-400 text-sm mb-1">DXCC Missing</div>
              <div className="text-3xl font-bold text-red-500">
                {hasActiveFilters ? filteredStats.missing : stats.missing}
              </div>
              {hasActiveFilters && filteredStats.missing !== stats.missing ? (
                <div className="text-gray-500 text-xs mt-1">of {stats.totalActive} active</div>
              ) : (
                <div className="text-gray-500 text-xs mt-1">of {stats.totalActive} active</div>
              )}
            </div>
            <div className="bg-gray-800 rounded-lg p-4">
              <div className="text-gray-400 text-sm mb-1">Confirmation Rate</div>
              <div className="text-3xl font-bold text-blue-500">
                {hasActiveFilters ? filteredStats.percentage : stats.percentage}%
              </div>
              {hasActiveFilters && filteredStats.percentage !== unfilteredStats.percentage && (
                <div className="text-gray-500 text-xs mt-1 print:hidden">overall {unfilteredStats.percentage}%</div>
              )}
            </div>
            {challengeStats && (
              <div className="bg-gray-800 rounded-lg p-4 relative group">
                <div className="text-gray-400 text-sm mb-1">
                  DXCC Challenge
                  {filterConfirmation !== 'all' && (
                    <span className="text-gray-500 text-xs"> ({CONFIRM_FILTER_LABELS[filterConfirmation]})</span>
                  )}
                </div>
                <div className="text-3xl font-bold">
                  <span className="text-green-500">{challengeStats.confirmed.toLocaleString('en-US')}</span>
                  <span className="text-lg text-gray-500 whitespace-nowrap"> / <span className="text-yellow-500">{challengeStats.worked.toLocaleString('en-US')}</span></span>
                </div>
                <div className="text-gray-500 text-xs mt-1">
                  {challengeStats.relevant
                    ? `of ${challengeStats.max.toLocaleString('en-US')} max`
                    : `${filterBand} not Challenge-relevant`}
                </div>
                {challengeStats.relevant && (
                  <div className="hidden group-hover:block print:hidden absolute right-0 top-full mt-1 z-20 bg-gray-900 border border-gray-700 rounded-lg p-2 text-xs shadow-lg">
                    <table>
                      <thead>
                        <tr className="text-gray-400">
                          <th className="px-2 text-left">Band</th>
                          <th className="px-2 text-right">Confirmed</th>
                          <th className="px-2 text-right">Worked</th>
                        </tr>
                      </thead>
                      <tbody>
                        {CHALLENGE_BANDS.filter(b => challengeStats.perBand[b]).map(b => (
                          <tr key={b}>
                            <td className="px-2">{b}</td>
                            <td className="px-2 text-right text-green-500">{challengeStats.perBand[b].confirmed}</td>
                            <td className="px-2 text-right text-yellow-500">{challengeStats.perBand[b].worked}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Charts Toggle */}
          <div className="mb-4 print:hidden flex gap-2">
            <button
              onClick={() => setShowCharts(prev => !prev)}
              className={`px-4 py-2 rounded-lg transition flex items-center gap-2 ${
                showCharts ? 'bg-blue-600 hover:bg-blue-700' : 'bg-gray-700 hover:bg-gray-600'
              }`}
            >
              <BarChart3 className="w-5 h-5" />
              {showCharts ? 'Hide Charts' : 'Show Charts'}
            </button>
            {showCharts && chartData && (
              <button
                onClick={handlePrintCharts}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 rounded-lg transition flex items-center gap-2"
              >
                <Printer className="w-5 h-5" />
                Print Charts
              </button>
            )}
          </div>

          {/* Charts Section */}
          {showCharts && chartData && (
            <div className={`chart-section grid grid-cols-1 md:grid-cols-2 gap-4 mb-6 ${printMode === 'none' ? 'print:hidden' : ''}`}>
              {/* Continent Breakdown - Stacked Bar Chart */}
              <div className="bg-gray-800 rounded-lg p-4">
                <h3 className="text-lg font-semibold mb-3 text-center">DXCC by Continent</h3>
                <ResponsiveContainer width="100%" height={printMode !== 'none' ? 195 : 300}>
                  <BarChart data={chartData.continentData} margin={printMode !== 'none' ? { top: 5, right: 5, left: -10, bottom: 5 } : { top: 5, right: 20, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                    <XAxis dataKey="name" tick={{ fill: '#9ca3af', fontSize: printMode !== 'none' ? 9 : 12 }} />
                    <YAxis tick={{ fill: '#9ca3af', fontSize: printMode !== 'none' ? 9 : 12 }} allowDecimals={false} width={printMode !== 'none' ? 30 : 60} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#1f2937', border: 'none', borderRadius: '8px', color: '#fff' }}
                      labelStyle={{ color: '#f3f4f6', fontWeight: 'bold', marginBottom: '4px' }}
                      itemStyle={{ color: '#d1d5db' }}
                      cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                      formatter={(value, name) => [value, name === 'confirmed' ? 'Confirmed' : name === 'workedOnly' ? 'Worked Only' : name === 'notWorked' ? 'Not Worked' : name]}
                    />
                    <Legend formatter={(value) => value === 'confirmed' ? 'Confirmed' : value === 'workedOnly' ? 'Worked Only' : value === 'notWorked' ? 'Not Worked' : value} />
                    <Bar dataKey="confirmed" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="workedOnly" stackId="a" fill="#eab308" radius={filterStatus === 'allentities' ? [0, 0, 0, 0] : [4, 4, 0, 0]} />
                    {filterStatus === 'allentities' && <Bar dataKey="notWorked" stackId="a" fill="#4b5563" radius={[4, 4, 0, 0]} />}
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Band Activity - Stacked Bar Chart */}
              <div className="bg-gray-800 rounded-lg p-4">
                <h3 className="text-lg font-semibold mb-3 text-center">Band Activity</h3>
                <ResponsiveContainer width="100%" height={printMode !== 'none' ? 195 : 300}>
                  <BarChart data={chartData.bandData} margin={printMode !== 'none' ? { top: 5, right: 5, left: -10, bottom: 5 } : { top: 5, right: 20, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                    <XAxis dataKey="name" tick={{ fill: '#9ca3af', fontSize: printMode !== 'none' ? 9 : 12 }} />
                    <YAxis tick={{ fill: '#9ca3af', fontSize: printMode !== 'none' ? 9 : 12 }} allowDecimals={false} width={printMode !== 'none' ? 30 : 60} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#1f2937', border: 'none', borderRadius: '8px', color: '#fff' }}
                      labelStyle={{ color: '#f3f4f6', fontWeight: 'bold', marginBottom: '4px' }}
                      itemStyle={{ color: '#d1d5db' }}
                      cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                      formatter={(value, name) => [value, name === 'confirmed' ? 'Confirmed' : name === 'workedOnly' ? 'Worked Only' : name === 'notWorked' ? 'Not Worked' : name]}
                    />
                    <Legend formatter={(value) => value === 'confirmed' ? 'Confirmed' : value === 'workedOnly' ? 'Worked Only' : value === 'notWorked' ? 'Not Worked' : value} />
                    <Bar dataKey="confirmed" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="workedOnly" stackId="a" fill="#eab308" radius={filterStatus === 'allentities' ? [0, 0, 0, 0] : [4, 4, 0, 0]} />
                    {filterStatus === 'allentities' && <Bar dataKey="notWorked" stackId="a" fill="#4b5563" radius={[4, 4, 0, 0]} />}
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Confirmation Platforms - Horizontal Bar Chart */}
              <div className="bg-gray-800 rounded-lg p-4">
                <h3 className="text-lg font-semibold mb-3 text-center">Confirmation Platforms</h3>
                <ResponsiveContainer width="100%" height={printMode !== 'none' ? 195 : 300}>
                  <BarChart data={chartData.platformData} layout="vertical" margin={printMode !== 'none' ? { top: 5, right: 5, left: 0, bottom: 5 } : { top: 5, right: 20, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" horizontal={false} />
                    <XAxis type="number" tick={{ fill: '#9ca3af', fontSize: printMode !== 'none' ? 9 : 12 }} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" tick={{ fill: '#9ca3af', fontSize: printMode !== 'none' ? 9 : 12 }} width={printMode !== 'none' ? 35 : 50} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#1f2937', border: 'none', borderRadius: '8px', color: '#fff' }}
                      labelStyle={{ color: '#f3f4f6', fontWeight: 'bold', marginBottom: '4px' }}
                      itemStyle={{ color: '#d1d5db' }}
                      cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                      formatter={(value) => [`${value} entities`, 'Confirmed']}
                    />
                    <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                      {chartData.platformData.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Band x Continent Heatmap */}
              <div className="bg-gray-800 rounded-lg p-4">
                <h3 className="text-lg font-semibold mb-3 text-center">Band x Continent</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr>
                        <th className="px-2 py-1 text-left text-gray-400"></th>
                        {chartData.bandsToShow.map(band => (
                          <th key={band} className="px-2 py-1 text-center text-gray-400 text-xs">{band}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {chartData.heatmapData.map(row => {
                        const maxVal = Math.max(...chartData.bandsToShow.map(b => row[b] || 0), 1)
                        return (
                          <tr key={row.continent}>
                            <td className="px-2 py-1 font-medium text-gray-300">{row.continent}</td>
                            {chartData.bandsToShow.map(band => {
                              const total = row[band] || 0
                              const confirmed = row[`${band}_c`] || 0
                              const worked = row[`${band}_w`] || 0
                              const intensity = total / maxVal
                              return (
                                <td key={band} className="px-1 py-1 text-center" title={`${row.continent} ${band}: ${confirmed}C / ${worked}W`}>
                                  <div
                                    className={`rounded mx-auto flex items-center justify-center text-xs font-medium ${total === 0 ? 'heatmap-empty' : ''}`}
                                    style={{
                                      width: '36px',
                                      height: '28px',
                                      backgroundColor: total === 0
                                        ? '#374151'
                                        : confirmed >= worked
                                          ? `rgba(34, 197, 94, ${0.2 + intensity * 0.8})`
                                          : `rgba(234, 179, 8, ${0.2 + intensity * 0.8})`,
                                      color: total === 0 ? '#6b7280' : '#fff'
                                    }}
                                  >
                                    {total || '-'}
                                  </div>
                                </td>
                              )
                            })}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-center gap-4 mt-3 text-xs text-gray-400">
                  <span className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded" style={{ backgroundColor: 'rgba(34, 197, 94, 0.6)' }}></span> Mostly Confirmed</span>
                  <span className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded" style={{ backgroundColor: 'rgba(234, 179, 8, 0.6)' }}></span> Mostly Worked</span>
                  <span className="flex items-center gap-1"><span className="inline-block w-3 h-3 rounded bg-gray-700"></span> None</span>
                </div>
              </div>

            </div>
          )}

          {/* DXCC World Map — full width map showing all entities */}
          {showCharts && mapData && (
            <DXCCWorldMap entities={mapData} printMode={printMode} />
          )}

          {/* DXCC Progress Over Time — separate block outside the 2-column grid
              (avoids Chrome bug: grid-column spanning fails for items after page-break-before) */}
          {showCharts && progressData && (
            <div className={`progress-chart-card bg-gray-800 rounded-lg p-4 mb-6 ${printMode === 'none' ? 'print:hidden' : ''}`}>
              <h3 className="text-lg font-semibold mb-1 text-center">DXCC Progress Over Time</h3>
              <p className="text-xs text-gray-400 text-center mb-3">
                {[
                  'Cumulative new DXCC entities worked',
                  filterContinent !== 'all' && `in ${filterContinent}`,
                  filterBand !== 'all' && `on ${filterBand}`
                ].filter(Boolean).join(' ')}
              </p>
              <ResponsiveContainer width={printMode !== 'none' ? 1040 : '100%'} height={printMode === 'report' ? 195 : 300}>
                    <AreaChart data={progressData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                      <defs>
                        <linearGradient id="progressWorked" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#eab308" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#eab308" stopOpacity={0.05} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                      <XAxis
                        dataKey="period"
                        tick={{ fill: '#9ca3af', fontSize: printMode !== 'none' ? 9 : 12 }}
                        interval={Math.max(0, Math.ceil(progressData.length / 12) - 1)}
                        tickFormatter={(period) => progressData.find(d => d.period === period)?.label ?? period}
                      />
                      <YAxis
                        tick={{ fill: '#9ca3af', fontSize: printMode !== 'none' ? 9 : 12 }}
                        allowDecimals={false}
                        domain={[0, 'auto']}
                        width={printMode !== 'none' ? 30 : 45}
                      />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#1f2937', border: 'none', borderRadius: '8px', color: '#fff' }}
                        labelStyle={{ color: '#f3f4f6', fontWeight: 'bold', marginBottom: '4px' }}
                        itemStyle={{ color: '#d1d5db' }}
                        cursor={{ stroke: 'rgba(255,255,255,0.15)', strokeWidth: 1 }}
                        labelFormatter={(period) => {
                          if (typeof period === 'string' && period.includes('-')) {
                            const [yr, mo] = period.split('-')
                            const months = ['January','February','March','April','May','June','July','August','September','October','November','December']
                            return `${months[parseInt(mo) - 1]} ${yr}`
                          }
                          return String(period)
                        }}
                        formatter={(value) => [value, 'Worked']}
                      />
                      <Area
                        type="linear"
                        dataKey="worked"
                        name="Worked"
                        stroke="#eab308"
                        strokeWidth={2}
                        fill="url(#progressWorked)"
                        dot={false}
                        activeDot={{ r: 5, fill: '#eab308' }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
            </div>
          )}

          {/* DXCC Challenge Progress Over Time — same layout rules as the DXCC progress chart */}
          {showCharts && challengeProgressData && filterStatus !== 'notworked' && (
            <div className={`progress-chart-card bg-gray-800 rounded-lg p-4 mb-6 ${printMode === 'none' ? 'print:hidden' : ''}`}>
              <h3 className="text-lg font-semibold mb-1 text-center">DXCC Challenge Progress Over Time</h3>
              <p className="text-xs text-gray-400 text-center mb-3">
                {[
                  'Cumulative band points (worked / confirmed)',
                  filterConfirmation !== 'all' && `via ${CONFIRM_FILTER_LABELS[filterConfirmation]}`,
                  filterContinent !== 'all' && `in ${filterContinent}`,
                  filterBand !== 'all' && `on ${filterBand}`
                ].filter(Boolean).join(' ')}
              </p>
              <ResponsiveContainer width={printMode !== 'none' ? 1040 : '100%'} height={printMode === 'report' ? 195 : 300}>
                <AreaChart data={challengeProgressData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <defs>
                    <linearGradient id="challengeWorked" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#eab308" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#eab308" stopOpacity={0.05} />
                    </linearGradient>
                    <linearGradient id="challengeConfirmed" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22c55e" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#22c55e" stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                  <XAxis
                    dataKey="period"
                    tick={{ fill: '#9ca3af', fontSize: printMode !== 'none' ? 9 : 12 }}
                    interval={Math.max(0, Math.ceil(challengeProgressData.length / 12) - 1)}
                    tickFormatter={(period) => challengeProgressData.find(d => d.period === period)?.label ?? period}
                  />
                  <YAxis
                    tick={{ fill: '#9ca3af', fontSize: printMode !== 'none' ? 9 : 12 }}
                    allowDecimals={false}
                    domain={[0, 'auto']}
                    width={printMode !== 'none' ? 35 : 50}
                  />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#1f2937', border: 'none', borderRadius: '8px', color: '#fff' }}
                    labelStyle={{ color: '#f3f4f6', fontWeight: 'bold', marginBottom: '4px' }}
                    itemStyle={{ color: '#d1d5db' }}
                    cursor={{ stroke: 'rgba(255,255,255,0.15)', strokeWidth: 1 }}
                    labelFormatter={(period) => {
                      if (typeof period === 'string' && period.includes('-')) {
                        const [yr, mo] = period.split('-')
                        const months = ['January','February','March','April','May','June','July','August','September','October','November','December']
                        return `${months[parseInt(mo) - 1]} ${yr}`
                      }
                      return String(period)
                    }}
                    formatter={(value, name) => [value, name === 'confirmed' ? 'Confirmed' : 'Worked']}
                  />
                  <Legend formatter={(value) => value === 'confirmed' ? 'Confirmed' : 'Worked'} />
                  <Area type="linear" dataKey="worked" stroke="#eab308" strokeWidth={2} fill="url(#challengeWorked)" dot={false} activeDot={{ r: 5, fill: '#eab308' }} />
                  <Area type="linear" dataKey="confirmed" stroke="#22c55e" strokeWidth={2} fill="url(#challengeConfirmed)" dot={false} activeDot={{ r: 5, fill: '#22c55e' }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Print-only filter summary */}
          {hasActiveFilters && (
            <div className="print-filter-summary hidden print:block text-sm mb-4 border-b border-gray-300 pb-2">
              Filtered by: {[
                filterMode !== 'all' && `Mode: ${activeFilterLabels.mode[filterMode]}`,
                filterOperator !== 'all' && `Operator: ${filterOperator}`,
                filterStatus !== 'all' && `Status: ${activeFilterLabels.status[filterStatus]}`,
                filterContinent !== 'all' && `Continent: ${filterContinent}`,
                filterConfirmation !== 'all' && `Platform: ${activeFilterLabels.confirmation[filterConfirmation]}`,
                filterBand !== 'all' && `Band: ${filterBand}`,
                filterDatePreset !== 'all' && `Date: ${getDateFilterLabel()}`,
                filterSnrRcvd !== 'all' && `RX SNR: ${activeFilterLabels.snr[filterSnrRcvd]}`,
                filterSnrSent !== 'all' && `TX SNR: ${activeFilterLabels.snr[filterSnrSent]}`,
                searchTerm && `Search: "${searchTerm}"`
              ].filter(Boolean).join(' | ')}
            </div>
          )}

          {/* Active Filter Tags */}
          {hasActiveFilters && (
            <div className="flex flex-wrap items-center gap-2 mb-4 print:hidden">
              <span className="text-gray-400 text-sm">Active filters:</span>
              {searchTerm && (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-gray-700 rounded-full text-sm">
                  &quot;{searchTerm}&quot;
                  <X className="w-3 h-3 cursor-pointer hover:text-red-400" onClick={() => { setSearchTerm(''); setCurrentPage(1) }} />
                </span>
              )}
              {filterMode !== 'all' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-gray-700 rounded-full text-sm">
                  {activeFilterLabels.mode[filterMode]}
                  <X className="w-3 h-3 cursor-pointer hover:text-red-400" onClick={() => { setFilterMode('all'); setCurrentPage(1) }} />
                </span>
              )}
              {filterStatus !== 'all' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-gray-700 rounded-full text-sm">
                  {activeFilterLabels.status[filterStatus]}
                  <X className="w-3 h-3 cursor-pointer hover:text-red-400" onClick={() => { setFilterStatus('all'); setCurrentPage(1) }} />
                </span>
              )}
              {filterContinent !== 'all' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-gray-700 rounded-full text-sm">
                  {filterContinent}
                  <X className="w-3 h-3 cursor-pointer hover:text-red-400" onClick={() => { setFilterContinent('all'); setCurrentPage(1) }} />
                </span>
              )}
              {filterConfirmation !== 'all' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-gray-700 rounded-full text-sm">
                  {activeFilterLabels.confirmation[filterConfirmation]}
                  <X className="w-3 h-3 cursor-pointer hover:text-red-400" onClick={() => { setFilterConfirmation('all'); setCurrentPage(1) }} />
                </span>
              )}
              {filterOperator !== 'all' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-gray-700 rounded-full text-sm">
                  {filterOperator}
                  <X className="w-3 h-3 cursor-pointer hover:text-red-400" onClick={() => { setFilterOperator('all'); setCurrentPage(1) }} />
                </span>
              )}
              {filterBand !== 'all' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-gray-700 rounded-full text-sm">
                  {filterBand}
                  <X className="w-3 h-3 cursor-pointer hover:text-red-400" onClick={() => { setFilterBand('all'); setCurrentPage(1) }} />
                </span>
              )}
              {filterDatePreset !== 'all' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-gray-700 rounded-full text-sm">
                  {getDateFilterLabel()}
                  <X className="w-3 h-3 cursor-pointer hover:text-red-400" onClick={() => { setFilterDatePreset('all'); setFilterDateFrom(''); setFilterDateTo(''); setCurrentPage(1) }} />
                </span>
              )}
              {filterSnrRcvd !== 'all' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-gray-700 rounded-full text-sm">
                  RX {activeFilterLabels.snr[filterSnrRcvd]}
                  <X className="w-3 h-3 cursor-pointer hover:text-red-400" onClick={() => { setFilterSnrRcvd('all'); setCurrentPage(1) }} />
                </span>
              )}
              {filterSnrSent !== 'all' && (
                <span className="inline-flex items-center gap-1 px-3 py-1 bg-gray-700 rounded-full text-sm">
                  TX {activeFilterLabels.snr[filterSnrSent]}
                  <X className="w-3 h-3 cursor-pointer hover:text-red-400" onClick={() => { setFilterSnrSent('all'); setCurrentPage(1) }} />
                </span>
              )}
              <button
                onClick={resetAllFilters}
                className="text-sm text-red-400 hover:text-red-300 transition ml-2"
              >
                Reset All
              </button>
            </div>
          )}

          {/* Controls */}
          <div className="bg-gray-800 rounded-lg p-4 mb-6 flex flex-col gap-3 print:hidden">
            {/* Row 1: Filters */}
            <div className="flex flex-wrap gap-3 items-center">
            <div className="flex-1 min-w-[200px]">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Search country, DXCC ID, or prefix…  [/]"
                  value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1) }}
                  className={`w-full pl-10 ${searchTerm ? 'pr-9' : 'pr-4'} py-2 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500`}
                />
                {searchTerm && (
                  <X className="absolute right-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400 cursor-pointer hover:text-white" onClick={() => { setSearchTerm(''); setCurrentPage(1) }} />
                )}
              </div>
            </div>

            <div className="flex gap-2 flex-wrap">
              <button
                onClick={() => { setFilterStatus('all'); setCurrentPage(1) }}
                className={`px-3 py-2 rounded-lg transition text-sm ${
                  filterStatus === 'all' ? 'bg-blue-600' : 'bg-gray-700 hover:bg-gray-600'
                }`}
              >
                All
              </button>
              <button
                onClick={() => { setFilterStatus('confirmed'); setCurrentPage(1) }}
                className={`px-3 py-2 rounded-lg transition text-sm ${
                  filterStatus === 'confirmed' ? 'bg-green-600' : 'bg-gray-700 hover:bg-gray-600'
                }`}
              >
                Confirmed
              </button>
              <button
                onClick={() => { setFilterStatus('worked'); setCurrentPage(1) }}
                className={`px-3 py-2 rounded-lg transition text-sm ${
                  filterStatus === 'worked' ? 'bg-yellow-600' : 'bg-gray-700 hover:bg-gray-600'
                }`}
              >
                Worked Only
              </button>
              <button
                onClick={() => { setFilterStatus('notworked'); setCurrentPage(1) }}
                className={`px-3 py-2 rounded-lg transition text-sm ${
                  filterStatus === 'notworked' ? 'bg-red-600' : 'bg-gray-700 hover:bg-gray-600'
                }`}
              >
                Not Worked
              </button>
              <button
                onClick={() => { setFilterStatus('allentities'); setCurrentPage(1) }}
                className={`px-3 py-2 rounded-lg transition text-sm ${
                  filterStatus === 'allentities' ? 'bg-purple-600' : 'bg-gray-700 hover:bg-gray-600'
                }`}
              >
                All Entities
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Filter className="w-5 h-5 text-gray-400" />
              <select
                value={filterMode}
                onChange={(e) => {
                  setFilterMode(e.target.value)
                  setCurrentPage(1)
                }}
                className="px-4 py-2 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer hover:bg-gray-600 transition"
              >
                <option value="all">All Modes</option>
                <option value="ssb">SSB</option>
                <option value="cw">CW</option>
                <option value="digital">Digital</option>
              </select>
              {availableOperators.length > 1 && (
                <select
                  value={filterOperator}
                  onChange={(e) => {
                    setFilterOperator(e.target.value)
                    setCurrentPage(1)
                  }}
                  className="px-4 py-2 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer hover:bg-gray-600 transition"
                >
                  <option value="all">All Operators</option>
                  {availableOperators.map(op => (
                    <option key={op} value={op}>{op}</option>
                  ))}
                </select>
              )}
              <select
                value={filterContinent}
                onChange={(e) => {
                  setFilterContinent(e.target.value)
                  setCurrentPage(1)
                }}
                className="px-4 py-2 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer hover:bg-gray-600 transition"
              >
                <option value="all">All Continents</option>
                {availableContinents.map(cont => (
                  <option key={cont} value={cont}>{cont}</option>
                ))}
              </select>
              <select
                value={filterConfirmation}
                onChange={(e) => {
                  setFilterConfirmation(e.target.value)
                  setCurrentPage(1)
                }}
                className="px-4 py-2 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer hover:bg-gray-600 transition"
              >
                <option value="all">All Platforms</option>
                <option value="lotw">LOTW</option>
                <option value="eqsl">eQSL</option>
                <option value="qrz">QRZ</option>
                <option value="qsl">QSL</option>
                <option value="lotwqsl">LOTW + QSL</option>
              </select>
              <select
                value={filterBand}
                onChange={(e) => {
                  setFilterBand(e.target.value)
                  setCurrentPage(1)
                }}
                className="px-4 py-2 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer hover:bg-gray-600 transition"
              >
                <option value="all">All Bands</option>
                {BANDS.map(band => (
                  <option key={band} value={band}>{band}</option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Calendar className="w-5 h-5 text-gray-400" />
              <select
                value={filterDatePreset}
                onChange={(e) => {
                  const preset = e.target.value
                  setFilterDatePreset(preset)
                  if (preset !== 'custom') {
                    setFilterDateFrom('')
                    setFilterDateTo('')
                  }
                  setCurrentPage(1)
                }}
                className="px-4 py-2 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer hover:bg-gray-600 transition"
              >
                <option value="all">All Time</option>
                <option value="thisyear">This Year</option>
                <option value="lastyear">Last Year</option>
                <option value="last12m">Last 12 Months</option>
                <option value="custom">Custom Range</option>
              </select>
              {filterDatePreset === 'custom' && (
                <>
                  <input
                    type="date"
                    value={filterDateFrom}
                    min={dateRange.min}
                    max={filterDateTo || dateRange.max}
                    onChange={(e) => { setFilterDateFrom(e.target.value); setCurrentPage(1) }}
                    className="px-3 py-2 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                  <span className="text-gray-400 text-sm">–</span>
                  <input
                    type="date"
                    value={filterDateTo}
                    min={filterDateFrom || dateRange.min}
                    max={dateRange.max}
                    onChange={(e) => { setFilterDateTo(e.target.value); setCurrentPage(1) }}
                    className="px-3 py-2 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </>
              )}
            </div>

            {/* SNR Filter (RX/TX) */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-gray-400 text-sm">SNR:</span>
              <select
                value={filterSnrRcvd}
                onChange={(e) => { setFilterSnrRcvd(e.target.value); setCurrentPage(1) }}
                className="px-4 py-2 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer hover:bg-gray-600 transition text-sm"
                title="Filter by received signal strength (my RX)"
              >
                <option value="all">RX: All SNR</option>
                <option value="-20">RX ≥ -20 dB</option>
                <option value="-15">RX ≥ -15 dB</option>
                <option value="-10">RX ≥ -10 dB</option>
                <option value="-5">RX ≥ -5 dB</option>
                <option value="0">RX ≥ 0 dB</option>
                <option value="+5">RX ≥ +5 dB</option>
                <option value="+10">RX ≥ +10 dB</option>
              </select>
              <select
                value={filterSnrSent}
                onChange={(e) => { setFilterSnrSent(e.target.value); setCurrentPage(1) }}
                className="px-4 py-2 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer hover:bg-gray-600 transition text-sm"
                title="Filter by sent signal strength (their RX of me)"
              >
                <option value="all">TX: All SNR</option>
                <option value="-20">TX ≥ -20 dB</option>
                <option value="-15">TX ≥ -15 dB</option>
                <option value="-10">TX ≥ -10 dB</option>
                <option value="-5">TX ≥ -5 dB</option>
                <option value="0">TX ≥ 0 dB</option>
                <option value="+5">TX ≥ +5 dB</option>
                <option value="+10">TX ≥ +10 dB</option>
              </select>
            </div>
            </div>{/* end Row 1 */}

            {/* Row 2: Action Buttons */}
            <div className="flex flex-wrap gap-2 items-center">

            {/* Feature 9: Share Button */}
            <button
              onClick={handleShare}
              title="Copy filter link to clipboard (Ctrl+Shift+S)"
              className={`px-4 py-2 rounded-lg transition flex items-center gap-2 print:hidden ${shareCopied ? 'bg-green-600' : 'bg-teal-600 hover:bg-teal-700'}`}
            >
              <Share2 className="w-5 h-5" />
              {shareCopied ? 'Copied!' : 'Share'}
            </button>

            {/* Feature 11: Column Config Button */}
            <button
              onClick={() => setShowColumnConfig(v => !v)}
              title="Show/hide columns"
              className={`relative px-4 py-2 rounded-lg transition flex items-center gap-2 print:hidden ${
                showColumnConfig ? 'bg-blue-600' : hiddenColumns.size > 0 ? 'bg-gray-700 hover:bg-gray-600 ring-2 ring-yellow-500' : 'bg-gray-700 hover:bg-gray-600'
              }`}
            >
              {showColumnConfig ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              Columns
              {hiddenColumns.size > 0 && (
                <span className="absolute -top-2 -right-2 w-5 h-5 bg-yellow-500 text-gray-900 text-xs font-bold rounded-full flex items-center justify-center">
                  {hiddenColumns.size}
                </span>
              )}
            </button>

            {/* Export CSV */}
            <button
              onClick={exportToCSV}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg transition flex items-center gap-2 print:hidden"
            >
              <Download className="w-5 h-5" />
              CSV
            </button>

            {/* Feature 12a: Export JSON */}
            <button
              onClick={exportToJSON}
              title="Export filtered data as JSON"
              className="px-4 py-2 bg-purple-700 hover:bg-purple-800 rounded-lg transition flex items-center gap-2 print:hidden"
            >
              <FileJson className="w-5 h-5" />
              JSON
            </button>

            {/* Feature 12b: Export ADIF */}
            {logData && (
              <button
                onClick={exportToADIF}
                title="Export filtered QSOs as ADIF"
                className="px-4 py-2 bg-purple-800 hover:bg-purple-900 rounded-lg transition flex items-center gap-2 print:hidden"
              >
                <Radio className="w-5 h-5" />
                ADIF
              </button>
            )}

            {/* Feature 13: Export Obsidian */}
            {logData && (
              <button
                onClick={exportToObsidian}
                title="Export DXCC notes as Obsidian Markdown (ZIP)"
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 rounded-lg transition flex items-center gap-2 print:hidden"
              >
                <BookOpen className="w-5 h-5" />
                Obsidian
              </button>
            )}

            <button
              onClick={handlePrintReport}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 rounded-lg transition flex items-center gap-2"
            >
              <Printer className="w-5 h-5" />
              Print Report
            </button>

            </div>{/* end Row 2 */}
          </div>{/* end Controls */}

          {/* Feature 11: Column Configuration Panel */}
          {showColumnConfig && (
            <div className="bg-gray-800 border border-gray-600 rounded-lg p-4 mb-4 print:hidden">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-semibold text-gray-300">Column Visibility</span>
                <button
                  onClick={() => { setHiddenColumns(new Set()); localStorage.removeItem('dxcc-hidden-columns') }}
                  className="text-xs text-blue-400 hover:text-blue-300 transition"
                >
                  Show All
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="text-xs text-gray-500 w-full mb-1">Bands</span>
                {ALL_BAND_COLUMNS.map(band => (
                  <button
                    key={band}
                    onClick={() => toggleColumn(band)}
                    className={`px-3 py-1 rounded-full text-xs transition ${hiddenColumns.has(band) ? 'bg-gray-700 text-gray-500 line-through' : 'bg-blue-700 text-white'}`}
                  >
                    {band}
                  </button>
                ))}
                <span className="text-xs text-gray-500 w-full mt-2 mb-1">Confirmations</span>
                {ALL_CONFIRM_COLUMNS.map(col => (
                  <button
                    key={col}
                    onClick={() => toggleColumn(col)}
                    className={`px-3 py-1 rounded-full text-xs transition ${hiddenColumns.has(col) ? 'bg-gray-700 text-gray-500 line-through' : 'bg-green-700 text-white'}`}
                  >
                    {CONFIRM_LABELS[col]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Results Counter */}
          <div className="text-gray-400 text-sm mb-2 px-1 print:hidden">
            Showing {filteredData.length} {filterStatus === 'notworked' ? 'not worked' : filterStatus === 'allentities' ? `of ${stats.totalActive} active` : `of ${Object.keys(analyzedData).length} worked`} entities
          </div>

          {/* Table */}
          <div className="dxcc-table-wrapper bg-gray-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-900 sticky top-0">
                  <tr>
                    <th className="px-4 py-3 text-left sticky left-0 bg-gray-900 z-10 cursor-pointer select-none hover:bg-gray-800" onClick={() => handleSort('country')}>
                      Country {sortIndicator('country')}
                    </th>
                    <th className="px-4 py-3 text-left cursor-pointer select-none hover:bg-gray-800" onClick={() => handleSort('dxcc')}>
                      DXCC {sortIndicator('dxcc')}
                    </th>
                    <th className="px-3 py-3 text-left cursor-pointer select-none hover:bg-gray-800 whitespace-nowrap" onClick={() => handleSort('prefix')} title="Main Callsign Prefix">
                      Prefix {sortIndicator('prefix')}
                    </th>
                    <th className="px-3 py-3 text-center cursor-pointer select-none hover:bg-gray-800 whitespace-nowrap" onClick={() => handleSort('mostWantedRank')} title="Most Wanted Ranking (1=most wanted)">
                      MW Rank {sortIndicator('mostWantedRank')}
                    </th>
                    <th className="px-4 py-3 text-left cursor-pointer select-none hover:bg-gray-800" onClick={() => handleSort('cont')}>
                      Cont {sortIndicator('cont')}
                    </th>
                    <th className="px-4 py-3 text-center cursor-pointer select-none hover:bg-gray-800" onClick={() => handleSort('qsos')}>
                      QSOs {sortIndicator('qsos')}
                    </th>
                    {visibleBands.map(band => (
                      <th key={band} className={`px-2 py-3 text-center cursor-pointer select-none hover:bg-gray-800 whitespace-nowrap ${filterBand !== 'all' ? (band === filterBand ? 'bg-blue-900/40 border-x border-blue-500/50' : 'opacity-40') : ''}`} onClick={() => handleSort(band)}>
                        {band} {sortIndicator(band)}
                      </th>
                    ))}
                    {visibleConfirm.includes('lotw') && (
                      <th className="px-2 py-3 text-center cursor-pointer select-none hover:bg-gray-800 whitespace-nowrap" onClick={() => handleSort('lotw')} title="Logbook of the World">
                        LOTW {sortIndicator('lotw')}
                      </th>
                    )}
                    {visibleConfirm.includes('eqsl') && (
                      <th className="px-2 py-3 text-center cursor-pointer select-none hover:bg-gray-800 whitespace-nowrap" onClick={() => handleSort('eqsl')} title="eQSL.cc">
                        eQSL {sortIndicator('eqsl')}
                      </th>
                    )}
                    {visibleConfirm.includes('qrz') && (
                      <th className="px-2 py-3 text-center cursor-pointer select-none hover:bg-gray-800 whitespace-nowrap" onClick={() => handleSort('qrz')} title="QRZ.com">
                        QRZ {sortIndicator('qrz')}
                      </th>
                    )}
                    {visibleConfirm.includes('qsl') && (
                      <th className="px-2 py-3 text-center cursor-pointer select-none hover:bg-gray-800 whitespace-nowrap" onClick={() => handleSort('qsl')} title="Paper QSL card">
                        QSL {sortIndicator('qsl')}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {/* Show paginated data on screen, all data when printing */}
                  {paginatedData.map(([id, data]) => (
                    <tr key={id} className="border-t border-gray-700 hover:bg-gray-700 transition print:hidden">
                      <td className="px-4 py-3 sticky left-0 bg-gray-800 font-medium">
                        <span title={data.lastQso ? `Last QSO: ${formatQsoDate(data.lastQso)}${data.lastQsoBand ? ` on ${data.lastQsoBand}` : ''}${data.lastQsoCall ? ` (${data.lastQsoCall})` : ''}` : undefined}>
                          {data.country}
                        </span>
                        {data.deleted && <span className="ml-2 text-xs text-red-400 font-normal">(deleted)</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-400">
                        {(() => { const url = getWikipediaUrl(id); return url
                          ? <a href={url} target="_blank" rel="noopener noreferrer" title={`Wikipedia: ${data.country}`} className="hover:text-blue-400 transition cursor-pointer">{id} <span className="text-xs">&#x1F517;</span></a>
                          : id })()
                        }
                      </td>
                      <td className="px-3 py-3 text-gray-400 font-mono">{data.prefix || '-'}</td>
                      <td className="px-3 py-3 text-center text-gray-400">{data.mostWantedRank || '-'}</td>
                      <td className="px-4 py-3 text-gray-400">{data.cont}</td>
                      <td className="px-4 py-3 text-center">{getDisplayQsos(data)}</td>
                      {visibleBands.map(band => {
                        const status = getDisplayBandStatus(data, band)
                        const bandDate = data.bandLastQso?.[band]
                        const stale = status === 'W' && isOlderThan5Years(bandDate)
                        const tooltip = buildBandQsoTooltip(data.bandQsoList?.[band], stale, filterConfirmation)
                        return (
                          <td key={band} className={`px-2 py-3 text-center ${filterBand !== 'all' ? (band === filterBand ? 'bg-blue-900/30 border-x border-blue-500/50' : 'opacity-40') : ''}`}>
                            {status === 'C' && (
                              <span className="inline-block w-6 h-6 bg-green-600 rounded-full text-xs leading-6" title={tooltip}>C</span>
                            )}
                            {status === 'W' && (
                              <span className="inline-flex items-center justify-center gap-0.5 w-auto min-w-6 h-6 px-1 bg-yellow-600 rounded-full text-xs" title={tooltip}>
                                W{stale && <Clock size={10} className="shrink-0" />}
                              </span>
                            )}
                          </td>
                        )
                      })}
                      {visibleConfirm.includes('lotw') && <td className="px-2 py-3 text-center">{getDisplayConfirmation(data, 'lotw') && '✓'}</td>}
                      {visibleConfirm.includes('eqsl') && <td className="px-2 py-3 text-center">{getDisplayConfirmation(data, 'eqsl') && '✓'}</td>}
                      {visibleConfirm.includes('qrz')  && <td className="px-2 py-3 text-center">{getDisplayConfirmation(data, 'qrz') && '✓'}</td>}
                      {visibleConfirm.includes('qsl')  && <td className="px-2 py-3 text-center">{getDisplayConfirmation(data, 'qsl') && '✓'}</td>}
                    </tr>
                  ))}
                  {/* Print all data */}
                  {filteredData.map(([id, data]) => (
                    <tr key={`print-${id}`} className="border-t border-gray-700 print-show">
                      <td className="px-4 py-3 font-medium">
                        {data.country}
                        {data.deleted && <span className="ml-2 text-xs font-normal">(deleted)</span>}
                        {data.lastQso && <span className="last-qso-date ml-1 text-xs font-normal text-gray-500">({formatQsoDate(data.lastQso)})</span>}
                      </td>
                      <td className="px-4 py-3">{id}</td>
                      <td className="px-3 py-3">{data.prefix || '-'}</td>
                      <td className="px-3 py-3 text-center">{data.mostWantedRank || '-'}</td>
                      <td className="px-4 py-3">{data.cont}</td>
                      <td className="px-4 py-3 text-center">{getDisplayQsos(data)}</td>
                      {visibleBands.map(band => {
                        const status = getDisplayBandStatus(data, band)
                        return (
                          <td key={band} className="px-2 py-3 text-center">
                            {status === 'C' && (
                              <span className="inline-block w-6 h-6 bg-green-600 rounded-full text-xs leading-6">C</span>
                            )}
                            {status === 'W' && (
                              <span className="inline-block w-6 h-6 bg-yellow-600 rounded-full text-xs leading-6">W</span>
                            )}
                          </td>
                        )
                      })}
                      {visibleConfirm.includes('lotw') && <td className="px-2 py-3 text-center">{getDisplayConfirmation(data, 'lotw') && '✓'}</td>}
                      {visibleConfirm.includes('eqsl') && <td className="px-2 py-3 text-center">{getDisplayConfirmation(data, 'eqsl') && '✓'}</td>}
                      {visibleConfirm.includes('qrz')  && <td className="px-2 py-3 text-center">{getDisplayConfirmation(data, 'qrz') && '✓'}</td>}
                      {visibleConfirm.includes('qsl')  && <td className="px-2 py-3 text-center">{getDisplayConfirmation(data, 'qsl') && '✓'}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          <div className="flex justify-center items-center gap-4 mt-6 print:hidden">
            {!showAll && totalPages > 1 && (
              <>
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="px-4 py-2 bg-gray-700 rounded-lg disabled:opacity-50 hover:bg-gray-600 transition"
                >
                  Previous
                </button>
                <span className="px-4 py-2">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="px-4 py-2 bg-gray-700 rounded-lg disabled:opacity-50 hover:bg-gray-600 transition"
                >
                  Next
                </button>
              </>
            )}
            <div className="flex items-center gap-2">
              <span className="text-gray-400 text-sm">Show</span>
              <select
                value={itemsPerPage}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  setItemsPerPage(v)
                  try { localStorage.setItem('dxcc-items-per-page', v) } catch {}
                  setCurrentPage(1)
                }}
                className="px-3 py-2 bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer hover:bg-gray-600 transition text-sm"
              >
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={0}>All</option>
              </select>
              <span className="text-gray-400 text-sm">per page</span>
            </div>
          </div>

          {/* Reset */}
          <div className="text-center mt-6 print:hidden">
            <button
              onClick={() => { setLogData(null); setFileName('') }}
              className="text-gray-400 hover:text-white transition underline"
            >
              Upload Different File
            </button>
          </div>
        </>
      )}
    </div>
  )
}

export default DXCCAnalyzer
