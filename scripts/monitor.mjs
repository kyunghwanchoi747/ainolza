/**
 * 홈페이지 정기 점검 — GitHub Actions(.github/workflows/site-monitor.yml)에서 실행.
 *
 *  node scripts/monitor.mjs                전체 점검 (CRON_KEY 필요)
 *  node scripts/monitor.mjs --public-only  바깥에서 보이는 항목만 (저장·메일 없음)
 *  node scripts/monitor.mjs --test-mail    메일 수신 시험만
 *
 * 종료 코드 1 = 오류 있음 → GitHub 가 워크플로우 실패 메일을 별도로 보낸다.
 * 저장소가 공개이므로 개인정보·비밀값을 출력하지 않는다.
 */
const BASE = (process.env.SITE_URL || 'https://ainolza.kr').replace(/\/$/, '')
const KEY = process.env.CRON_KEY || ''
const RUN_URL = process.env.RUN_URL || ''
const publicOnly = process.argv.includes('--public-only')
const testMail = process.argv.includes('--test-mail')

const results = []
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function req(path, options = {}) {
  const url = path.startsWith('http') ? path : BASE + path
  return fetch(url, {
    signal: AbortSignal.timeout(30000),
    ...options,
    headers: { 'user-agent': 'ainolza-monitor', ...(options.headers || {}) },
  })
}

function postJson(path, body, headers = {}) {
  return req(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

function expect(cond, message) {
  if (!cond) throw new Error(message)
}

/** 일시적인 네트워크 오류로 메일이 가지 않도록 한 번 더 시도한 뒤 판정 */
async function check(name, fn) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await fn()
      results.push({ name, level: 'ok' })
      return
    } catch (e) {
      if (attempt === 2) results.push({ name, level: 'fail', detail: String(e.message).slice(0, 300) })
      else await sleep(20000)
    }
  }
}

async function pageOk(path) {
  const res = await req(path)
  expect(res.status === 200, `${path} 응답 ${res.status}`)
  return res.text()
}

async function publicChecks() {
  for (const path of ['/home', '/store', '/login', '/signup', '/mypage', '/community', '/programs']) {
    await check(`화면 ${path}`, () => pageOk(path))
  }

  let products = []
  await check('상품 목록', async () => {
    const res = await req('/api/products?limit=100&depth=0')
    expect(res.status === 200, `응답 ${res.status}`)
    products = ((await res.json()).docs || []).filter((p) => (p.status || p._status) !== 'draft')
    expect(products.length > 0, '판매 중인 상품이 0개')
  })

  for (const p of products) {
    await check(`상품 페이지 ${p.slug}`, () => pageOk(`/store/${p.slug}`))
  }

  await check('결제 화면과 결제창 설정', async () => {
    const html = await pageOk(`/checkout?slug=${products[0]?.slug || ''}`)
    const scripts = [...new Set(html.match(/\/_next\/static\/[^"\\ ]+?\.js/g) || [])]
    const page = scripts.find((s) => s.includes('/checkout/page-'))
    expect(page, '결제 화면 스크립트를 찾지 못함')
    const js = await pageOk(page)
    expect(/store-[0-9a-f-]{36}/.test(js), '결제 상점 ID 누락')
    expect(/channel-key-[0-9a-f-]{36}/.test(js), '결제 채널 키 누락')
  })

  await check('로그인 상태 확인 API', async () => {
    const res = await req('/api/users/me')
    expect(res.status === 200, `응답 ${res.status}`)
  })

  await check('로그인 API', async () => {
    const res = await postJson('/api/users/login', {
      email: 'monitor-not-exist@ainolza.kr',
      password: 'not-a-real-password',
    })
    expect(res.status === 401, `응답 ${res.status} (정상은 401)`)
  })

  await check('주문 API', async () => {
    const res = await postJson('/api/payments', {
      productName: 'monitor',
      productSlug: 'monitor-not-exist',
      productType: 'class',
      amount: 1,
      buyerName: 'monitor',
      buyerEmail: 'monitor@ainolza.kr',
    })
    expect(res.status === 400, `응답 ${res.status} (정상은 400)`)
  })

  await check('결제 검증 API', async () => {
    const res = await postJson('/api/payments/verify', {})
    expect(res.status === 400, `응답 ${res.status} (정상은 400)`)
  })

  await check('결제 웹훅 수신 주소', async () => {
    const res = await postJson('/api/payments/webhook', {})
    expect(res.status === 400, `응답 ${res.status} (정상은 400)`)
  })

  for (const [provider, host] of [
    ['naver', 'nid.naver.com'],
    ['google', 'accounts.google.com'],
  ]) {
    await check(`${provider === 'naver' ? '네이버' : '구글'} 로그인 연결`, async () => {
      const res = await req(`/api/auth/${provider}`, { redirect: 'manual' })
      expect([302, 307].includes(res.status), `응답 ${res.status}`)
      const target = new URL(res.headers.get('location') || '', BASE)
      expect(target.host === host, `이동 주소가 ${target.host}`)
      expect(
        target.searchParams.get('redirect_uri') === `${BASE}/api/auth/${provider}/callback`,
        '돌아올 주소(redirect_uri)가 다름',
      )
      const page = await req(target.href)
      expect(page.status === 200, `로그인 화면 응답 ${page.status}`)
      expect(!page.url.includes('/error'), '로그인 제공사가 오류 화면을 반환')
    })
  }
}

async function serverChecks() {
  try {
    expect(KEY, 'GitHub Secret CRON_KEY 미설정')
    const res = await req('/api/monitor/check', {
      method: 'POST',
      headers: { 'x-cron-key': KEY },
      signal: AbortSignal.timeout(120000),
    })
    expect(res.status === 200, `점검 API 응답 ${res.status}`)
    const data = await res.json()
    expect(Array.isArray(data.results) && data.results.length > 0, '점검 결과가 비어 있음')
    results.push(...data.results)
  } catch (e) {
    results.push({ name: '서버 내부 점검', level: 'fail', detail: String(e.message).slice(0, 300) })
  }
}

async function sendAlert(items, test = false) {
  const res = await postJson(
    '/api/monitor/alert',
    { items, runUrl: RUN_URL, test },
    { 'x-cron-key': KEY },
  )
  expect(res.status === 200, `알림 API 응답 ${res.status}`)
}

if (testMail) {
  await sendAlert([{ name: '메일 수신 시험', level: 'ok', detail: '이 메일이 보이면 알림이 정상입니다.' }], true)
  console.log('시험 메일 발송 요청 완료')
} else {
  await publicChecks()
  if (!publicOnly) await serverChecks()

  for (const r of results) {
    const mark = { ok: '정상', warn: '주의', fail: '오류' }[r.level]
    console.log(`[${mark}] ${r.name}${r.detail ? ` - ${r.detail}` : ''}`)
  }

  const problems = results.filter((r) => r.level !== 'ok')
  const failed = problems.filter((r) => r.level === 'fail').length
  console.log(`\n총 ${results.length}개 항목, 오류 ${failed}, 주의 ${problems.length - failed}`)

  if (problems.length > 0 && !publicOnly) {
    try {
      await sendAlert(problems)
      console.log('관리자 메일 발송 요청 완료')
    } catch (e) {
      console.log(`관리자 메일 발송 실패: ${e.message}`)
      process.exitCode = 1
    }
  }
  if (failed > 0) process.exitCode = 1
}
