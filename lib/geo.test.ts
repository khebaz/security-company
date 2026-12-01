import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { checkFence, distanceMetres, fenceRadius, parseCoord, sanitizeSite, siteCoord } from './geo.ts'

describe('parseCoord', () => {
  it('parses plain decimals', () => {
    assert.equal(parseCoord('-24.600417'), -24.600417)
    assert.equal(parseCoord(' 24.730277 '), 24.730277)
  })

  it('handles unicode minus and surrounding whitespace', () => {
    assert.equal(parseCoord('\u221224.6'), -24.6)
    assert.equal(parseCoord('  -24.600417  '), -24.600417)
  })

  it('rejects pasted pairs, DMS and junk', () => {
    assert.equal(parseCoord('-24.6, 24.7'), null)
    assert.equal(parseCoord('24\u00b036\u2032'), null)
    assert.equal(parseCoord('-24,6004'), null)
    assert.equal(parseCoord('n/a'), null)
    assert.equal(parseCoord(''), null)
    assert.equal(parseCoord('   '), null)
    assert.equal(parseCoord(undefined), null)
    assert.equal(parseCoord(null), null)
  })
})

describe('sanitizeSite', () => {
  it('flips a positive southern latitude', () => {
    const out = sanitizeSite({ lat: '24.600417', lng: '24.730277' })
    assert.equal(out.lat, -24.600417)
    assert.equal(out.lng, 24.730277)
  })

  it('drops impossible coordinates', () => {
    const out = sanitizeSite({ lat: '999', lng: '999' })
    assert.equal('lat' in out, false)
    assert.equal('lng' in out, false)
  })

  it('leaves rows without coordinates untouched', () => {
    const out = sanitizeSite({ name: 'Jwaneng TX', status: 'Covered' })
    assert.deepEqual(out, { name: 'Jwaneng TX', status: 'Covered' })
  })
})

describe('distanceMetres', () => {
  it('is zero for the same point', () => {
    assert.equal(distanceMetres({ lat: -24.6, lng: 24.7 }, { lat: -24.6, lng: 24.7 }), 0)
  })

  it('measures roughly one degree of latitude', () => {
    const d = distanceMetres({ lat: -24, lng: 24 }, { lat: -25, lng: 24 })
    assert.ok(Math.abs(d - 111_195) < 500, `expected ~111km, got ${d}`)
  })
})

describe('checkFence', () => {
  const site = { lat: -24.600417, lng: 24.730277, geofenceRadius: 500 }

  it('accepts a fix inside the radius', () => {
    const v = checkFence({ lat: -24.6005, lng: 24.7304 }, site)
    assert.equal(v.status, 'inside')
  })

  it('rejects a fix outside the radius', () => {
    const v = checkFence({ lat: -24.62, lng: 24.75 }, site)
    assert.equal(v.status, 'outside')
  })

  it('returns unknown when the site or fix is missing', () => {
    assert.equal(checkFence(null, site).status, 'unknown')
    assert.equal(checkFence({ lat: -24.6, lng: 24.7 }, { name: 'No GPS' }).status, 'unknown')
  })

  it('falls back to a sane radius', () => {
    assert.equal(fenceRadius({ geofenceRadius: 0 }), 500)
    assert.equal(fenceRadius({ geofenceRadius: '250' }), 250)
    assert.equal(fenceRadius({ geofenceRadius: 'wide' }), 500)
  })
})

describe('siteCoord', () => {
  it('returns numbers only when both values are valid', () => {
    assert.deepEqual(siteCoord({ lat: '-24.6', lng: '24.7' }), { lat: -24.6, lng: 24.7 })
    assert.equal(siteCoord({ lat: '-24.6' }), null)
    assert.equal(siteCoord({ lat: 'x', lng: '24.7' }), null)
  })
})
