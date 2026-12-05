/**
 * 'AI 비서' 목록(/agents) 데이터.
 * 원본 JSON을 서버에서 가져와 5분간 메모리에 보관한다.
 * (open-next 증분 캐시를 설정하지 않아 fetch의 revalidate에 의존하지 않음)
 * 실패하면 null — 화면에서 "잠시 뒤 다시" 안내. 실패 결과는 보관하지 않는다.
 */
const SOURCE = 'https://proto-ainolza-agents.pages.dev/agents.json'
const TTL = 5 * 60_000

export type Agent = {
  id: string
  name: string
  tagline: string
  for: string
  does: string[]
  category: string
  price: string
  status: 'live' | 'soon'
  url: string
  /** 이름·주소가 채워진 Claude 연결 창 주소 */
  install: string
}

let cache: { at: number; agents: Agent[] } | null = null

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const httpsOnly = (v: unknown) => (str(v).startsWith('https://') ? str(v) : '')

function toAgent(raw: any): Agent | null {
  if (!raw || !str(raw.id) || !str(raw.name)) return null
  const url = httpsOnly(raw.url)
  const install = httpsOnly(raw.install)
  return {
    id: str(raw.id),
    name: str(raw.name),
    tagline: str(raw.tagline),
    for: str(raw.for),
    does: Array.isArray(raw.does) ? raw.does.filter((d: unknown) => typeof d === 'string').slice(0, 3) : [],
    category: str(raw.category),
    price: str(raw.price),
    // 이동할 주소가 없으면 설치 버튼을 만들 수 없으므로 '준비 중'으로 처리
    status: raw.status === 'live' && (install || url) ? 'live' : 'soon',
    url,
    install,
  }
}

export async function getAgents(): Promise<Agent[] | null> {
  if (cache && Date.now() - cache.at < TTL) return cache.agents
  try {
    const res = await fetch(SOURCE, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data: any = await res.json()
    if (!Array.isArray(data?.agents)) throw new Error('agents 배열 없음')
    const agents = (data.agents as unknown[]).map(toAgent).filter((a): a is Agent => a !== null)
    cache = { at: Date.now(), agents }
    return agents
  } catch (e) {
    console.error('[agents]', (e as Error).message)
    return null
  }
}
