// web 셸 — AdminFrame(와이어프레임 판정 1 · D-033 — 왼쪽 사이드 + 얇은 상단 바 · 바닥글 없음 · 패키지 예제 admin-frame.tsx)
// ① 사이드(이름 · 메뉴 셋 · 아래 사람 행 — 이름 · 역할 · 로그아웃) → ② 상단 바(접기 · 지금 위치 · 모드 메뉴) → ③ 본문. 좁으면 사이드가 드로어
// 「함께 쓰는 데모」 안내는 밴드가 아니라 화면마다 페이지 머리의 배지 + 「데모 안내」 단추 → 서랍(DemoPage.tsx — W1-11 · D-037 · 시나리오 안내 W1-52가 그 안 · 역할은 AccountContext)
// 지금 위치는 NavLocation이 이 앱의 주소를 넘긴다(Vite SPA — Next가 아님)
import { AdminFrame, NavLocation, type SideNavGroup } from "kriedombu-ui"
import { CalendarDays, Gauge, Map as MapIcon } from "lucide-react"
import type { ReactNode } from "react"
import { messages } from "../messages.ts"
import { paths, usePathname } from "../router.ts"
import type { SessionAccount } from "../session.ts"
import { AccountContext } from "./account.ts"

const s = messages.shell

const NAV: readonly SideNavGroup[] = [
  {
    title: s.navGroup,
    items: [
      { href: paths.dashboard, label: s.nav.dashboard, icon: <Gauge /> },
      { href: paths.control, label: s.nav.control, icon: <MapIcon /> },
      { href: paths.rooms, label: s.nav.rooms, icon: <CalendarDays /> },
    ],
  },
]

const CRUMB: Readonly<Record<string, string>> = {
  [paths.dashboard]: s.nav.dashboard,
  [paths.control]: s.nav.control,
  [paths.rooms]: s.nav.rooms,
}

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
      <AdminFrame
        brand={{ name: s.navTitle }}
        nav={NAV}
        user={{
          name: account.name,
          description: s.roles[account.role],
          items: [[{ label: s.logout, onPress: onSignOut }]],
        }}
        crumbs={[{ label: CRUMB[pathname] ?? s.nav.dashboard }]}
        defaultIsRail={false}
        data-role={account.role}
      >
        <AccountContext.Provider value={account}>
          {children}
        </AccountContext.Provider>
      </AdminFrame>
    </NavLocation>
  )
}
