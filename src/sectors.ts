import * as turf from '@turf/turf'
import type { Polygon } from 'geojson'
import { frame, type GeneratedPlot } from './geo'

/**
 * Sector planning (DHA / Bahria style): group residential plots into compact sectors and pick, near
 * each sector's centre, a mosque plot, a market (the rest of the mosque's block) and a park block.
 * Pure: returns the choice, masterplan.ts turns it into drafts.
 */
export interface SectorOpts { park: boolean; market: boolean; mosque: boolean }
export interface Sector { index: number; plots: GeneratedPlot[]; mosque?: GeneratedPlot; market: GeneratedPlot[]; park?: { geometry: Polygon; plots: GeneratedPlot[] } }

type P = [number, number]
const d2 = (a: P, b: P) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2
const mean = (ps: P[]): P => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length]

/** `blockOf` = a block key unique across the site (masterplan.ts numbers blocks per band, so it adds the band). */
export function planSectors(plots: GeneratedPlot[], count: number, opts: SectorOpts, blockOf: (p: GeneratedPlot) => string = (p) => p.block): Sector[] {
  if (!plots.length) return []
  const geo = plots.map((p) => turf.centroid(p.geometry).geometry.coordinates)
  const f = frame([geo.reduce((s, c) => s + c[0], 0) / geo.length, geo.reduce((s, c) => s + c[1], 0) / geo.length])
  const pts = geo.map((c) => f.toLocal(c) as P)
  // each sector needs a market/mosque block and a park block
  const k = Math.max(1, Math.min(Math.ceil(count), Math.floor(new Set(plots.map(blockOf)).size / 2)))

  // k-means, deterministic farthest-point seeding
  const m = mean(pts)
  const centres: P[] = [pts.reduce((a, p) => (d2(p, m) > d2(a, m) ? p : a))]
  while (centres.length < k) centres.push(pts.reduce((a, p) => (Math.min(...centres.map((c) => d2(p, c))) > Math.min(...centres.map((c) => d2(a, c))) ? p : a)))
  let of: number[] = []
  for (let it = 0; it < 20; it++) {
    const next = pts.map((p) => centres.reduce((bi, c, i) => (d2(p, c) < d2(p, centres[bi]) ? i : bi), 0))
    if (next.every((x, i) => x === of[i])) break
    of = next
    centres.forEach((_, i) => { const mine = pts.filter((_, j) => of[j] === i); if (mine.length) centres[i] = mean(mine) }) // empty → keep centre
  }

  return centres.map((_, i) => [...plots.keys()].filter((j) => of[j] === i)).filter((js) => js.length).map((js, n): Sector => {
    const c = mean(js.map((j) => pts[j]))
    const near = [...js].sort((a, b) => d2(pts[a], c) - d2(pts[b], c)) // nearest the sector centre first
    const mosque = opts.mosque ? plots[near[0]] : undefined
    const coreBlock = blockOf(plots[near[0]])
    // ponytail: the market is the core block, not chosen for the busiest street
    const market = opts.market ? near.map((j) => plots[j]).filter((p) => blockOf(p) === coreBlock && p !== mosque) : []
    // ponytail: the park is one whole block, not sized per resident (m² / person)
    const parkBlock = near.map((j) => blockOf(plots[j])).find((b) => b !== coreBlock)
    let park: Sector['park']
    if (opts.park && parkBlock) {
      const pp = js.map((j) => plots[j]).filter((p) => blockOf(p) === parkBlock)
      const u = pp.length === 1 ? pp[0].geometry : turf.union(turf.featureCollection(pp.map((p) => turf.feature(p.geometry))))!.geometry
      const geometry: Polygon = u.type === 'Polygon' ? u : { type: 'Polygon', coordinates: u.coordinates.reduce((a, r) => (turf.area(turf.polygon(r)) > turf.area(turf.polygon(a)) ? r : a)) }
      // a block split between sectors can union to separate pieces: only the plots in the kept piece become park
      park = { geometry, plots: u.type === 'Polygon' ? pp : pp.filter((p) => turf.booleanPointInPolygon(turf.centroid(p.geometry), geometry)) }
    }
    return { index: n + 1, plots: js.map((j) => plots[j]), mosque, market, park }
  })
}
