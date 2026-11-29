import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getDday, PRODUCTS } from '@/lib/products'
import { getProductForStore } from '@/lib/products-db'
import { ProductFaqList } from '@/components/store/product-faq-list'
import { LeadMagnetLink } from '@/components/store/lead-magnet-link'
import { ReviewSection } from '@/components/store/review-section'
import { V3Header } from '@/components/landing/v3-header'
import { PriceStageCountdown } from '@/components/store/price-stage-countdown'
import { PrimaryButtonCard, KakaoButton, OutlineButton } from '@/components/design-system/buttons'
import { ReferralTracker } from '@/components/referrals/referral-tracker'
import { ViewItemTracker } from '@/components/store/view-item-tracker'
import { CUSTOM_DETAIL_COMPONENTS } from '@/components/store/custom-detail-registry'
import { cashEventDdayLabel, CASH_EVENT_PRICES } from '@/lib/cash-discount'

export const dynamic = 'force-dynamic'

function formatPrice(p: number): string {
  return p.toLocaleString('ko-KR') + '원'
}

/**
 * 액션 URL을 결제 페이지(/checkout)로 변환.
 * - enroll 경로 → /checkout?slug=... 으로 자동 변경 (PortOne 결제 연동 후)
 * - 외부 링크 / 다른 내부 경로는 그대로
 * - waitlistMode면 모든 결제 액션을 /waitlist/[slug] 로 강제 치환
 */
function withSlug(url: string, slug: string, waitlistMode = false): string {
  if (!url) return url
  // 외부 링크는 그대로 (오프라인/외부 신청 폼 등은 waitlist와 별개)
  if (/^https?:/.test(url)) return url
  // 대기 신청 모드: 결제 관련 경로는 모두 대기 폼으로
  if (waitlistMode && (url.includes('/enroll') || url.includes('/checkout'))) {
    return `/waitlist/${encodeURIComponent(slug)}`
  }
  // enroll 경로 → /checkout 경로로 변경 (PortOne 결제 연동 완료)
  if (url.includes('/enroll')) {
    return `/checkout?slug=${encodeURIComponent(slug)}`
  }
  // /checkout 경로면 slug 자동 추가
  if (url.includes('/checkout')) {
    if (url.includes('slug=')) return url
    const sep = url.includes('?') ? '&' : '?'
    return `${url}${sep}slug=${encodeURIComponent(slug)}`
  }
  return url
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const product = await getProductForStore(slug)
  if (!product) return { title: '상품을 찾을 수 없습니다' }
  return {
    title: `${product.title} | AI놀자`,
    description: product.shortDescription || product.subtitle || product.title,
  }
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const product = await getProductForStore(slug)
  if (!product || product.hidden) return notFound()

  const ext = product.imageExt || 'png'
  // DB 업로드 이미지가 있으면 우선, 없으면 파일 폴백
  const detailImages: string[] = product._dbDetailUrls && product._dbDetailUrls.length > 0
    ? product._dbDetailUrls
    : Array.from({ length: product.detailImageCount ?? 1 }, (_, i) =>
        `/store/${product.slug}/detail-${i + 1}.${ext}`,
      )
  const thumbnailUrl = product._dbThumbnailUrl || `/store/${product.slug}/thumbnail.${ext}`
  const dday = getDday(product.discountUntil)

  // SEO JSON-LD
  const seoType = product.seo?.type || 'Product'
  const jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': seoType,
    name: product.title,
    description: product.shortDescription || product.subtitle,
  }
  if (product.seo?.author) {
    jsonLd.author = { '@type': 'Person', name: product.seo.author }
  }
  if (product.price) {
    jsonLd.offers = {
      '@type': 'Offer',
      price: product.price,
      priceCurrency: 'KRW',
    }
  }

  return (
    <div className="min-h-screen bg-white">
      <V3Header />
      <ReferralTracker />
      <ViewItemTracker
        productSlug={product.slug}
        productName={product.title}
        price={product.price}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* 헤더 — 좌측 썸네일 큰 이미지 + 우측 정보 */}
      <section className="pt-32 md:pt-40 pb-16 px-6">
        <div className="max-w-[1200px] mx-auto">
          <Link
            href="/store"
            className="text-base md:text-lg text-ink hover:text-brand transition-colors mb-8 inline-block cursor-pointer font-bold"
          >
            ← 강의/책 목록
          </Link>

          <div className="grid md:grid-cols-2 gap-12 mt-4">
            {/* 좌측 — 썸네일 + 통계 박스 */}
            <div>
              <div className="relative aspect-square rounded-3xl overflow-hidden bg-surface border-2 border-line flex items-center justify-center p-8">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={thumbnailUrl}
                  alt={product.title}
                  className="max-w-full max-h-full object-contain"
                />
                {dday !== null && (
                  <div className="absolute top-5 right-5 px-4 py-2 rounded-xl bg-brand text-white text-base font-extrabold shadow-lg">
                    D-{dday}
                  </div>
                )}
              </div>
            </div>

            {/* 정보 영역 */}
            <div className="flex flex-col justify-start">
              <p className="text-brand text-xs md:text-sm font-bold mb-3 tracking-[0.18em] uppercase">
                {product.category}
              </p>
              <h1 className="text-2xl md:text-[33px] font-extrabold text-ink leading-[1.2] mb-4 whitespace-pre-line tracking-tight">
                {product.title}
              </h1>
              {product.slug === 'vibe-coding-101-vod' && (
                <p className="text-brand text-lg md:text-xl font-extrabold mb-4 leading-snug">
                  3년의 시행착오, 이 강의 하나로 줄여드립니다.
                </p>
              )}
              {product.subtitle && (
                <p className="text-ink text-base md:text-lg mb-1.5 font-semibold">
                  {product.subtitle}
                </p>
              )}
              {product.shortDescription && (
                <p className="text-sub text-sm mb-7 font-medium">{product.shortDescription}</p>
              )}

              {/* 가격 */}
              {product.priceLabel ? (
                <div className="mb-6">
                  <p className="text-2xl md:text-3xl text-brand font-extrabold">
                    {product.priceLabel}
                  </p>
                </div>
              ) : product.price ? (
                <div className="mb-6 p-5 rounded-2xl border border-line bg-white">
                  {/* 단계 라벨 + 할인율 */}
                  {(product._dbStageLabel || (product.originalPrice && product.originalPrice > product.price)) && (
                    <div className="flex items-center gap-2 mb-3">
                      {product._dbStageLabel && (
                        <span
                          className="inline-flex px-3 py-1 rounded-full bg-white text-red-600 text-[13px] font-extrabold"
                          style={{
                            border: '1px solid #FCA5A5',
                            borderTopColor: '#DC2626',
                            borderTopWidth: '1.5px',
                          }}
                        >
                          {product._dbStageLabel}
                        </span>
                      )}
                      {product.originalPrice && product.originalPrice > product.price && (
                        <span className="text-ink text-base font-semibold">
                          {Math.round((1 - product.price / product.originalPrice) * 100)}% 할인
                        </span>
                      )}
                    </div>
                  )}
                  {/* 큰 가격 + 정가 strike */}
                  <div className="flex items-baseline gap-3 flex-wrap">
                    <p className="text-4xl md:text-[44px] text-ink font-extrabold tracking-tight">
                      {formatPrice(product.price)}
                    </p>
                    {product.originalPrice && product.originalPrice > product.price && (
                      <p className="text-lg md:text-xl text-hint line-through font-semibold">
                        {formatPrice(product.originalPrice)}
                      </p>
                    )}
                  </div>
                  {/* 다음 인상 카운트다운 */}
                  {product._dbNextChange && (
                    <div className="mt-4">
                      <PriceStageCountdown
                        nextStartAt={product._dbNextChange.startAt}
                        nextPrice={product._dbNextChange.price}
                        nextLabel={product._dbNextChange.label}
                        currentLabel={product._dbStageLabel}
                        variant="full"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <p className="mb-6 text-base text-sub">가격 정보 준비 중</p>
              )}

              {/* VOD 런칭 현금 할인 — 이벤트가를 주인공으로 (마감 후 자동 숨김) */}
              {product.slug === 'vibe-coding-101-vod' && cashEventDdayLabel() && CASH_EVENT_PRICES[product.slug] && (
                <div className="mb-4 p-5 rounded-2xl bg-dark text-white">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-white/70 text-xs font-bold mb-1.5 tracking-wide">
                        VOD 런칭 기념 현금 할인 · 7월 31일 마감
                      </p>
                      <div className="flex items-baseline gap-2.5 flex-wrap">
                        {product.price && (
                          <span className="text-white/40 text-base line-through">
                            {formatPrice(product.price)}
                          </span>
                        )}
                        <span className="text-3xl md:text-4xl font-extrabold">
                          {formatPrice(CASH_EVENT_PRICES[product.slug])}
                        </span>
                      </div>
                      <p className="text-white/60 text-xs mt-1.5">계좌이체 · 무통장 입금 결제 시</p>
                    </div>
                    <span className="shrink-0 px-3.5 py-1.5 rounded-full bg-brand text-white text-base md:text-lg font-extrabold">
                      {cashEventDdayLabel()}
                    </span>
                  </div>
                </div>
              )}

              {/* 상품 유형별 안내 박스 — 무채색 톤으로 통일 */}
              {product.type === 'class' && (
                <div className="mb-4 px-4 py-3 rounded-xl bg-surface border border-line">
                  <p className="text-ink text-xs font-extrabold mb-1">서비스 제공기간</p>
                  <p className="text-sub text-xs leading-relaxed">
                    결제일로부터 <strong className="text-ink">100일</strong>간 수강 가능 · 예: 1월 1일 결제 → 4월 11일까지
                  </p>
                </div>
              )}
              {product.type === 'ebook' && (
                <div className="mb-4 px-4 py-3 rounded-xl bg-surface border border-line">
                  <p className="text-ink text-xs font-extrabold mb-1">즉시 다운로드</p>
                  <p className="text-sub text-xs leading-relaxed">
                    결제 완료 즉시 마이페이지에서 PDF 다운로드 가능. 저작권 보호를 위해 무단 복제·배포는 금지됩니다.
                  </p>
                </div>
              )}
              {product.type === 'book' && (
                <div className="mb-4 px-4 py-3 rounded-xl bg-surface border border-line">
                  <p className="text-ink text-xs font-extrabold mb-1">배송 안내</p>
                  <p className="text-sub text-xs leading-relaxed">
                    결제 후 <strong className="text-ink">2~3 영업일 이내</strong> 발송 (도서·산간 지역은 1~2일 추가 소요)
                  </p>
                </div>
              )}
              {product.type === 'bundle' && (
                <div className="mb-4 px-4 py-3 rounded-xl bg-surface border border-line">
                  <p className="text-ink text-xs font-extrabold mb-1">번들 구성 안내</p>
                  <p className="text-sub text-xs leading-relaxed">
                    강의는 결제일로부터 <strong className="text-ink">100일간 수강</strong>, 전자책은 즉시 다운로드 가능합니다.
                  </p>
                </div>
              )}

              {/* 액션 버튼들 — 디자인 시스템 컴포넌트 사용 */}
              <div className="space-y-3">
                {product.actions.map((a, i) => {
                  const finalUrl = withSlug(a.url, product.slug, !!product._dbWaitlistMode)
                  const label = `${a.label}${a.primary ? ' →' : ''}`
                  return a.primary ? (
                    <PrimaryButtonCard key={i} href={finalUrl} external={!!a.external}>
                      {label}
                    </PrimaryButtonCard>
                  ) : (
                    <OutlineButton key={i} href={finalUrl} external={!!a.external}>
                      {label}
                    </OutlineButton>
                  )
                })}

                {/* VOD 런칭 기념 이벤트 버튼 — 클릭 시 계좌이체가 선택된 결제 페이지로 이동.
                    7/31 마감 지나면 자동 숨김 */}
                {product.slug === 'vibe-coding-101-vod' && cashEventDdayLabel() && CASH_EVENT_PRICES[product.slug] && (
                  <Link
                    href={`/checkout?slug=${encodeURIComponent(product.slug)}&pay=transfer`}
                    className="block w-full text-center px-6 py-5 bg-brand text-white font-extrabold text-lg rounded-xl hover:bg-brand-dark hover:-translate-y-0.5 transition-all shadow-[0_8px_24px_rgba(212,117,110,0.45)]"
                  >
                    할인가 {formatPrice(CASH_EVENT_PRICES[product.slug])}에 수강 신청 →
                  </Link>
                )}

                <KakaoButton href="https://open.kakao.com/o/s7kkWTfh">
                  카카오톡으로 문의하기
                </KakaoButton>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 무료 리드마그넷 텍스트 링크 — 카카오톡 문의와 강사 인사말 영상 사이 */}
      {product.slug === 'vibe-coding-101-vod' && (
        <div className="px-6 py-8 text-center">
          <LeadMagnetLink
            href="https://docs.google.com/forms/d/e/1FAIpQLSftlaQSwbFl1Xyy12eFLBHNmFgkpmBUB9TFHEPrLXEfxXcFUg/viewform?usp=header"
            source="vibe-coding-101-detail"
            adsSendTo="AW-17032214512/vQipCOCisNgcEPDvy7k_"
            className="text-ink font-bold text-lg md:text-xl underline underline-offset-4 hover:text-brand transition-colors"
          >
            아직 망설여지신다면 → 실패를 수익으로 바꾼 비밀 노트 3편 무료로 읽어보기
          </LeadMagnetLink>
        </div>
      )}

      {/* 강사 인사말 영상 — 상세 본문 시작 전 */}
      {product.slug === 'vibe-coding-101-vod' && (
        <section className="pt-2 pb-10 px-6">
          <div className="max-w-[900px] mx-auto">
            <p className="text-center text-brand text-sm md:text-base font-bold mb-4 tracking-wide">
              강사 인사말
            </p>
            <div
              className="relative w-full overflow-hidden rounded-2xl bg-black shadow-[0_8px_40px_rgba(0,0,0,0.12)]"
              style={{ paddingTop: '56.25%' }}
            >
              <iframe
                src="https://www.youtube.com/embed/nBRjdrqw-OQ?rel=0&playsinline=1"
                frameBorder="0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                title="AI놀자 강사 인사말"
                className="absolute inset-0 w-full h-full"
              />
            </div>
          </div>
        </section>
      )}

      {/* 커스텀 상세 본문 — 상품별로 코드 이식된 디자인이 있으면 표준 이미지 나열 대신 렌더링.
          등록: src/components/store/custom-detail-registry.tsx */}
      {(() => {
        const CustomDetail = CUSTOM_DETAIL_COMPONENTS[product.slug]
        return CustomDetail ? <CustomDetail /> : null
      })()}

      {/* 상세 이미지 — public/store/{slug}/detail-1~N.{ext}
          커스텀 상세 본문이 있는 상품은 제외 */}
      {!CUSTOM_DETAIL_COMPONENTS[product.slug] && detailImages.length > 0 && (
        <section className="py-10 px-6">
          <div className="max-w-[900px] mx-auto flex flex-col gap-4">
            {detailImages.map((src, i) => (
              <div
                key={src}
                className="w-full rounded-2xl overflow-hidden border border-line"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt={`${product.title} 상세 ${i + 1}`}
                  className="w-full h-auto block"
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 수강생 후기 */}
      {product._dbId && (
        <ReviewSection productSlug={product.slug} productId={Number(product._dbId)} />
      )}

      {/* 상품별 FAQ */}
      {product._dbFaq && product._dbFaq.length > 0 && (
        <section className="py-20 px-6 bg-surface border-t border-line">
          <div className="max-w-[900px] mx-auto">
            <div className="text-center mb-12">
              <p className="text-brand text-sm md:text-base font-bold mb-3 tracking-wide">
                자주 묻는 질문
              </p>
              <h2 className="text-3xl md:text-4xl font-extrabold leading-tight">FAQ</h2>
              <p className="text-body mt-3 text-base">
                이 강의에 대해 궁금한 점을 정리했습니다.
              </p>
            </div>
            <ProductFaqList items={product._dbFaq} />
          </div>
        </section>
      )}

      {/* 하단 다시 한 번 액션 버튼 — 동일 디자인 시스템 적용 */}
      <section className="py-16 px-6 border-t border-line">
        <div className="max-w-[600px] mx-auto space-y-3">
          <p className="text-center text-body mb-6 text-base md:text-lg">
            궁금한 점이 있으시면 카카오톡으로 편하게 문의주세요.
          </p>
          {product.actions.map((a, i) => {
            const finalUrl = withSlug(a.url, product.slug)
            const label = `${a.label}${a.primary ? ' →' : ''}`
            return a.primary ? (
              <PrimaryButtonCard key={i} href={finalUrl} external={!!a.external}>
                {label}
              </PrimaryButtonCard>
            ) : (
              <OutlineButton key={i} href={finalUrl} external={!!a.external}>
                {label}
              </OutlineButton>
            )
          })}

          <KakaoButton href="https://open.kakao.com/o/s7kkWTfh">
            카카오톡으로 문의하기
          </KakaoButton>
        </div>
      </section>
    </div>
  )
}

// 정적 빌드 시 미리 알려진 slug 노출
export function generateStaticParams() {
  return PRODUCTS.map((p) => ({ slug: p.slug }))
}
