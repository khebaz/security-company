import {
  ShieldCheck, Users, Building2, FileText, MapPin, UserCheck, CalendarDays, ClipboardCheck, Clock3, Plane, AlertTriangle,
  BookOpen, Route, Radio, Shirt, BadgeCheck, GraduationCap, Car, Wallet, Receipt, CreditCard, MessageSquare, FileQuestion,
  KeyRound, LayoutDashboard, BarChart3, Bell, Settings, ScrollText, Globe, Siren, PartyPopper, House, Eye, Camera, Dog, Briefcase, Lock, Phone,
  MessageCircle, Mail, Clock, ArrowLeftRight, DoorOpen, Activity,
  type LucideIcon,
} from 'lucide-react'

export const ICONS: Record<string, LucideIcon> = {
  ShieldCheck, Users, Building2, FileText, MapPin, UserCheck, CalendarDays, ClipboardCheck, Clock3, Plane, AlertTriangle,
  BookOpen, Route, Radio, Shirt, BadgeCheck, GraduationCap, Car, Wallet, Receipt, CreditCard, MessageSquare, FileQuestion,
  KeyRound, LayoutDashboard, BarChart3, Bell, Settings, ScrollText, Globe, Siren, PartyPopper, House, Eye, Camera, Dog, Briefcase, Lock, Phone,
  MessageCircle, Mail, Clock, ArrowLeftRight, DoorOpen, Activity,
}
export const Icon = ({ name, size = 18 }: { name: string; size?: number }) => {
  const C = ICONS[name] || FileText
  return <C size={size} />
}
