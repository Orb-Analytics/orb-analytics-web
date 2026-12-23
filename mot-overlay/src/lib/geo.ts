export type LngLat = [number, number]
export type XY = [number, number]

export const FT_PER_M = 1 / 0.3048
const RAD = Math.PI / 180
const WGS84_A = 6378137
const WGS84_E2 = 0.00669437999014

/**
 * Local tangent-plane frame in feet built from the WGS84 ellipsoid radii at the origin.
 * Spherical (haversine) distances run up to ~0.35% off at Florida latitudes, about 2 ft on a
 * 540 ft taper, so stationing uses this frame instead.
 */
export class LocalFrame {
  readonly lon0: number
  readonly lat0: number
  private readonly kx: number
  private readonly ky: number

  constructor(origin: LngLat) {
    this.lon0 = origin[0]
    this.lat0 = origin[1]
    const sin = Math.sin(this.lat0 * RAD)
    const w = Math.sqrt(1 - WGS84_E2 * sin * sin)
    const primeVertical = WGS84_A / w
    const meridional = (WGS84_A * (1 - WGS84_E2)) / (w * w * w)
    this.kx = primeVertical * Math.cos(this.lat0 * RAD) * RAD * FT_PER_M
    this.ky = meridional * RAD * FT_PER_M
  }

  toXY([lon, lat]: LngLat): XY {
    return [(lon - this.lon0) * this.kx, (lat - this.lat0) * this.ky]
  }

  toLngLat([x, y]: XY): LngLat {
    return [this.lon0 + x / this.kx, this.lat0 + y / this.ky]
  }
}

export const dist = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1])

function resample(pts: XY[], step: number): XY[] {
  const cum = cumulative(pts)
  const total = cum[cum.length - 1]
  const n = Math.max(1, Math.round(total / step))
  const out: XY[] = []
  let seg = 0
  for (let i = 0; i <= n; i++) {
    const t = (total * i) / n
    while (seg < pts.length - 2 && cum[seg + 1] < t) seg++
    const len = cum[seg + 1] - cum[seg]
    const f = len > 0 ? (t - cum[seg]) / len : 0
    out.push([
      pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * f,
      pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * f,
    ])
  }
  return out
}

function cumulative(pts: XY[]): number[] {
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]))
  return cum
}

/** Moving average that shrinks its window near the ends so the end points stay fixed. */
function smooth(pts: XY[], half: number): XY[] {
  return pts.map((_, i) => {
    const h = Math.min(half, i, pts.length - 1 - i)
    let x = 0
    let y = 0
    for (let j = i - h; j <= i + h; j++) {
      x += pts[j][0]
      y += pts[j][1]
    }
    return [x / (2 * h + 1), y / (2 * h + 1)]
  })
}

export interface Pose {
  p: XY
  /** Unit heading in the direction of travel. */
  h: XY
}

const STEP_FT = 10
const SMOOTH_HALF_WINDOW = 4

/**
 * Road alignment in the direction of travel. `ch` is chainage in feet along the line;
 * lateral offsets are in feet, positive to the driver's right.
 */
export class Alignment {
  readonly frame: LocalFrame
  readonly pts: XY[]
  readonly cum: number[]
  readonly length: number

  constructor(coords: LngLat[], frame = new LocalFrame(coords[Math.floor(coords.length / 2)])) {
    this.frame = frame
    const raw = coords.map((c) => frame.toXY(c)).filter((p, i, a) => i === 0 || dist(p, a[i - 1]) > 0.05)
    if (raw.length < 2) throw new Error('Road alignment needs at least two distinct points')
    this.pts = smooth(resample(raw, STEP_FT), SMOOTH_HALF_WINDOW)
    this.cum = cumulative(this.pts)
    this.length = this.cum[this.cum.length - 1]
  }

  at(ch: number): Pose {
    const { pts, cum } = this
    const last = pts.length - 1
    if (ch <= 0) return this.extend(0, ch, this.tangent(0))
    if (ch >= this.length) return this.extend(last, ch - this.length, this.tangent(last))
    let lo = 0
    let hi = last
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (cum[mid] <= ch) lo = mid
      else hi = mid
    }
    const f = (ch - cum[lo]) / (cum[hi] - cum[lo])
    const a = this.tangent(lo)
    const b = this.tangent(hi)
    const hx = a[0] + (b[0] - a[0]) * f
    const hy = a[1] + (b[1] - a[1]) * f
    const n = Math.hypot(hx, hy) || 1
    return {
      p: [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * f, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f],
      h: [hx / n, hy / n],
    }
  }

  private extend(i: number, by: number, h: XY): Pose {
    return { p: [this.pts[i][0] + h[0] * by, this.pts[i][1] + h[1] * by], h }
  }

  private tangent(i: number): XY {
    const a = this.pts[Math.max(0, i - 1)]
    const b = this.pts[Math.min(this.pts.length - 1, i + 1)]
    const n = dist(a, b) || 1
    return [(b[0] - a[0]) / n, (b[1] - a[1]) / n]
  }

  offsetXY(ch: number, d: number): XY {
    const { p, h } = this.at(ch)
    return [p[0] + h[1] * d, p[1] - h[0] * d]
  }

  offset(ch: number, d: number): LngLat {
    return this.frame.toLngLat(this.offsetXY(ch, d))
  }

  /** Compass bearing of travel in degrees. */
  bearing(ch: number): number {
    const { h } = this.at(ch)
    return (Math.atan2(h[0], h[1]) / RAD + 360) % 360
  }

  project(ll: LngLat): { ch: number; d: number } {
    const q = this.frame.toXY(ll)
    let best = { d2: Infinity, ch: 0, d: 0 }
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i]
      const b = this.pts[i + 1]
      const vx = b[0] - a[0]
      const vy = b[1] - a[1]
      const len2 = vx * vx + vy * vy
      const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vy) / len2))
      const dx = q[0] - (a[0] + vx * t)
      const dy = q[1] - (a[1] + vy * t)
      const d2 = dx * dx + dy * dy
      if (d2 < best.d2) {
        const right = (dx * vy - dy * vx) / Math.sqrt(len2)
        best = { d2, ch: this.cum[i] + t * (this.cum[i + 1] - this.cum[i]), d: Math.sign(right) * Math.sqrt(d2) }
      }
    }
    return { ch: best.ch, d: best.d }
  }

  /** Absolute heading change in degrees between two chainages, for curve warnings. */
  turnBetween(a: number, b: number): number {
    const p = this.at(a).h
    const q = this.at(b).h
    return Math.abs(Math.atan2(p[0] * q[1] - p[1] * q[0], p[0] * q[0] + p[1] * q[1])) / RAD
  }
}

export function compass(bearing: number): 'NB' | 'EB' | 'SB' | 'WB' {
  return (['NB', 'EB', 'SB', 'WB'] as const)[Math.round((((bearing % 360) + 360) % 360) / 90) % 4]
}

export const angleDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)
