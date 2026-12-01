import 'server-only'
import { readData } from './fileStore'
import type { Rec } from './modules'

export const GATEWAY = process.env.GO2RTC_URL || 'http://127.0.0.1:1984'

/** Turn a stored RTSP URL (or a bare camera IP) into a playable RTSP source. */
export function streamSource(rec: Rec): string | null {
  const raw = (String(rec.rtsp ?? '').trim() || String(rec.ip ?? '').trim())
  if (!raw) return null
  if (/^(?:rtsps?|https?):\/\//i.test(raw)) return /[\s]/.test(raw) ? null : raw

  const host = raw.replace(/^rtsps?:\/\//i, '').replace(/^\/+/, '')
  if (!/^[A-Za-z0-9._~%:@\[\]-]+(?:\/[A-Za-z0-9._~%:@!$&'()*+,;=\/?-]*)?$/.test(host)) return null
  const [hostport, ...rest] = host.split('/')
  const hp = /:\d+$/.test(hostport) ? hostport : `${hostport}:554`
  return `rtsp://${hp}/${rest.join('/')}`
}

export async function cameraSource(id: string): Promise<string | null> {
  const data = await readData()
  const cam = (data.cameras || []).find(c => String(c.id) === id)
  return cam ? streamSource(cam) : null
}
