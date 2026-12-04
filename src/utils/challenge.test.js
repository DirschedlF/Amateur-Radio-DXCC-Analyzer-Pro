import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CHALLENGE_BANDS,
  getConfirmFlags,
  matchesPlatform,
  computeChallengeStats,
  buildCumulativeSeries,
  computeChallengeTimeline,
  computeDxccTimeline,
} from './challenge.js'

const ALL_BANDS = ['160m', '80m', '60m', '40m', '30m', '20m', '17m', '15m', '12m', '10m', '6m']
const NO_CONF = { lotw: false, eqsl: false, qsl: false, qrz: false }

// Build an analyzedData-like entity: band statuses + per-band confirmation flags
const entity = (bands = {}, confs = {}) => {
  const e = { bands: {}, bandConfirmations: {} }
  ALL_BANDS.forEach(b => {
    e.bands[b] = bands[b] ?? null
    e.bandConfirmations[b] = { ...NO_CONF, ...(confs[b] || {}) }
  })
  return e
}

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
    ['0', entity({ '20m': 'W' })],                                // /MM — not an entity
    ['999', entity({ '20m': 'C' }, { '20m': { lotw: true } })],   // deleted
  ]
  const isActive = id => id === '291'
  const s = computeChallengeStats(entries, { band: 'all', platform: 'all', isActive, activeCount: 340 })
  assert.equal(s.worked, 2)
  assert.equal(s.confirmed, 1)
  assert.equal(s.max, 3400)
  assert.deepEqual(s.perBand['20m'], { worked: 1, confirmed: 1 })
  assert.equal(s.perBand['60m'], undefined)
})

test('computeChallengeStats: platform decides confirmed', () => {
  const entries = [['291', entity({ '20m': 'C' }, { '20m': { eqsl: true } })]]
  const s = computeChallengeStats(entries, { band: 'all', platform: 'lotw', isActive: () => true, activeCount: 340 })
  assert.equal(s.worked, 1)
  assert.equal(s.confirmed, 0)
})

test('computeChallengeStats: band filter and 60m', () => {
  const entries = [['291', entity({ '20m': 'C', '40m': 'W' }, { '20m': { lotw: true } })]]
  const opts = { platform: 'all', isActive: () => true, activeCount: 340 }
  const b20 = computeChallengeStats(entries, { ...opts, band: '20m' })
  assert.deepEqual([b20.worked, b20.confirmed, b20.max, b20.relevant], [1, 1, 340, true])
  const b60 = computeChallengeStats(entries, { ...opts, band: '60m' })
  assert.deepEqual([b60.worked, b60.max, b60.relevant], [0, 0, false])
})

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

const tlOpts = { band: 'all', platform: 'all', continent: 'all', isActive: id => id !== '0', getCont: () => 'EU' }

test('timeline: one worked point per entity-band at earliest date, confirmed at earliest confirmed QSO', () => {
  const qsos = [
    { DXCC: '230', BAND: '20m', QSO_DATE: '20200101' },
    { DXCC: '230', BAND: '20M', QSO_DATE: '20210505', LOTW_QSL_RCVD: 'Y' },
    { DXCC: '230', BAND: '20m', QSO_DATE: '20220101', LOTW_QSL_RCVD: 'Y' },
    { DXCC: '230', BAND: '60m', QSO_DATE: '20200101', LOTW_QSL_RCVD: 'Y' },
    { DXCC: '0', BAND: '20m', QSO_DATE: '20200101' },
    { DXCC: '230', BAND: '40m' },                       // no date
  ]
  assert.deepEqual(computeChallengeTimeline(qsos, tlOpts), { worked: ['20200101'], confirmed: ['20210505'] })
})

test('timeline: platform, band and continent filters', () => {
  const qsos = [
    { DXCC: '230', BAND: '20m', QSO_DATE: '20200101', EQSL_QSL_RCVD: 'Y' },
    { DXCC: '291', BAND: '40m', QSO_DATE: '20200202', LOTW_QSL_RCVD: 'Y' },
  ]
  const getCont = id => (id === '291' ? 'NA' : 'EU')
  assert.deepEqual(computeChallengeTimeline(qsos, { ...tlOpts, platform: 'lotw' }).confirmed, ['20200202'])
  assert.deepEqual(computeChallengeTimeline(qsos, { ...tlOpts, band: '20m' }).worked, ['20200101'])
  assert.deepEqual(computeChallengeTimeline(qsos, { ...tlOpts, band: '60m' }), { worked: [], confirmed: [] })
  assert.deepEqual(computeChallengeTimeline(qsos, { ...tlOpts, continent: 'NA', getCont }).worked, ['20200202'])
})

const dxOpts = { band: 'all', platform: 'all', continent: 'all', getCont: () => 'EU' }

test('dxcc timeline: one worked date per entity (any band), confirmed at earliest confirmed QSO', () => {
  const qsos = [
    { DXCC: '230', BAND: '2m', QSO_DATE: '20190101' },                         // any band counts for worked
    { DXCC: '230', BAND: '20m', QSO_DATE: '20200101', LOTW_QSL_RCVD: 'Y' },
    { DXCC: '230', BAND: '60m', QSO_DATE: '20180505', EQSL_QSL_RCVD: 'Y' },
    { DXCC: '291', BAND: '40m', QSO_DATE: '20210101' },                        // never confirmed
    { DXCC: '291', BAND: '40m' },                                              // no date
  ]
  const r = computeDxccTimeline(qsos, dxOpts)
  assert.deepEqual(r.worked.sort(), ['20180505', '20210101'])
  assert.deepEqual(r.confirmed, ['20180505'])
  assert.deepEqual(computeDxccTimeline(qsos, { ...dxOpts, platform: 'lotw' }).confirmed, ['20200101'])
})

test('dxcc timeline: band and continent filters (60m allowed for DXCC)', () => {
  const qsos = [
    { DXCC: '230', BAND: '20M', QSO_DATE: '20200101', LOTW_QSL_RCVD: 'Y' },
    { DXCC: '230', BAND: '60m', QSO_DATE: '20190101' },
    { DXCC: '291', BAND: '20m', QSO_DATE: '20210101' },
  ]
  const getCont = id => (id === '291' ? 'NA' : 'EU')
  assert.deepEqual(computeDxccTimeline(qsos, { ...dxOpts, band: '60m' }), { worked: ['20190101'], confirmed: [] })
  assert.deepEqual(computeDxccTimeline(qsos, { ...dxOpts, band: '20m' }).worked.sort(), ['20200101', '20210101'])
  assert.deepEqual(computeDxccTimeline(qsos, { ...dxOpts, continent: 'NA', getCont }), { worked: ['20210101'], confirmed: [] })
})
