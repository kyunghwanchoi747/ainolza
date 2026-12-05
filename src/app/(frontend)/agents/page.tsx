import type { Metadata } from 'next'
import { getAgents } from '@/lib/agents'
import { AgentList } from './agent-list'

export const dynamic = 'force-dynamic'

const TITLE = '사장님을 위한 AI 비서 모음 | AI놀자'
const DESCRIPTION =
  '소상공인·1인 사장님을 위한 AI 비서를 한곳에서 골라 쓰세요. 지원사업 찾기, 노쇼 막기, 세금 달력 비서를 모았습니다.'

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: 'https://ainolza.kr/agents' },
  openGraph: {
    type: 'website',
    locale: 'ko_KR',
    siteName: 'AI놀자',
    url: 'https://ainolza.kr/agents',
    title: TITLE,
    description: DESCRIPTION,
  },
}

export default async function AgentsPage() {
  const agents = await getAgents()

  return (
    <div className="max-w-[1200px] mx-auto px-4 py-12 md:py-16">
      <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-ink break-keep">
        사장님을 위한 AI 비서 모음
      </h1>
      <p className="mt-3 text-base md:text-lg text-sub break-keep">필요한 비서를 골라 바로 써 보세요.</p>

      {agents ? (
        <AgentList agents={agents} />
      ) : (
        <p className="mt-10 border-t border-b border-line py-10 text-center text-ink">
          비서 목록을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.
        </p>
      )}
    </div>
  )
}
