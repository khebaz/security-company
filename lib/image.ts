export type ImageOpts = { maxDim?: number; quality?: number; keepAlpha?: boolean; trim?: boolean }

const MAX_LEN = 1_400_000

function trimCanvas(canvas: HTMLCanvasElement, pad = 2): HTMLCanvasElement {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return canvas
  const { width, height } = canvas
  const { data } = ctx.getImageData(0, 0, width, height)
  let minX = width, minY = height, maxX = -1, maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3]
      const isBg = a < 12 || (a > 240 && r > 240 && g > 240 && b > 240)
      if (!isBg) {
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0 || (minX === 0 && minY === 0 && maxX === width - 1 && maxY === height - 1)) return canvas
  const w = Math.min(width, maxX - minX + 1 + pad * 2)
  const h = Math.min(height, maxY - minY + 1 + pad * 2)
  const sx = Math.max(0, minX - pad)
  const sy = Math.max(0, minY - pad)
  const out = document.createElement('canvas')
  out.width = w; out.height = h
  const octx = out.getContext('2d')
  if (!octx) return canvas
  octx.drawImage(canvas, sx, sy, w, h, 0, 0, w, h)
  return out
}

export function trimDataUrl(dataUrl: string): Promise<string | null> {
  return new Promise(resolve => {
    if (!/^data:image\/(png|jpe?g|webp)/i.test(dataUrl)) return resolve(null)
    const img = new Image()
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return resolve(null)
        ctx.drawImage(img, 0, 0)
        const trimmed = trimCanvas(canvas)
        if (trimmed === canvas) return resolve(null)
        resolve(trimmed.toDataURL('image/png'))
      } catch { resolve(null) }
    }
    img.onerror = () => resolve(null)
    img.src = dataUrl
  })
}

export function readImage(file: File, { maxDim = 1600, quality = 0.82, keepAlpha = false, trim = false }: ImageOpts = {}): Promise<string> {
  if (!file.type.startsWith('image/')) return Promise.reject(new Error('Please choose an image file.'))
  if (file.type === 'image/svg+xml') {
    return new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result || ''))
      r.onerror = () => reject(new Error('That file could not be read.'))
      r.readAsDataURL(file)
    })
  }
  const url = URL.createObjectURL(file)
  return new Promise<string>((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      try {
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight))
        const w = Math.max(1, Math.round(img.naturalWidth * scale))
        const h = Math.max(1, Math.round(img.naturalHeight * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w; canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('This browser cannot process images.')
        if (!keepAlpha) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h) }
        ctx.drawImage(img, 0, 0, w, h)
        const final = trim ? trimCanvas(canvas) : canvas
        const out = final.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', quality)
        if (out.length > MAX_LEN) throw new Error('That image is too large for browser storage. Try a smaller photo.')
        resolve(out)
      } catch (e) {
        reject(e instanceof Error ? e : new Error('That image could not be processed.'))
      }
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file could not be opened as an image.')) }
    img.src = url
  }).finally(() => URL.revokeObjectURL(url))
}
