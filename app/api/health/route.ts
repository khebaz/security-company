import { constants, promises as fs } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { env, envIssues } from '@/lib/env'
import { ensureSchema, getPool, hasDatabase } from '@/lib/db'
import { storeMode } from '@/lib/fileStore'

export const dynamic = 'force-dynamic'

type Check = { status: 'ok' | 'error'; latency_ms: number; message?: string }

async function checkStore(): Promise<Check> {
  const started = Date.now()
  if (hasDatabase()) {
    try {
      await ensureSchema()
      await getPool().query('SELECT 1')
      return { status: 'ok', latency_ms: Date.now() - started, message: 'postgres' }
    } catch (err) {
      return { status: 'error', latency_ms: Date.now() - started, message: (err as Error).message }
    }
  }
  const dir = path.join(process.cwd(), env.dataDir)
  try {
    await fs.mkdir(dir, { recursive: true })
    await fs.access(dir, constants.W_OK)
    return { status: 'ok', latency_ms: Date.now() - started, message: 'file' }
  } catch (err) {
    return { status: 'error', latency_ms: Date.now() - started, message: (err as Error).message }
  }
}

export async function GET() {
  const checks: Record<string, Check> = { store: await checkStore() }
  const issues = envIssues()
  const healthy = Object.values(checks).every(c => c.status === 'ok')

  return NextResponse.json(
    {
      status: healthy && !issues.length ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      version: env.appVersion,
      uptime: Math.round(process.uptime()),
      env: env.nodeEnv,
      store: storeMode(),
      checks,
      ...(issues.length ? { issues } : {}),
    },
    {
      status: healthy ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    },
  )
}
