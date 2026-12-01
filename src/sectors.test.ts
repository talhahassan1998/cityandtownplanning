import { describe, expect, it } from 'vitest'
import * as turf from '@turf/turf'
import { footprint, frame, type GeneratedPlot } from './geo'
import { planSectors, type SectorOpts } from './sectors'

const O = [73.05, 33.7]
const ALL: SectorOpts = { park: true, market: true, mosque: true }

/** blocksX × blocksY blocks of 2 rows × perBlock/2 plots (20 × 30 m), 12 m streets between blocks. */
function grid(blocksX: number, blocksY: number, perBlock = 8): GeneratedPlot[] {
  const f = frame(O), out: GeneratedPlot[] = []
  let b = 0
  for (let by = 0; by < blocksY; by++)
    for (let bx = 0; bx < blocksX; bx++) {
      b++
      for (let i = 0; i < perBlock; i++) {
        const x = bx * (20 * perBlock / 2 + 12) + (i % (perBlock / 2)) * 20 + 10, y = by * 72 + Math.floor(i / (perBlock / 2)) * 30 + 15
        out.push({ geometry: footprint(f.toGeo([x, y]), 20, 30), block: `B${b}`, number: `B${b}-${i + 1}`, area: 600, frontage: 20, depth: 30, angle: 0, face: 'min' })
      }
    }
  return out
}

describe('planSectors', () => {
  it('splits into the requested number of sectors', () => {
    const plots = grid(4, 4)
    const s = planSectors(plots, 4, ALL)
    expect(s).toHaveLength(4)
    const seen = s.flatMap((x) => x.plots)
    expect(seen).toHaveLength(plots.length)
    expect(new Set(seen).size).toBe(plots.length)
  })

  it('gives every sector one mosque, a market and a park', () => {
    for (const s of planSectors(grid(4, 4), 4, ALL)) {
      expect(s.mosque).toBeDefined()
      expect(s.market.length).toBeGreaterThan(0)
      expect(s.park?.plots.length).toBeGreaterThan(0)
      const parkSet = new Set(s.park!.plots)
      expect(s.market.every((p) => p !== s.mosque && !parkSet.has(p) && p.block === s.mosque!.block)).toBe(true)
      expect(parkSet.has(s.mosque!)).toBe(false)
      expect(new Set(s.park!.plots.map((p) => p.block)).size).toBe(1)
      expect(s.park!.plots[0].block).not.toBe(s.mosque!.block)
      expect(s.park!.geometry.type).toBe('Polygon')
      expect(s.plots.includes(s.mosque!)).toBe(true)
    }
  })

  it('skips switched-off amenities (market without mosque)', () => {
    for (const s of planSectors(grid(4, 4), 4, { park: false, market: true, mosque: false })) {
      expect(s.mosque).toBeUndefined()
      expect(s.park).toBeUndefined()
      expect(s.market.length).toBeGreaterThan(0)
    }
  })

  it('is deterministic', () => {
    const plots = grid(5, 3)
    expect(JSON.stringify(planSectors(plots, 3, ALL))).toBe(JSON.stringify(planSectors(plots, 3, ALL)))
  })

  it('clamps on few blocks', () => {
    const s = planSectors(grid(1, 1), 5, ALL)
    expect(s).toHaveLength(1)
    expect(s[0].mosque).toBeDefined()
    expect(s[0].park).toBeUndefined()
  })

  it('returns nothing for no plots', () => {
    expect(planSectors([], 3, ALL)).toEqual([])
  })

  it('keeps a sector park to plots inside its park shape', () => {
    // block B9 split in two far-apart halves: the park must not swallow the half it can't reach
    const plots = grid(1, 1) // B1 = market core, so B9 must be the park
    const far = grid(1, 1).map((p) => ({ ...p, block: 'B9', geometry: { ...p.geometry, coordinates: [p.geometry.coordinates[0].map(([x, y]) => [x + 0.003, y])] } }))
    const near = grid(1, 1).map((p) => ({ ...p, block: 'B9', number: `n${p.number}`, geometry: { ...p.geometry, coordinates: [p.geometry.coordinates[0].map(([x, y]) => [x, y + 0.002])] } }))
    for (const s of planSectors([...plots, ...far.slice(0, 4), ...near.slice(0, 4)], 1, ALL))
      if (s.park) for (const p of s.park.plots) expect(turf.booleanPointInPolygon(turf.centroid(p.geometry), s.park.geometry)).toBe(true)
  })

  it('groups blocks by the key it is given (block ids repeat across bands)', () => {
    const a = grid(2, 1), b = grid(2, 1).map((p) => ({ ...p, band: 2, geometry: { ...p.geometry, coordinates: [p.geometry.coordinates[0].map(([x, y]) => [x, y + 0.004])] } }))
    const band = (p: GeneratedPlot) => (p as GeneratedPlot & { band?: number }).band ?? 1
    for (const s of planSectors([...a, ...b], 1, ALL, (p) => `${band(p)}:${p.block}`)) {
      expect(new Set([s.mosque!, ...s.market].map(band)).size).toBe(1)
      expect(new Set(s.park!.plots.map(band)).size).toBe(1)
    }
  })
})
