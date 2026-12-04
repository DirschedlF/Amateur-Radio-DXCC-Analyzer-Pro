/**
 * DXCC Challenge (band points) — pure helpers, no imports.
 *
 * LoTW / ARRL DXCC Challenge rules:
 *   - one point per unique (current DXCC entity, band) combination
 *   - 10 bands 160m–6m, 60m is NOT part of the Challenge
 *   - deleted entities (and unknown IDs like 0 = maritime mobile) don't count
 */

export const CHALLENGE_BANDS = ['160m', '80m', '40m', '30m', '20m', '17m', '15m', '12m', '10m', '6m']

const isYes = (v) => {
  const u = typeof v === 'string' ? v.toUpperCase() : ''
  return u === 'Y' || u === 'V'
}

/**
 * Per-platform confirmation flags of a single QSO.
 * ADIF: Y = Yes, V = Verified — both confirmed. QRZCOM_QSO_UPLOAD_STATUS is intentionally
 * excluded: it only means "uploaded to QRZ", not "confirmed by QRZ".
 */
export function getConfirmFlags(qso) {
  return {
    lotw: isYes(qso.LOTW_QSL_RCVD),
    eqsl: isYes(qso.EQSL_QSL_RCVD),
    qsl: isYes(qso.QSL_RCVD),
    qrz: isYes(qso.QRZCOM_QSL_RCVD) || isYes(qso.QRZ_QSL_RCVD) || isYes(qso.QRZCOM_QSO_DOWNLOAD_STATUS),
  }
}

/**
 * Does a confirmation record ({lotw, eqsl, qsl, qrz} booleans) satisfy the platform filter?
 * 'all' = any platform, 'lotwqsl' = LoTW or paper QSL (ARRL DXCC), otherwise that platform.
 */
export function matchesPlatform(rec, platform) {
  if (!rec) return false
  if (platform === 'all') return !!(rec.lotw || rec.eqsl || rec.qsl || rec.qrz)
  if (platform === 'lotwqsl') return !!(rec.lotw || rec.qsl)
  return !!rec[platform]
}

/**
 * Challenge points from analyzedData entries.
 * @param entries  Array<[id, data]> — data has bands[b] ('C'|'W'|null) and bandConfirmations[b]
 * @param opts     { band: 'all'|band, platform, isActive: id => boolean, activeCount: number }
 */
export function computeChallengeStats(entries, { band, platform, isActive, activeCount }) {
  const bands = band === 'all' ? CHALLENGE_BANDS : CHALLENGE_BANDS.filter(b => b === band)
  if (!bands.length) return { worked: 0, confirmed: 0, max: 0, relevant: false, perBand: {} }

  const perBand = {}
  bands.forEach(b => { perBand[b] = { worked: 0, confirmed: 0 } })

  entries.forEach(([id, data]) => {
    if (!isActive(id)) return
    bands.forEach(b => {
      if (!data.bands?.[b]) return
      perBand[b].worked++
      if (matchesPlatform(data.bandConfirmations?.[b], platform)) perBand[b].confirmed++
    })
  })

  let worked = 0
  let confirmed = 0
  bands.forEach(b => { worked += perBand[b].worked; confirmed += perBand[b].confirmed })
  return { worked, confirmed, max: activeCount * bands.length, relevant: true, perBand }
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * Cumulative time series for progress charts.
 * @param seriesDates  { [key]: string[] } — YYYYMMDD dates, one per counted event
 * @returns Array<{ period, label, [key]: cumulative count }> or null when all series are empty.
 * Granularity: yearly when the span covers more than 3 calendar years, else monthly.
 * Gaps are filled and a zero-point is prepended one period before the first event.
 */
export function buildCumulativeSeries(seriesDates) {
  const keys = Object.keys(seriesDates)
  const byMonth = {}            // key -> { YYYYMM: count }
  const months = new Set()
  keys.forEach(k => {
    byMonth[k] = {}
    ;(seriesDates[k] || []).forEach(d => {
      const m = d.slice(0, 6)
      byMonth[k][m] = (byMonth[k][m] || 0) + 1
      months.add(m)
    })
  })
  if (!months.size) return null

  const sorted = [...months].sort()
  const firstYear = parseInt(sorted[0].slice(0, 4), 10)
  const firstMo = parseInt(sorted[0].slice(4, 6), 10)
  const lastYear = parseInt(sorted[sorted.length - 1].slice(0, 4), 10)
  const lastMo = parseInt(sorted[sorted.length - 1].slice(4, 6), 10)

  const zeroRow = (period, label) => {
    const row = { period, label }
    keys.forEach(k => { row[k] = 0 })
    return row
  }
  const cum = {}
  keys.forEach(k => { cum[k] = 0 })

  if (lastYear - firstYear + 1 > 3) {
    const byYear = {}
    keys.forEach(k => {
      byYear[k] = {}
      Object.entries(byMonth[k]).forEach(([m, n]) => {
        const y = m.slice(0, 4)
        byYear[k][y] = (byYear[k][y] || 0) + n
      })
    })
    const result = [zeroRow(String(firstYear - 1), String(firstYear - 1))]
    for (let y = firstYear; y <= lastYear; y++) {
      const row = { period: String(y), label: String(y) }
      keys.forEach(k => { cum[k] += byYear[k][String(y)] || 0; row[k] = cum[k] })
      result.push(row)
    }
    return result
  }

  const moLabel = (yr, mo) => `${MONTHS_SHORT[mo - 1]} '${String(yr).slice(2)}`
  const prevMo = firstMo === 1 ? 12 : firstMo - 1
  const prevYear = firstMo === 1 ? firstYear - 1 : firstYear
  const result = [zeroRow(`${prevYear}-${String(prevMo).padStart(2, '0')}`, moLabel(prevYear, prevMo))]
  let y = firstYear
  let m = firstMo
  while (y < lastYear || (y === lastYear && m <= lastMo)) {
    const mm = String(m).padStart(2, '0')
    const row = { period: `${y}-${mm}`, label: moLabel(y, m) }
    keys.forEach(k => { cum[k] += byMonth[k][`${y}${mm}`] || 0; row[k] = cum[k] })
    result.push(row)
    if (++m > 12) { m = 1; y++ }
  }
  return result
}

/**
 * Challenge timeline events from raw QSOs (caller applies mode/operator filters).
 * One worked date (earliest QSO) and one confirmed date (earliest QSO confirmed on `platform`)
 * per (active entity, Challenge band). Output feeds buildCumulativeSeries() directly.
 * @param opts { band: 'all'|band, platform, continent: 'all'|code,
 *               isActive: id => boolean, getCont: (id, qso) => string }
 */
export function computeChallengeTimeline(qsos, { band, platform, continent, isActive, getCont }) {
  const first = new Map()   // `${id}|${band}` -> { w, c }
  qsos.forEach(q => {
    const id = q.DXCC
    const date = q.QSO_DATE
    if (!id || !date) return
    const b = typeof q.BAND === 'string' ? q.BAND.toLowerCase() : ''
    if (!CHALLENGE_BANDS.includes(b)) return
    if (band !== 'all' && b !== band) return
    if (!isActive(id)) return
    if (continent !== 'all' && getCont(id, q) !== continent) return

    const key = `${id}|${b}`
    let rec = first.get(key)
    if (!rec) { rec = { w: null, c: null }; first.set(key, rec) }
    if (!rec.w || date < rec.w) rec.w = date
    if (matchesPlatform(getConfirmFlags(q), platform) && (!rec.c || date < rec.c)) rec.c = date
  })

  const worked = []
  const confirmed = []
  first.forEach(({ w, c }) => {
    worked.push(w)
    if (c) confirmed.push(c)
  })
  return { worked, confirmed }
}

/**
 * DXCC progress timeline events from raw QSOs (caller applies mode/operator filters).
 * Per entity: earliest QSO date → worked; earliest QSO confirmed on `platform` → confirmed.
 * Unlike the Challenge, every band counts (incl. 60m and VHF) and deleted entities are kept,
 * matching the DXCC Worked/Confirmed cards. `band !== 'all'` restricts to that band.
 * Continent is resolved once per entity from its first QSO seen.
 * @param opts { band: 'all'|band, platform, continent: 'all'|code, getCont: (id, qso) => string }
 */
export function computeDxccTimeline(qsos, { band, platform, continent, getCont }) {
  const first = new Map()   // id -> { w, c, cont }
  qsos.forEach(q => {
    const id = q.DXCC
    const date = q.QSO_DATE
    if (!id || !date) return
    if (band !== 'all') {
      const b = typeof q.BAND === 'string' ? q.BAND.toLowerCase() : ''
      if (b !== band) return
    }
    let rec = first.get(id)
    if (!rec) { rec = { w: null, c: null, cont: getCont(id, q) }; first.set(id, rec) }
    if (!rec.w || date < rec.w) rec.w = date
    if (matchesPlatform(getConfirmFlags(q), platform) && (!rec.c || date < rec.c)) rec.c = date
  })

  const worked = []
  const confirmed = []
  first.forEach(({ w, c, cont }) => {
    if (continent !== 'all' && cont !== continent) return
    worked.push(w)
    if (c) confirmed.push(c)
  })
  return { worked, confirmed }
}
