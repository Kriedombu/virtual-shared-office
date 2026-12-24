// web 셸 — AdminFrame(와이어프레임 판정 1 · D-033 — 왼쪽 사이드 + 얇은 상단 바 · 바닥글 없음 · 패키지 예제 admin-frame.tsx)
// ① 사이드(이름 · 메뉴 셋 · 아래 사람 행 — 이름 · 역할 · 로그아웃) → ② 상단 바(접기 · 지금 위치 · 모드 메뉴) → ③ 본문. 좁으면 사이드가 드로어
// 「함께 쓰는 데모」 안내는 밴드가 아니라 화면마다 페이지 머리의 배지 + 「데모 안내」 단추 → 둘러보기(DemoPage.tsx · Tour.tsx — W1-11 · W1-52 · D-077 · 화면을 옮겨도 이어지게 셸에 하나 · 역할은 AccountContext)
// 지금 위치는 NavLocation이 이 앱의 주소를 넘긴다(Vite SPA — Next가 아님)
import { AdminFrame, NavLocation, type SideNavGroup } from "kriedombu-ui"
import { CalendarDays, Gauge, Map as MapIcon } from "lucide-react"
import type { ReactNode } from "react"
import { messages } from "../messages.ts"
import { paths, usePathname } from "../router.ts"
import type { SessionAccount } from "../session.ts"
import { AccountContext } from "./account.ts"
import type { Prepare } from "./prep.ts"
import { TourProvider } from "./Tour.tsx"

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
  prepare,
  children,
}: {
  readonly account: SessionAccount
  readonly onSignOut: () => void
  /** 데모 안내 단계 준비(prep.ts — 실시간 연결이 선 뒤에만) */
  readonly prepare?: Prepare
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
          <TourProvider prepare={prepare}>{children}</TourProvider>
        </AccountContext.Provider>
      </AdminFrame>
    </NavLocation>
  )
}
