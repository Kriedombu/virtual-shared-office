// 「함께 쓰는 데모」 안내(W1-11 · D-037) + 데모 안내 둘러보기(W1-52 · D-077 — 스포트라이트 투어)
// 화면마다 페이지 머리(OverviewPage header): 제목 옆 배지 「함께 쓰는 데모」(늘 보임) + 보조 단추 「데모 안내」 → 둘러보기(Tour.tsx — 셸에 하나)
//   둘러보기 = 첫 안내(함께 쓰는 공간 글 · 시나리오 셋 · 되돌리는 법) → 시나리오 줄마다 그 화면의 볼 곳을 밝히고 옆에 설명 · 판정 표 링크 · 「다 봄」은 두지 않는다(D-065)
// W-1(first): 첫 방문에만 둘러보기가 저절로 한 번 열림 · 닫으면 이 브라우저에 기억(localStorage — 앞 Drawer · 카드의 키 · 값 그대로)
// W-2 · W-3: 닫힌 채(단추로 엶)
// 보조 단추가 하나라 좁은 폭에서도 「더보기」로 접히지 않는다(kriedombu-ui v0.10.1 · 장부 K-6)
// W-1 · W-2 · W-3이 이 부품 하나로 머리를 그린다 — 숨은 머리(isHidden — 인증 거절)는 앞 카드도 없던 갈래라 배지 · 단추를 넣지 않는다
import {
  OverviewPage,
  type PageAction,
  type PageHeader,
  type PageHeadSlots,
  type PageWidth,
  type StatusTone,
} from "kriedombu-ui"
import { useEffect, type ReactNode } from "react"
import { messages } from "../messages.ts"
import { readClosed, useTour } from "./Tour.tsx"

export { DEMO_CARD_KEY } from "./Tour.tsx"

const s = messages.shell

/** 머리 배지의 tone — W-1 · W-2 · W-3 같은 값(상태가 아니라 안내 — info) */
export const DEMO_BADGE_TONE: StatusTone = "info"

export type DemoPageProps = {
  /** W-1(첫 화면)만 true — 첫 방문에 둘러보기가 저절로 한 번 열림 */
  readonly first?: boolean
  readonly width?: PageWidth
  readonly header: PageHeader
  readonly notice?: ReactNode
  readonly loading?: PageHeadSlots["loading"]
  readonly primaryAction?: PageAction
  readonly children: ReactNode
}

/** OverviewPage + 머리 배지 · 「데모 안내」 단추(W1-11) — W-1 · W-2 · W-3이 같이 쓴다 */
export function DemoPage({
  first = false,
  header,
  children,
  ...page
}: DemoPageProps) {
  const tour = useTour()
  const hidden = header.isHidden === true
  // W-1 첫 방문 — 한 번 저절로(닫으면 기억 · 둘러보는 중에 W-1로 돌아와도 다시 시작하지 않음)
  useEffect(() => {
    if (!first || hidden || tour === undefined || tour.isOpen) return
    if (!readClosed()) tour.start()
    // 처음 그려질 때만 — tour.isOpen이 바뀔 때 다시 열지 않음
  }, [])

  if (hidden || tour === undefined)
    return (
      <OverviewPage {...page} header={header}>
        {children}
      </OverviewPage>
    )
  return (
    <OverviewPage
      {...page}
      header={{
        ...header,
        badge: { tone: DEMO_BADGE_TONE, label: s.sharedDemo.badge },
      }}
      secondaryActions={[
        {
          label: s.sharedDemo.open,
          onPress: () => tour.start(),
          "data-part": "demo-guide-open",
        },
      ]}
    >
      {children}
    </OverviewPage>
  )
}
