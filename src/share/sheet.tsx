import type { ReactElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { portraitSvg } from '../lib/heritage'
import NubianScene from '../components/NubianScene'

/**
 * Drawing kit for every image the platform shares.
 * Blocks are queued while the page height grows, then painted once on a canvas of the exact size,
 * so long names and big families are never cut off.
 */
export const INK = {
  nile: '#14506E', nileDeep: '#0D3A52', nileSoft: '#D8E8EF', clay: '#A1481A', clayBright: '#C4602B', claySoft: '#F6DFD1',
  ochre: '#E9B04A', palm: '#2F6B41', cream: '#FFFAF0', page: '#F5F3EC', paper: '#FDF8EC', card: '#FFFFFF',
  text: '#17303D', muted: '#56666F', rule: '#DAD5C8', press: '#2A2119', pressMuted: '#5E5143', slate: '#46545C',
}
export const WIDTH = 1080
export const PAD = 64
const INNER = WIDTH - PAD * 2

const FACE = {
  ui: "'Cairo Variable', 'Noto Sans Arabic', Tahoma, Arial, sans-serif",
  story: "Amiri, 'Noto Naskh Arabic', 'Cairo Variable', serif",
  title: "'Aref Ruqaa', Amiri, 'Cairo Variable', serif",
}

export type SharePerson = { id?: string; name: string; gender?: string | null; note?: string; side?: string | null; photo?: string | null }
type Style = { size: number; color?: string; weight?: number; face?: keyof typeof FACE; line?: number; maxLines?: number }
type Paint = (ctx: CanvasRenderingContext2D) => void

const font = ({ size, weight = 400, face = 'ui' }: Style) => `${weight} ${size}px ${FACE[face]}`

let fontsReady: Promise<unknown> | null = null
function loadFonts() {
  const sample = 'أخبار البلد 0123'
  fontsReady ??= Promise.all([
    ...[400, 700, 800].map((weight) => document.fonts?.load(`${weight} 40px 'Cairo Variable'`, sample)),
    document.fonts?.load('700 40px Amiri', sample),
    document.fonts?.load("700 40px 'Aref Ruqaa'", sample),
  ]).catch(() => { fontsReady = null })
  return fontsReady
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>()

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = src
  })
}

/** Rasterises SVG markup at the size it will be drawn. */
function svgImage(markup: string, width: number, height: number): Promise<HTMLImageElement | null> {
  const key = `${width}x${height}:${markup}`
  let pending = imageCache.get(key)
  if (!pending) {
    const sized = markup
      .replace(/<svg(?![^>]*xmlns=)/, '<svg xmlns="http://www.w3.org/2000/svg"')
      .replace('<svg', `<svg width="${width}" height="${height}"`)
    const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml;charset=utf-8' }))
    pending = loadImage(url).finally(() => URL.revokeObjectURL(url))
    imageCache.set(key, pending)
  }
  return pending
}

/** Turns one of the app's own drawings into markup, so shared images always match the screens. */
export function markupOf(element: ReactElement): string {
  const host = document.createElement('div')
  const root = createRoot(host)
  flushSync(() => root.render(element))
  const markup = host.querySelector('svg')?.outerHTML ?? ''
  root.unmount()
  return markup
}

/** A person's photo, or null after a short wait so that sharing never hangs on a slow network. */
async function photoImage(url: string): Promise<HTMLImageElement | null> {
  let pending = imageCache.get(url)
  if (!pending) {
    pending = (async () => {
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 4000)
      try {
        const response = await fetch(url, { mode: 'cors', credentials: 'omit', signal: controller.signal })
        if (!response.ok) return null
        const objectUrl = URL.createObjectURL(await response.blob())
        const image = await loadImage(objectUrl)
        URL.revokeObjectURL(objectUrl)
        return image
      } catch {
        return null
      } finally {
        window.clearTimeout(timer)
      }
    })()
    imageCache.set(url, pending)
    void pending.then((image) => { if (!image) imageCache.delete(url) })
  }
  return pending
}

export function archPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = w / 2
  const b = Math.min(18, w / 8)
  ctx.beginPath()
  ctx.moveTo(x, y + r)
  ctx.arc(x + r, y + r, r, Math.PI, 0)
  ctx.lineTo(x + w, y + h - b)
  ctx.quadraticCurveTo(x + w, y + h, x + w - b, y + h)
  ctx.lineTo(x + b, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - b)
  ctx.closePath()
}

export function cover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight)
  const width = image.naturalWidth * scale
  const height = image.naturalHeight * scale
  ctx.drawImage(image, x + (w - width) / 2, y + (h - height) / 2, width, height)
}

const FRIEZE = [INK.clayBright, INK.ochre]
function frieze(ctx: CanvasRenderingContext2D, y: number, height: number) {
  const step = 36
  for (let x = 0, i = 0; x < WIDTH; x += step, i += 1) {
    ctx.fillStyle = FRIEZE[i % 2]
    ctx.beginPath()
    ctx.moveTo(x, y + height); ctx.lineTo(x + step / 2, y); ctx.lineTo(x + step, y + height)
    ctx.fill()
  }
}

export class Sheet {
  y = 0
  private paints: Paint[] = []
  private assets: Promise<unknown>[] = []
  private measure: CanvasRenderingContext2D
  private background: string

  private constructor(background: string) {
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) throw new Error('تعذر تجهيز الصورة على هذا الجهاز.')
    ctx.direction = 'rtl'
    this.measure = ctx
    this.background = background
  }

  static async create(background = INK.page) {
    await loadFonts()
    return new Sheet(background)
  }

  draw(paint: Paint) { this.paints.push(paint) }
  gap(height: number) { this.y += height; return this }

  wrap(value: string, style: Style, width: number): string[] {
    this.measure.font = font(style)
    const lines: string[] = []
    for (const paragraph of value.split(/\n+/)) {
      let line = ''
      for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word
        if (!line || this.measure.measureText(next).width <= width) line = next
        else { lines.push(line); line = word }
      }
      if (line) lines.push(line)
    }
    if (style.maxLines && lines.length > style.maxLines) {
      lines.length = style.maxLines
      lines[lines.length - 1] += '…'
    }
    return lines
  }

  textWidth(value: string, style: Style) { this.measure.font = font(style); return this.measure.measureText(value).width }

  /** Writes wrapped text at an absolute place and returns the height used. */
  textAt(value: string, style: Style, x: number, top: number, width: number, align: CanvasTextAlign = 'right'): number {
    const lines = this.wrap(value, style, width)
    const lineHeight = style.size * (style.line ?? 1.5)
    this.draw((ctx) => {
      ctx.font = font(style)
      ctx.fillStyle = style.color ?? INK.text
      ctx.textAlign = align
      ctx.textBaseline = 'middle'
      lines.forEach((line, index) => ctx.fillText(line, x, top + lineHeight * (index + 0.5)))
    })
    return lines.length * lineHeight
  }

  text(value: string, style: Style, align: 'right' | 'center' = 'center', inset = PAD) {
    if (!value.trim()) return this
    this.y += this.textAt(value, style, align === 'center' ? WIDTH / 2 : WIDTH - inset, this.y, WIDTH - inset * 2, align)
    return this
  }

  /** Platform banner: name, gate mark and the village on the Nile. */
  banner(tone: string = INK.nile) {
    const height = 330
    const scene = svgImage(markupOf(<NubianScene phase="night" />)
      .replace('scene-wave-front"', `scene-wave-front" fill="${this.background}"`), 1600, 214)
    const mark = loadImage(`${import.meta.env.BASE_URL}brand/sila-mark.svg`)
    this.assets.push(scene, mark)
    this.draw((ctx) => {
      const sky = ctx.createLinearGradient(0, 0, 0, height)
      sky.addColorStop(0, tone === INK.nile ? INK.nileDeep : '#2F3A41')
      sky.addColorStop(1, tone)
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, WIDTH, height - 12)
    })
    this.drawAsync(mark, (ctx, image) => ctx.drawImage(image, WIDTH - PAD - 92, 34, 92, 92))
    this.textAt('صلة القرابة', { size: 42, weight: 800, color: '#FFFFFF', line: 1.3 }, WIDTH - PAD - 114, 32, 600)
    this.textAt('سجل أهل البلد', { size: 25, color: '#CFE2EB' }, WIDTH - PAD - 114, 86, 600)
    this.drawAsync(scene, (ctx, image) => {
      ctx.save()
      ctx.beginPath(); ctx.rect(0, 0, WIDTH, height); ctx.clip()
      ctx.drawImage(image, (WIDTH - 1600) / 2, height - 214, 1600, 214)
      ctx.fillStyle = this.background
      ctx.fillRect(0, height - 14, WIDTH, 24)
      ctx.restore()
    })
    this.y = height + 34
    return this
  }

  drawAsync(pending: Promise<HTMLImageElement | null>, paint: (ctx: CanvasRenderingContext2D, image: HTMLImageElement) => void) {
    let ready: HTMLImageElement | null = null
    this.assets.push(pending.then((image) => { ready = image }))
    this.draw((ctx) => { if (ready) paint(ctx, ready) })
  }

  /** Art under everything already written: used once the height of the words is known. */
  behind(markup: string, height: number) {
    let ready: HTMLImageElement | null = null
    this.assets.push(svgImage(markup, WIDTH, height).then((image) => { ready = image }))
    this.paints.unshift((ctx) => { if (ready) ctx.drawImage(ready, 0, 0, WIDTH, height) })
  }

  svg(markup: string, x: number, y: number, w: number, h: number) {
    this.drawAsync(svgImage(markup, w, h), (ctx, image) => ctx.drawImage(image, x, y, w, h))
  }

  arch(person: SharePerson, x: number, y: number, w: number, h: number, border: string | null, line = 6) {
    const drawn = svgImage(portraitSvg(person.gender, person.name), w, h)
    const photo = person.photo ? photoImage(person.photo) : Promise.resolve(null)
    this.drawAsync(Promise.all([photo, drawn]).then(([real, fallback]) => real ?? fallback), (ctx, image) => {
      ctx.save()
      archPath(ctx, x, y, w, h)
      ctx.clip()
      cover(ctx, image, x, y, w, h)
      ctx.restore()
      if (!border) return
      archPath(ctx, x, y, w, h)
      ctx.lineWidth = line
      ctx.strokeStyle = border
      ctx.stroke()
    })
  }

  /** Portraits in doorways with full names. Every row is centred. */
  people(people: SharePerson[], options: { inset?: number; accent?: string } = {}) {
    const inset = options.inset ?? PAD
    const width = WIDTH - inset * 2
    const max = people.length > 24 ? 5 : 4
    const columns = people.length <= max ? Math.max(people.length, 1) : max
    const cell = Math.min(width / columns, 270)
    const small = max === 5
    const archWidth = small ? 112 : 132
    const archHeight = Math.round(archWidth * 1.18)
    const nameStyle: Style = { size: small ? 23 : 26, weight: 700, line: 1.45, maxLines: 4 }
    const colors = [INK.nile, INK.clayBright, INK.ochre]
    for (let start = 0; start < people.length; start += columns) {
      const row = people.slice(start, start + columns)
      const right = (WIDTH + row.length * cell) / 2
      const top = this.y
      let tallest = 0
      row.forEach((person, index) => {
        const centre = right - cell * (index + 0.5)
        this.arch(person, centre - archWidth / 2, top, archWidth, archHeight, options.accent ?? colors[(start + index) % 3])
        let height = archHeight + 10
        height += this.textAt(person.name, nameStyle, centre, top + height, cell - 18, 'center')
        if (person.note) height += this.textAt(person.note, { size: 22, color: INK.muted, line: 1.45, maxLines: 2 }, centre, top + height, cell - 18, 'center')
        tallest = Math.max(tallest, height)
      })
      this.y += tallest + 26
    }
    return this
  }

  /** Each parent under their own father and mother, side by side: father's family on the right. */
  ancestry(branches: Array<{ title: string; elders: SharePerson[]; parent: SharePerson; fill: string; accent: string }>) {
    const gap = 20
    const width = (INNER - gap) / 2
    const top = this.y
    const nameStyle: Style = { size: 25, weight: 700, line: 1.45, maxLines: 4 }
    let bottom = top
    this.draw((ctx) => branches.forEach((branch, index) => {
      ctx.fillStyle = branch.fill
      ctx.beginPath(); pill(ctx, WIDTH - PAD - (index + 1) * width - index * gap, top, width, bottom - top, 28); ctx.fill()
    }))
    const stems = Math.max(...branches.map((branch) => {
      const cell = (width - 20) / Math.max(branch.elders.length, 1)
      return Math.max(0, ...branch.elders.map((person) => this.wrap(person.name, nameStyle, Math.min(cell, 230) - 14).length))
    }))
    const parentTop = top + 74 + 142 + 10 + stems * nameStyle.size * 1.45 + 54
    branches.forEach((branch, index) => {
      const centre = WIDTH - PAD - width / 2 - index * (width + gap)
      if (branch.elders.length) {
        this.textAt(branch.title, { size: 29, weight: 800, color: branch.accent }, centre, top + 18, width - 30, 'center')
        const cell = Math.min((width - 20) / branch.elders.length, 230)
        branch.elders.forEach((person, position) => {
          const x = centre + (branch.elders.length * cell) / 2 - cell * (position + 0.5)
          this.arch(person, x - 60, top + 74, 120, 142, branch.accent, 5)
          this.textAt(person.name, nameStyle, x, top + 226, cell - 14, 'center')
        })
        this.draw((ctx) => {
          ctx.strokeStyle = INK.ochre; ctx.lineWidth = 6; ctx.lineCap = 'round'
          ctx.beginPath(); ctx.moveTo(centre, parentTop - 40); ctx.lineTo(centre, parentTop - 12); ctx.stroke()
        })
      }
      this.arch(branch.parent, centre - 74, parentTop, 148, 174, branch.accent, 7)
      let height = 174 + 10
      height += this.textAt(branch.parent.name, { ...nameStyle, size: 28 }, centre, parentTop + height, width - 40, 'center')
      height += this.textAt(branch.parent.note ?? '', { size: 24, color: INK.muted, line: 1.45 }, centre, parentTop + height, width - 40, 'center')
      bottom = Math.max(bottom, parentTop + height + 20)
    })
    this.y = bottom + 6
    return this
  }

  /** Section heading between two small woven motifs. */
  heading(title: string, count?: number) {
    const style: Style = { size: 34, weight: 800, color: INK.nile }
    const label = count && count > 1 ? `${title} (${count})` : title
    const half = this.textWidth(label, style) / 2 + 26
    const middle = this.y + 26
    this.draw((ctx) => {
      ctx.fillStyle = INK.rule
      ctx.fillRect(PAD, middle - 1, WIDTH / 2 - half - PAD - 44, 2)
      ctx.fillRect(WIDTH / 2 + half + 44, middle - 1, WIDTH / 2 - half - PAD - 44, 2)
      for (const side of [-1, 1]) for (const step of [0, 1]) {
        const x = WIDTH / 2 + side * (half + 6 + step * 20)
        ctx.fillStyle = step ? INK.ochre : INK.clayBright
        ctx.beginPath(); ctx.moveTo(x - 9, middle + 8); ctx.lineTo(x, middle - 8); ctx.lineTo(x + 9, middle + 8); ctx.fill()
      }
    })
    this.text(label, style)
    return this.gap(20)
  }

  /** Ochre stem joining two generations. */
  stem(height = 46) {
    const top = this.y
    this.draw((ctx) => {
      ctx.strokeStyle = INK.ochre
      ctx.lineWidth = 6
      ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(WIDTH / 2, top + 4); ctx.lineTo(WIDTH / 2, top + height - 8); ctx.stroke()
    })
    return this.gap(height + 4)
  }

  chips(labels: string[]) {
    const style: Style = { size: 26, weight: 700 }
    const items = labels.filter(Boolean).map((label) => ({ label, width: Math.min(this.textWidth(label, style) + 48, INNER) }))
    let row: typeof items = []
    let used = 0
    const flush = () => {
      if (!row.length) return
      const top = this.y
      let right = (WIDTH + used - 14) / 2
      row.forEach((item) => {
        const x = right - item.width
        const color = INK.nileSoft
        this.draw((ctx) => { ctx.fillStyle = color; ctx.beginPath(); pill(ctx, x, top, item.width, 54, 27); ctx.fill() })
        this.textAt(item.label, { ...style, color: INK.nile, maxLines: 1, line: 1 }, x + item.width / 2, top + 14, item.width, 'center')
        right = x - 14
      })
      this.y += 68
      row = []; used = 0
    }
    for (const item of items) {
      if (used + item.width > INNER) flush()
      row.push(item); used += item.width + 14
    }
    flush()
    return this
  }

  /** Stepped Nubian gate used as the title of one wife's household. */
  gate(kicker: string, title: string, side: string, tone: string, person?: SharePerson) {
    const x = PAD
    const lines = this.wrap(title, { size: 34, weight: 800 }, INNER - 380).length
    const crown = 44
    const body = Math.max(156, 90 + lines * 48)
    const top = this.y
    this.draw((ctx) => {
      ctx.fillStyle = tone
      ctx.fillRect(x + INNER * 0.42, top, INNER * 0.16, crown)
      ctx.fillRect(x + INNER * 0.34, top + 20, INNER * 0.32, crown)
      ctx.fillRect(x, top + crown, INNER, body)
      for (let i = 0, cx = x + 22; cx < x + INNER - 12; i += 1, cx += 34.700) {
        ctx.fillStyle = i % 2 ? INK.ochre : INK.cream
        ctx.beginPath(); ctx.moveTo(cx - 10, top + crown + 24); ctx.lineTo(cx, top + crown + 8); ctx.lineTo(cx + 10, top + crown + 24); ctx.fill()
      }
    })
    const inner = top + crown + 32
    let right = x + INNER - 30
    if (person) { this.arch(person, right - 88, inner + (body - 32 - 104) / 2 - 4, 88, 104, INK.cream, 4); right -= 112 }
    this.textAt(kicker, { size: 24, color: '#F2E4D4', line: 1.5 }, right, inner, 420)
    this.textAt(title, { size: 34, weight: 800, color: '#FFFFFF', line: 1.42 }, right, inner + 40, INNER - 380)
    this.textAt(side, { size: 27, weight: 700, color: '#FFFFFF' }, x + 34, inner + 26, 220, 'left')
    this.y += crown + body
    return this
  }

  /** Queues a filled panel now and stretches it to the height reached when the returned function runs. */
  panel(fill: string, offset = 0, stroke: string | null = INK.rule, radius = 0) {
    const top = this.y + offset
    let bottom = top
    this.draw((ctx) => {
      ctx.beginPath()
      pill(ctx, PAD, top, INNER, bottom - top, radius)
      ctx.fillStyle = fill; ctx.fill()
      if (stroke) { ctx.lineWidth = 2; ctx.strokeStyle = stroke; ctx.stroke() }
    })
    return () => { bottom = this.y }
  }

  /** Woven band, invitation and address. Closes every shared image. */
  async finish(line = 'شارك أهلك، وأضف من تعرفه إلى سجل البلد'): Promise<Blob> {
    this.gap(30)
    const top = this.y
    const site = `${window.location.host}${import.meta.env.BASE_URL}`.replace(/\/$/, '')
    this.draw((ctx) => {
      frieze(ctx, top, 30)
      ctx.fillStyle = INK.nile
      ctx.fillRect(0, top + 30, WIDTH, 170)
    })
    this.textAt(line, { size: 28, weight: 700, color: '#FFFFFF' }, WIDTH / 2, top + 56, INNER, 'center')
    this.textAt(site, { size: 25, color: '#F3CF8B' }, WIDTH / 2, top + 106, INNER, 'center')
    return this.paint(Math.ceil(top + 178))
  }

  /** The finished picture, exactly as tall as asked. */
  async paint(height: number): Promise<Blob> {
    await Promise.all(this.assets)
    // iOS refuses canvases above about 16.7 million pixels.
    const scale = Math.min(1.25, Math.sqrt(16_000_000 / (WIDTH * height)), 16_000 / height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(WIDTH * scale)
    canvas.height = Math.round(height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('تعذر تجهيز الصورة على هذا الجهاز.')
    ctx.scale(scale, scale)
    ctx.direction = 'rtl'
    ctx.fillStyle = this.background
    ctx.fillRect(0, 0, WIDTH, height)
    this.paints.forEach((paint) => paint(ctx))
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('تعذر إنشاء الصورة.')), 'image/png')
    })
  }
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) {
  const r = Math.min(radius, w / 2, h / 2)
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}
