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
