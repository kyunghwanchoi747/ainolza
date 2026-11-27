import { NextRequest, NextResponse } from 'next/server'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'

type Item = { name?: string; level?: string; detail?: string }

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * 정기 점검에서 문제가 발견되면 관리자에게 메일 발송.
 * 인증: x-cron-key 헤더 = CRON_KEY 환경변수.
 * 이 경로까지 죽은 경우는 GitHub 의 워크플로우 실패 메일이 대신한다.
 */
export async function POST(request: NextRequest) {
  const expected = process.env.CRON_KEY || ''
  if (!expected || request.headers.get('x-cron-key') !== expected) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  try {
    const body = (await request.json()) as { items?: Item[]; runUrl?: string; test?: boolean }
    const items = (body.items || []).slice(0, 50)
    if (items.length === 0) {
      return NextResponse.json({ error: '보낼 항목이 없습니다.' }, { status: 400 })
    }

    const failCount = items.filter((i) => i.level === 'fail').length
    const when = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
    const title = body.test
      ? '점검 메일 수신 시험'
      : failCount > 0
        ? `홈페이지 점검: 오류 ${failCount}건`
        : `홈페이지 점검: 확인 필요 ${items.length}건`

    const rows = items
      .map((i) => {
        const label = i.level === 'fail' ? '오류' : i.level === 'warn' ? '확인 필요' : '정상'
        return `<tr><td style="padding:10px 0;border-top:1px solid #dddddd;font-size:13px;color:#1a1a1a;">
<strong>[${label}] ${esc(String(i.name || '-'))}</strong><br>
<span style="color:#666666;word-break:break-all;">${esc(String(i.detail || ''))}</span></td></tr>`
      })
      .join('')

    const runUrl = String(body.runUrl || '')
    const link = /^https:\/\/github\.com\/[\w./-]+$/.test(runUrl)
      ? `<p style="font-size:13px;"><a href="${runUrl}" style="color:#D4756E;">전체 점검 기록 보기</a></p>`
      : ''

    const payload = await getPayloadClient()
    await payload.sendEmail({
      to: process.env.ADMIN_EMAIL || 'rex39@naver.com',
      subject: `[AI놀자] ${title}`,
      html: `<div style="font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:560px;">
<h2 style="color:#1a1a1a;font-size:20px;margin:0 0 6px;">${title}</h2>
<p style="color:#888888;font-size:13px;margin:0 0 16px;">${when}</p>
<table style="width:100%;border-collapse:collapse;">${rows}</table>${link}</div>`,
    })

    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('[MONITOR ALERT]', (e as Error).message)
    return NextResponse.json({ error: '메일 발송 실패' }, { status: 500 })
  }
}
