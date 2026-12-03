import { DEFAULT_CONTACTS, DEFAULT_CONTENT, DEFAULT_SERVICES, DEFAULT_SLIDES, DEFAULT_STEPS, DEFAULT_TOWNS, DEFAULT_SETTINGS, DEFAULT_WHY, DEFAULT_CAMERAS, DEFAULT_CHAT, MODULES, type Rec } from './modules'
import { seedSubscriptionData } from './subscription.ts'

export type Data = Record<string, Rec[]>

export function seedData(): Data {
  const d: Data = {}
  for (const m of MODULES) d[m.slug] = m.seed.map((r, i) => ({ id: `${m.slug}-${i + 1}`, ...r }))
  d.settings = [{ ...DEFAULT_SETTINGS, initialized: 'true' }]
  d.content = [{ id: 'content', ...DEFAULT_CONTENT }]
  d.services = DEFAULT_SERVICES.map((r, i) => ({ id: `service-${i + 1}`, ...r }))
  d.towns = DEFAULT_TOWNS.map((r, i) => ({ id: `town-${i + 1}`, ...r }))
  d.why = DEFAULT_WHY.map((r, i) => ({ id: `why-${i + 1}`, ...r }))
  d.steps = DEFAULT_STEPS.map((r, i) => ({ id: `step-${i + 1}`, ...r }))
  d.contacts = DEFAULT_CONTACTS.map((r, i) => ({ id: `contact-${i + 1}`, ...r }))
  d.slides = DEFAULT_SLIDES.map((r, i) => ({ id: `slide-${i + 1}`, ...r }))
  d.cameras = DEFAULT_CAMERAS.map((r, i) => ({ id: `cam-${i + 1}`, ...r }))
  d.chat = DEFAULT_CHAT.map((r, i) => ({ id: `chat-${i + 1}`, ...r }))
  d.audit = [{ id: 'a0', time: new Date().toISOString(), user: 'System', action: 'Created', module: 'System', detail: 'Portal initialised with sample data' }]
  // Phase 2 multi-tenancy (additive; Port Sahara is the first tenant).
  d.companies = [{ id: 'port-sahara', slug: 'port-sahara', name: 'Port Sahara Security', status: 'Active', createdAt: new Date().toISOString(), companyId: 'port-sahara' }]
  d.platform_admins = []
  d.company_users = []
  // Phase 3 subscription engine (additive; no payments; subscription billing separate from payroll).
  Object.assign(d, seedSubscriptionData())
  // Phase 4 scaffolding (no provider chosen; no payments taken; legal placeholders NOT legal advice; no source exposure).
  d.legal_acceptances = []
  d.legal_docs = []
  d.payment_intents = []
  d.payment_events = []
  return d
}
