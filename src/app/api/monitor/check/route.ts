import { NextRequest, NextResponse } from 'next/server'
import { getPayloadClient } from '@/lib/payload'
import { runMonitorChecks } from '@/lib/monitor-checks'

export const dynamic = 'force-dynamic'

/**
 * 정기 점검 실행. 인증: x-cron-key 헤더 = CRON_KEY 환경변수.
 * 임시 데이터를 쓰고 지우므로 인증 없이 열지 않는다.
 */
export async function POST(request: NextRequest) {
  const expected = process.env.CRON_KEY || ''
  if (!expected || request.headers.get('x-cron-key') !== expected) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  try {
    const payload = await getPayloadClient()
    const results = await runMonitorChecks(payload)
    return NextResponse.json({ results })
  } catch (e) {
    console.error('[MONITOR CHECK]', (e as Error).message)
    return NextResponse.json({ error: (e as Error).message.slice(0, 300) }, { status: 500 })
  }
}
