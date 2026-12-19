// admin 셸 — AdminFrame(화면 정리 2-0 admin · 패키지 예제 admin-frame.tsx · web `shell/Shell.tsx` 꼴)
// ① 사이드(이름 · 메뉴 셋 — 서버 상태 · 사용자 · 권한 · 단말 · 아래 사람 행 — 이름 · 역할 · 로그아웃) → ② 상단 바(접기 · 지금 위치 · 모드 메뉴) → ③ 본문. 좁으면 사이드가 드로어
// 뒤 순서 18 · 19의 메뉴(자동화 규칙 · 제안)는 그 화면과 함께 넣는다(판정 표 10 사람이 정할 것 5번 — 아직 없는 화면으로 가는 메뉴를 두지 않음)
// 「지원자 개인 데모 · 함께 쓰는 데모」는 AdminFrame에 밴드가 없어 페이지마다 notice 자리 Alert(info — shell/page.tsx · AD-7)
import { AdminFrame, NavLocation, type SideNavGroup } from "kriedombu-ui"
import { Server, TabletSmartphone, UsersRound } from "lucide-react"
import type { ReactNode } from "react"
import { messages } from "../messages.ts"
import { paths, usePathname } from "../router.ts"
import type { SessionAccount } from "../session.ts"

const s = messages.shell

const NAV: readonly SideNavGroup[] = [
  {
    title: s.navGroup,
    items: [
      { href: paths.status, label: s.nav.status, icon: <Server /> },
      { href: paths.users, label: s.nav.users, icon: <UsersRound /> },
      {
        href: paths.terminals,
        label: s.nav.terminals,
        icon: <TabletSmartphone />,
      },
    ],
  },
]

const CRUMB: Readonly<Record<string, string>> = {
  [paths.status]: s.nav.status,
  [paths.users]: s.nav.users,
  [paths.terminals]: s.nav.terminals,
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
          description: messages.roles[account.role],
          items: [[{ label: s.logout, onPress: onSignOut }]],
        }}
        crumbs={[{ label: CRUMB[pathname] ?? s.nav.status }]}
        defaultIsRail={false}
        data-role={account.role}
      >
        {children}
      </AdminFrame>
    </NavLocation>
  )
}
