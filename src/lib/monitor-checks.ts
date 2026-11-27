/**
 * 서버 내부 정기 점검 — /api/monitor/check 에서 호출.
 *
 * 바깥(GitHub Actions)에서는 확인할 수 없는 "저장되는 경로"를 점검한다.
 * 임시 회원·임시 주문을 만들었다가 바로 삭제한다.
 *
 * 메일이 나가지 않는 근거:
 *  - 회원: importedFrom 이 있으면 Users.afterChange 가 환영/관리자 메일을 건너뜀
 *  - 주문: context.skipNotify 이면 Orders.afterChange 가 알림을 건너뜀
 *
 * 결과 메시지는 공개 저장소의 Actions 로그에 남으므로 개인정보를 넣지 않는다.
 */
import type { Payload } from 'payload'
import { getFieldsToSign, jwtSign } from 'payload'

export const MONITOR_MARK = 'healthcheck'

export type CheckResult = {
  name: string
  level: 'ok' | 'warn' | 'fail'
  detail?: string
}

const DAY = 24 * 60 * 60 * 1000

function cleanMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  return msg.replace(/[^\s@'"<>]+@[^\s@'"<>]+/g, '(email)').slice(0, 300)
}

async function run(
  results: CheckResult[],
  name: string,
  fn: () => Promise<Omit<CheckResult, 'name'> | void>,
) {
  try {
    const r = await fn()
    results.push({ name, level: 'ok', ...(r || {}) })
  } catch (e) {
    results.push({ name, level: 'fail', detail: cleanMessage(e) })
  }
}

/** 점검용 데이터 삭제 — 이전 실행이 중간에 끊겨 남은 것까지 함께 정리 */
async function cleanup(payload: Payload) {
  await payload.delete({
    collection: 'orders',
    where: { productSlug: { equals: MONITOR_MARK } },
    overrideAccess: true,
    context: { skipNotify: true },
  })
  await payload.delete({
    collection: 'users',
    where: { importedFrom: { equals: MONITOR_MARK } },
    overrideAccess: true,
  })
}

/** 회원가입 → 비밀번호 로그인 → 소셜 로그인 토큰 → 주문 저장·수정·삭제 */
async function checkWritePaths(payload: Payload, results: CheckResult[]) {
  const stamp = Date.now()
  const email = `healthcheck+${stamp}@ainolza.kr`
  const password = `Hc!${crypto.randomUUID()}`
  let userId: number | string | null = null

  try {
    await run(results, '회원가입(회원 저장)', async () => {
      const user = await payload.create({
        collection: 'users',
        data: { email, password, name: '자동점검', role: 'user', importedFrom: MONITOR_MARK } as any,
        overrideAccess: true,
      })
      userId = user.id
    })

    if (userId !== null) {
      await run(results, '이메일 로그인', async () => {
        const { token } = await payload.login({ collection: 'users', data: { email, password } })
        if (!token) throw new Error('로그인 토큰이 발급되지 않음')
        const { user } = await payload.auth({
          headers: new Headers({ Authorization: `JWT ${token}` }),
        })
        if (!user) throw new Error('발급한 토큰이 인증되지 않음')
      })

      // 네이버·구글 콜백과 같은 방식의 토큰 발급 + 회원 정보 갱신
      await run(results, '소셜 로그인(회원 갱신·토큰)', async () => {
        const user = await payload.update({
          collection: 'users',
          id: userId as number,
          data: { naverId: `${MONITOR_MARK}-${stamp}` } as any,
          overrideAccess: true,
        })
        const collectionConfig = payload.collections['users'].config as any
        const fieldsToSign = getFieldsToSign({ collectionConfig, email, user } as any)
        const { token } = await jwtSign({
          fieldsToSign,
          secret: payload.secret,
          tokenExpiration: 300,
        })
        const authed = await payload.auth({
          headers: new Headers({ Authorization: `JWT ${token}` }),
        })
        if (!authed.user) throw new Error('소셜 로그인 방식 토큰이 인증되지 않음')
      })
    }

    await run(results, '주문 저장·상태 변경', async () => {
      const orderNumber = `HC_${stamp}`
      const order = await payload.create({
        collection: 'orders',
        data: {
          orderNumber,
          merchantUid: orderNumber,
          productName: '[자동점검] 삭제 예정',
          productSlug: MONITOR_MARK,
          productType: 'class',
          amount: 100,
          buyerName: '자동점검',
          buyerEmail: email,
          user: userId,
          status: 'pending',
        } as any,
        overrideAccess: true,
        context: { skipNotify: true },
      })
      await payload.update({
        collection: 'orders',
        id: order.id,
        data: { status: 'cancelled' },
        overrideAccess: true,
        context: { skipNotify: true },
      })
    })
  } finally {
    await run(results, '점검 데이터 정리', () => cleanup(payload))
  }
}

async function portoneGet(paymentId: string, secret: string) {
  return fetch(`https://api.portone.io/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `PortOne ${secret}` },
    signal: AbortSignal.timeout(10000),
  })
}

/** 결제 서버 키 + "돈은 빠졌는데 처리가 안 된" 흔적 */
async function checkPayments(payload: Payload, results: CheckResult[]) {
  const secret = process.env.PORTONE_API_SECRET || ''

  await run(results, '결제사(PortOne) 인증키', async () => {
    if (!secret) throw new Error('PORTONE_API_SECRET 미설정')
    if (!process.env.PORTONE_WEBHOOK_SECRET) throw new Error('PORTONE_WEBHOOK_SECRET 미설정')
    // 없는 결제번호 조회 — 키가 유효하면 404
    const res = await portoneGet(`${MONITOR_MARK}-not-exist`, secret)
    if (res.status !== 404) throw new Error(`PortOne 응답 ${res.status} (정상은 404)`)
  })

  await run(results, '결제 웹훅 처리 실패 내역', async () => {
    const failed = await payload.find({
      collection: 'webhook_events' as any,
      where: {
        and: [
          { status: { equals: 'failed' } },
          { createdAt: { greater_than: new Date(Date.now() - 4 * DAY).toISOString() } },
        ],
      },
      limit: 10,
      depth: 0,
      overrideAccess: true,
    })
    if (failed.totalDocs > 0) {
      const ids = failed.docs.map((d: any) => d.paymentId || d.id).join(', ')
      throw new Error(`최근 4일 실패 ${failed.totalDocs}건: ${ids}`)
    }
  })

  await run(results, '결제 완료인데 미처리된 주문', async () => {
    if (!secret) throw new Error('PORTONE_API_SECRET 미설정으로 확인 불가')
    const now = Date.now()
    const pending = await payload.find({
      collection: 'orders',
      where: {
        and: [
          { status: { equals: 'pending' } },
          { createdAt: { greater_than: new Date(now - 7 * DAY).toISOString() } },
          // 방금 생성되어 결제 진행 중인 주문은 제외
          { createdAt: { less_than: new Date(now - 30 * 60 * 1000).toISOString() } },
        ],
      },
      limit: 30,
      depth: 0,
      overrideAccess: true,
    })
    const stuck: string[] = []
    for (const o of pending.docs as any[]) {
      if (o.pgProvider === 'direct-bank') continue
      const res = await portoneGet(o.merchantUid || o.orderNumber, secret)
      if (!res.ok) continue // 결제창까지 가지 않은 주문은 404
      const data = (await res.json()) as { status?: string }
      if (data.status === 'PAID') stuck.push(o.orderNumber)
    }
    if (stuck.length > 0) throw new Error(`결제됐지만 대기 상태: ${stuck.join(', ')}`)
  })
}

async function checkEmail(results: CheckResult[]) {
  await run(results, '메일 서버 접속', async () => {
    const username = process.env.SMTP_USER || ''
    const password = process.env.SMTP_PASS || ''
    if (!username || !password) throw new Error('SMTP_USER / SMTP_PASS 미설정')
    const { WorkerMailer } = await import('worker-mailer')
    // 접속·로그인만 확인하고 메일은 보내지 않음 (email-adapter 와 같은 설정)
    const mailer = await WorkerMailer.connect({
      host: process.env.SMTP_HOST || 'email-smtp.ap-northeast-2.amazonaws.com',
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      credentials: { username, password },
      authType: 'login',
      secure: false,
      startTls: true,
      socketTimeoutMs: 15000,
      responseTimeoutMs: 15000,
    })
    await mailer.close()
  })
}

async function checkSettings(results: CheckResult[]) {
  await run(results, '로그인 환경변수', async () => {
    const missing = [
      'PAYLOAD_SECRET',
      'NAVER_CLIENT_ID',
      'NAVER_CLIENT_SECRET',
      'GOOGLE_CLIENT_ID',
      'GOOGLE_CLIENT_SECRET',
    ].filter((k) => !process.env[k])
    if (missing.length > 0) throw new Error(`미설정: ${missing.join(', ')}`)
  })
}

/** 오류는 아니지만 사람이 확인해야 하는 징후 */
async function checkSignals(payload: Payload, results: CheckResult[]) {
  await run(results, '최근 14일 신규 가입', async () => {
    const { totalDocs } = await payload.count({
      collection: 'users',
      where: {
        and: [
          { createdAt: { greater_than: new Date(Date.now() - 14 * DAY).toISOString() } },
          {
            or: [
              { importedFrom: { exists: false } },
              { importedFrom: { not_equals: MONITOR_MARK } },
            ],
          },
        ],
      },
      overrideAccess: true,
    })
    if (totalDocs === 0) {
      return { level: 'warn', detail: '14일간 가입 0건 — 가입 화면을 직접 확인해 보세요' }
    }
    return { level: 'ok', detail: `${totalDocs}건` }
  })
}

export async function runMonitorChecks(payload: Payload): Promise<CheckResult[]> {
  const results: CheckResult[] = []
  await checkSettings(results)
  await checkWritePaths(payload, results)
  await checkPayments(payload, results)
  await checkEmail(results)
  await checkSignals(payload, results)
  return results
}
