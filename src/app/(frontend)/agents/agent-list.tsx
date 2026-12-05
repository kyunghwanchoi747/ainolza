'use client'

import { useState } from 'react'
import { PrimaryButtonCard } from '@/components/design-system/buttons'
import type { Agent } from '@/lib/agents'

const ALL = '전체'

export function AgentList({ agents }: { agents: Agent[] }) {
  const [category, setCategory] = useState(ALL)
  const categories = [ALL, ...new Set(agents.map((a) => a.category).filter(Boolean))]
  const list = agents.filter((a) => category === ALL || a.category === category)

  return (
    <>
      <div className="mt-8 flex flex-wrap gap-2">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={c === category}
            onClick={() => setCategory(c)}
            className={`rounded-full border px-4 py-2 text-[15px] cursor-pointer transition-colors ${
              c === category ? 'border-ink bg-ink text-white font-semibold' : 'border-line text-ink hover:border-ink'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {list.length === 0 && <p className="mt-10 text-sub">아직 등록된 비서가 없습니다.</p>}

      <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((a) => (
          <li key={a.id} className="flex flex-col rounded-2xl border border-line bg-white p-6 break-keep">
            <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
              <span className="rounded-md bg-brand-light px-2 py-1 text-brand-dark">{a.price}</span>
              <span className={`rounded-md border border-line px-2 py-1 ${a.status === 'live' ? 'text-ink' : 'text-sub'}`}>
                {a.status === 'live' ? '지금 사용 가능' : '곧 나와요'}
              </span>
              <span className="ml-auto text-sub">{a.category}</span>
            </div>
            <h2 className="mt-4 text-xl font-extrabold tracking-tight text-ink">{a.name}</h2>
            <p className="mt-1 text-[15px] text-sub">{a.tagline}</p>
            <ul className="mt-4 list-disc space-y-1.5 border-t border-line pt-4 pl-5 text-[15px] text-body">
              {a.does.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
            <p className="mt-4 mb-5 text-[14px] text-sub">이런 분께: {a.for}</p>
            <div className="mt-auto">
              {a.status === 'live' ? (
                <>
                  {a.install && <PrimaryButtonCard href={a.install}>내 Claude에 연결하기</PrimaryButtonCard>}
                  {a.url && (
                    <a href={a.url} className="mt-3 block text-center text-[14px] text-sub underline underline-offset-4 hover:text-ink">
                      자세히 보기 · 연결이 안 될 때
                    </a>
                  )}
                </>
              ) : (
                <span className="block w-full rounded-2xl bg-line/50 py-5 text-center text-lg md:text-xl font-extrabold text-sub cursor-default">
                  준비 중
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-6 text-[14px] text-sub break-keep">
        PC나 휴대폰의 인터넷 창(크롬 등)에서 누르세요. 휴대폰 Claude 앱 안에서는 연결 추가가 안 될 수 있습니다.
      </p>
    </>
  )
}
