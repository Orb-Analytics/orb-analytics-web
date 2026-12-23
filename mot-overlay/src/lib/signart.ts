import { SIGNS, type SignSymbol } from './fdot/signs'
import { SIGN_ORANGE } from './palette'

type Ctx = CanvasRenderingContext2D
const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif'

const arrow = (g: Ctx, x: number, y: number, dx: number, dy: number, size: number) => {
  const n = Math.hypot(dx, dy)
  const [ux, uy] = [dx / n, dy / n]
  g.beginPath()
  g.moveTo(x + ux * size, y + uy * size)
  g.lineTo(x - uy * size * 0.8, y + ux * size * 0.8)
  g.lineTo(x + uy * size * 0.8, y - ux * size * 0.8)
  g.fill()
}

/** Symbols are drawn in a -1..1 box, y up the road being negative. */
function symbol(g: Ctx, kind: SignSymbol) {
  const mirror = kind.endsWith('Left') && !kind.startsWith('arrow')
  g.save()
  if (mirror) g.scale(-1, 1)
  g.lineCap = 'butt'
  g.lineJoin = 'round'
  if (kind.startsWith('laneEnds')) {
    g.lineWidth = 0.13
    g.beginPath()
    g.moveTo(-0.42, 0.68)
    g.lineTo(-0.42, -0.68)
    g.moveTo(0.5, 0.68)
    g.lineTo(0.5, 0.22)
    g.bezierCurveTo(0.5, -0.1, 0.12, -0.05, 0.12, -0.35)
    g.lineTo(0.12, -0.68)
    g.stroke()
    g.setLineDash([0.2, 0.15])
    g.beginPath()
    g.moveTo(0.04, 0.68)
    g.lineTo(0.04, 0.1)
    g.stroke()
    g.setLineDash([])
  } else if (kind.startsWith('reverse') || kind.startsWith('double')) {
    g.lineWidth = 0.14
    for (const x of [-0.42, 0.12]) {
      g.beginPath()
      g.moveTo(x, 0.62)
      if (kind.startsWith('reverse')) {
        g.bezierCurveTo(x, 0.1, x + 0.3, 0.2, x + 0.3, -0.36)
        g.stroke()
        arrow(g, x + 0.3, -0.36, 0, -1, 0.26)
      } else {
        g.bezierCurveTo(x, 0.3, x + 0.3, 0.42, x + 0.3, 0.12)
        g.bezierCurveTo(x + 0.3, -0.2, x, -0.05, x, -0.38)
        g.stroke()
        arrow(g, x, -0.38, 0, -1, 0.26)
      }
    }
  } else {
    const dir = kind === 'arrowRight' ? 1 : -1
    g.lineWidth = 0.2
    g.beginPath()
    g.moveTo(-0.6 * dir, 0)
    g.lineTo(0.3 * dir, 0)
    g.stroke()
    arrow(g, 0.3 * dir, 0, dir, 0, 0.36)
  }
  g.restore()
}

function legend(g: Ctx, lines: string[], maxW: (row: number) => number, height: number) {
  const rowH = height / lines.length
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  lines.forEach((text, i) => {
    const y = (i - (lines.length - 1) / 2) * rowH
    let size = rowH * 1.02
    g.font = `600 ${size}px ${FONT}`
    const w = g.measureText(text).width
    if (w > maxW(y)) size *= maxW(y) / w
    g.font = `600 ${size}px ${FONT}`
    g.fillText(text, 0, y + size * 0.05)
  })
}

/** Aspect of the drawn face: diamonds are square, panels keep their real proportions. */
export function signAspect(code: string): number {
  const s = SIGNS[code]
  return s.shape === 'diamond' ? 1 : s.size[0] / s.size[1]
}

/** Draws a sign face `h` pixels tall centred on x, y. */
export function drawSign(g: Ctx, code: string, x: number, y: number, h: number) {
  const s = SIGNS[code]
  const w = h * signAspect(code)
  g.save()
  g.translate(x, y)
  const panel = (inset: number) => {
    g.beginPath()
    if (s.shape === 'diamond') {
      const r = h / 2 - inset * 1.414
      g.moveTo(0, -r)
      g.lineTo(r, 0)
      g.lineTo(0, r)
      g.lineTo(-r, 0)
      g.closePath()
    } else g.roundRect(-w / 2 + inset, -h / 2 + inset, w - 2 * inset, h - 2 * inset, h * 0.05)
  }
  panel(0)
  g.fillStyle = '#fff'
  g.fill()
  panel(h * 0.02)
  g.fillStyle = s.color === 'orange' ? SIGN_ORANGE : '#fff'
  g.fill()
  panel(h * 0.05)
  g.strokeStyle = '#111'
  g.lineWidth = h * 0.022
  g.stroke()
  g.fillStyle = '#111'
  if (s.shape === 'diamond') {
    if (s.symbol) {
      g.save()
      g.scale(h * 0.36, h * 0.36)
      g.strokeStyle = '#111'
      symbol(g, s.symbol)
      g.restore()
    } else if (s.lines) {
      const n = s.lines.length
      const height = h * (n > 3 ? 0.62 : n > 2 ? 0.56 : 0.44)
      legend(g, s.lines, (row) => 2 * (h * 0.44 - Math.abs(row) - height / n / 2.6), height)
    }
  } else if (s.symbol && s.lines) {
    g.save()
    g.translate(0, -h * 0.2)
    legend(g, s.lines, () => w * 0.82, h * 0.36)
    g.restore()
    g.save()
    g.translate(0, h * 0.2)
    g.scale(h * 0.42, h * 0.42)
    g.strokeStyle = '#111'
    symbol(g, s.symbol)
    g.restore()
  } else if (s.lines) legend(g, s.lines, () => w * 0.86, h * 0.8)
  g.restore()
}

export const signFontReady = () => document.fonts.load(`600 24px ${FONT}`, 'ROAD WORK')

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.ceil(w)
  c.height = Math.ceil(h)
  return c
}

export function signCanvas(code: string, h: number): HTMLCanvasElement {
  const c = canvas(h * signAspect(code), h)
  drawSign(c.getContext('2d')!, code, c.width / 2, h / 2, h)
  return c
}

/** Top-down symbol for an arrow board, pointing the way traffic must move. North-up; rotate by the road bearing. */
export function arrowBoardCanvas(mode: string, h: number): HTMLCanvasElement {
  const w = h * 1.9
  const c = canvas(w, h)
  const g = c.getContext('2d')!
  g.fillStyle = '#111'
  g.strokeStyle = '#fff'
  g.lineWidth = h * 0.06
  g.beginPath()
  g.roundRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth, h * 0.12)
  g.fill()
  g.stroke()
  g.translate(w / 2, h / 2)
  if (mode === 'right') g.scale(-1, 1)
  g.fillStyle = '#ffb300'
  const dot = (x: number, y: number) => {
    g.beginPath()
    g.arc(x * h, y * h, h * 0.065, 0, 7)
    g.fill()
  }
  for (const x of [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6]) dot(x, 0)
  for (const k of [1, 2]) {
    dot(-0.6 + k * 0.15, -k * 0.15)
    dot(-0.6 + k * 0.15, k * 0.15)
  }
  return c
}

export function personCanvas(kind: string, h: number): HTMLCanvasElement {
  const c = canvas(h, h)
  const g = c.getContext('2d')!
  g.translate(h / 2, h / 2)
  g.fillStyle = kind === 'officer' ? '#1f3a68' : '#c8f000'
  g.strokeStyle = kind === 'officer' ? '#fff' : '#111'
  g.lineWidth = h * 0.06
  g.beginPath()
  g.arc(0, 0, h * 0.45, 0, 7)
  g.fill()
  g.stroke()
  g.fillStyle = kind === 'officer' ? '#fff' : '#111'
  g.font = `700 ${h * 0.6}px ${FONT}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(kind === 'officer' ? 'P' : 'F', 0, h * 0.04)
  return c
}
