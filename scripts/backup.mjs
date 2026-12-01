#!/usr/bin/env node
/**
 * Snapshot the live store to a backup folder with retention.
 *
 * Usage:
 *   npm run backup                       # -> data/backups
 *   BACKUP_DIR=D:\port-sahara-backups npm run backup
 *
 * Point BACKUP_DIR at a synced/offsite folder (OneDrive, Google Drive, a
 * mounted NAS or an rclone target) so a dead disk is not a dead company.
 * The file is validated before it is written, and a corrupt store is never
 * allowed to overwrite a good backup.
 */
import fs from 'node:fs'
import path from 'node:path'

const keep = Number(process.env.BACKUP_KEEP || 30)
const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data')
const storePath = process.env.STORE_PATH || path.join(dataDir, 'store.json')
const outDir = process.env.BACKUP_DIR || path.join(dataDir, 'backups')

if (!fs.existsSync(storePath)) {
  console.error(`Store not found: ${storePath}`)
  process.exit(1)
}

const raw = fs.readFileSync(storePath, 'utf8')
let data
try {
  data = JSON.parse(raw)
} catch (err) {
  console.error(`Refusing to back up an unparseable store: ${err.message}`)
  process.exit(1)
}
if (!data || typeof data !== 'object' || !Array.isArray(data.staff)) {
  console.error('Refusing to back up: store does not look like Port Sahara data.')
  process.exit(1)
}

fs.mkdirSync(outDir, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const name = `store-${stamp}.json`
const dest = path.join(outDir, name)
const tmp = `${dest}.tmp`
fs.writeFileSync(tmp, raw)
fs.renameSync(tmp, dest)

// Retention: newest N snapshots only.
const files = fs
  .readdirSync(outDir)
  .filter(f => /^store-.*\.json$/.test(f))
  .map(f => ({ f, t: fs.statSync(path.join(outDir, f)).mtimeMs }))
  .sort((a, b) => b.t - a.t)
for (const old of files.slice(keep)) {
  fs.rmSync(path.join(outDir, old.f), { force: true })
}

const count = (k) => (Array.isArray(data[k]) ? data[k].length : 0)
console.log(`Backup written: ${dest}`)
console.log(`  staff ${count('staff')} · sites ${count('sites')} · attendance ${count('attendance')} · payroll ${count('payroll')}`)
console.log(`  kept ${Math.min(files.length, keep)} snapshot(s) in ${outDir}`)
