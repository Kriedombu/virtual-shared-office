// 「함께 쓰는 데모」 머리 배지 + 「데모 안내」 단추(사용자 웹 DemoPage와 같은 꼴 · D-083) — 템플릿마다(OverviewPage · ListPage · ListDetailPage · FormPage) 같은 두 칸을 얹는다
// - 머리(header)에 배지 · 보조 액션 맨 앞에 「데모 안내」 → 둘러보기(Tour.tsx — 셸에 하나)
// - 들어올 때 저절로 여는 것은 셸의 TourProvider가 한다(어느 화면으로 들어와도 — 오늘 하루 보지 않기 · D-092)
// - 숨은 머리(isHidden — 인증 거절)에는 넣지 않는다 · 「함께 쓰는 데모」 Alert(AD-7)는 notice 자리에 그대로 둔다(판정 표 10 승인 줄 — 협업 요청에 겹침 판정을 올림)
import type { PageHeader, SecondaryAction, StatusTone } from "kriedombu-ui"
import { messages } from "../messages.ts"
import { useTour } from "./Tour.tsx"

const sd = messages.sharedDemo

/** 머리 배지의 tone — 상태가 아니라 안내(info · 사용자 웹과 같은 값) */
export const DEMO_BADGE_TONE: StatusTone = "info"

export type DemoHead = <H extends Omit<PageHeader, "band">>(
  header: H,
  more?: readonly SecondaryAction[]
) => {
  readonly header: H
  readonly secondaryActions: SecondaryAction[] | undefined
}

/**
 * 화면 맨 위(이른 return 앞)에서 부른다 — 머리 · 보조 액션에 배지 · 「데모 안내」를 얹는 함수를 돌려준다. more는 화면 자기 보조 액션(「데모 안내」 뒤).
 */
export function useDemoHead(): DemoHead {
  const tour = useTour()
  return (header, more = []) => {
    if (header.isHidden === true || tour === undefined)
      return {
        header,
        secondaryActions: more.length === 0 ? undefined : [...more],
      }
    return {
      header: { ...header, badge: { tone: DEMO_BADGE_TONE, label: sd.badge } },
      secondaryActions: [
        {
          label: sd.open,
          onPress: () => tour.start(),
          "data-part": "demo-guide-open",
        },
        ...more,
      ],
    }
  }
}
