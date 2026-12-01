'use client'
import { ShieldCheck } from 'lucide-react'
import { useStore } from '@/lib/store'

export default function BrandMark({ size = 21 }: { size?: number }) {
  const { settings } = useStore()
  const logo = String(settings.logo || '').trim()
  return (
    <span className={logo ? 'logo-mark has-img' : 'logo-mark'}>
      {logo ? <img src={logo} alt="" /> : <ShieldCheck size={size} />}
    </span>
  )
}
