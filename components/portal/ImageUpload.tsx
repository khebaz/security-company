'use client'
import { useRef, useState } from 'react'
import { Image as ImageIcon, Trash2, Upload } from 'lucide-react'
import { readImage } from '@/lib/image'

export default function ImageUpload({ value, onChange, maxDim, keepAlpha, trim, hint }: {
  value: string
  onChange: (v: string) => void
  maxDim?: number
  keepAlpha?: boolean
  trim?: boolean
  hint?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const pick = async (file?: File | null) => {
    if (!file) return
    setErr(''); setBusy(true)
    try { onChange(await readImage(file, { maxDim, keepAlpha, trim })) }
    catch (e) { setErr(e instanceof Error ? e.message : 'That image could not be used.') }
    finally { setBusy(false); if (ref.current) ref.current.value = '' }
  }

  return (
    <div className="up">
      <div className="up-preview">{value ? <img src={value} alt="Preview" /> : <span className="up-empty"><ImageIcon size={22} /> No image</span>}</div>
      <input ref={ref} type="file" accept="image/*" hidden onChange={e => pick(e.target.files?.[0])} />
      <div className="up-row">
        <button type="button" className="btn btn-sm" onClick={() => ref.current?.click()} disabled={busy}><Upload size={15} /> {busy ? 'Processing…' : value ? 'Replace image' : 'Upload image'}</button>
        {value ? <button type="button" className="btn btn-sm" onClick={() => onChange('')}><Trash2 size={15} /> Remove</button> : null}
      </div>
      <input className="input" value={value.startsWith('data:') ? '' : value} onChange={e => onChange(e.target.value)} placeholder="…or paste an image link" />
      {hint ? <small className="up-hint">{hint}</small> : null}
      {err ? <span className="field-error">{err}</span> : null}
    </div>
  )
}
