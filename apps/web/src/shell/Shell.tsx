// web 셸 — SiteFrame(화면 정리 2-0 · 패키지 예제 site-frame.tsx)
// ① 위 밴드 top(함께 쓰는 데모 — 좁으면 shortText · ui sharedDemoTop · U-9) → ② 헤더(로고 · 메뉴 셋 · 모드 버튼 · 계정 메뉴) → ③ 본문 → ④ 푸터(글 행)
// 지금 위치는 NavLocation이 이 앱의 주소를 넘긴다(Vite SPA — Next가 아님)
import { sharedDemoTop } from "@vso/ui"
import { NavLocation, SiteFrame } from "kriedombu-ui"
import type { ReactNode } from "react"
import { messages } from "../messages.ts"
import { paths, usePathname } from "../router.ts"
import type { SessionAccount } from "../session.ts"

const s = messages.shell

const NAV = [
  { href: paths.dashboard, label: s.nav.dashboard },
  { href: paths.control, label: s.nav.control },
  { href: paths.rooms, label: s.nav.rooms },
]

export function Shell({
  account,
  onSignOut,
  children,
}: {
  readonly account: SessionAccount
  readonly onSignOut: () => void
  readonly children: ReactNode
}) {
  const pathname = usePathname()
  return (
    <NavLocation value={{ pathname }}>
      <SiteFrame
        brand={{ name: messages.appName, href: paths.dashboard }}
        nav={NAV}
        navTitle={s.navTitle}
        account={{
          name: s.account(account.name, s.roles[account.role]),
          description: s.roles[account.role],
          items: [[{ label: s.logout, onPress: onSignOut }]],
        }}
        top={sharedDemoTop(s.sharedDemo)}
        footer={{ lines: s.footer }}
        data-role={account.role}
      >
        {children}
      </SiteFrame>
    </NavLocation>
  )
}
