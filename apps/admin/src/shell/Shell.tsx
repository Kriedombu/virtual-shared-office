// admin 셸 — AdminFrame(화면 정리 2-0 admin · 패키지 예제 admin-frame.tsx · web `shell/Shell.tsx` 꼴)
// ① 사이드(이름 · 메뉴 셋 — 서버 상태 · 사용자 · 권한 · 단말 · 아래 사람 행 — 이름 · 역할 · 로그아웃) → ② 상단 바(접기 · 지금 위치 · 모드 메뉴) → ③ 본문. 좁으면 사이드가 드로어
// 순서 18의 「자동화 규칙」은 화면 A-4 · A-5와 함께 · 19의 「제안」은 화면 A-6과 함께 넣었다(판정 표 18 AR-1 · 19 SG-1 · 판정 표 10 사람이 정할 것 5번 — 아직 없는 화면으로 가는 메뉴를 두지 않음)
// A-5(만들기 · 고치기)는 상단 바 위치가 「자동화 규칙 › 규칙 만들기 · 규칙 이름」(고치기는 화면이 SetCrumb으로 이름을) — 앞 칸은 A-4 링크
// 오늘 회의실 사용(A-7) · 제어 기록(A-8)은 와이어프레임 ④의 메뉴 순서(서버 상태 · 오늘 회의실 사용 · 사용자 · 권한 · 단말 · 제어 기록 · 자동화 규칙 · 제안 — D-083)
// 데모 안내 둘러보기(Tour.tsx)는 셸에 하나 — 화면을 옮겨도 이어진다(사용자 웹 D-077과 같은 꼴 · D-083)
// 「지원자 개인 데모 · 함께 쓰는 데모」는 AdminFrame에 밴드가 없어 페이지마다 notice 자리 Alert(info — shell/page.tsx · AD-7)
import {
  AdminFrame,
  NavLocation,
  type Crumb,
  type SideNavGroup,
} from "kriedombu-ui"
import {
  ChartColumn,
  History,
  Lightbulb,
  Server,
  TabletSmartphone,
  UsersRound,
  Workflow,
} from "lucide-react"
import type { ReactNode } from "react"
import { messages } from "../messages.ts"
import { paths, usePathname } from "../router.ts"
import type { SessionAccount } from "../session.ts"
import { TourProvider } from "./Tour.tsx"

const s = messages.shell

const NAV: readonly SideNavGroup[] = [
  {
    title: s.navGroup,
    items: [
      { href: paths.status, label: s.nav.status, icon: <Server /> },
      { href: paths.usage, label: s.nav.usage, icon: <ChartColumn /> },
      { href: paths.users, label: s.nav.users, icon: <UsersRound /> },
      {
        href: paths.terminals,
        label: s.nav.terminals,
        icon: <TabletSmartphone />,
      },
      { href: paths.controlLog, label: s.nav.controlLog, icon: <History /> },
      { href: paths.rules, label: s.nav.rules, icon: <Workflow /> },
      {
        href: paths.suggestions,
        label: s.nav.suggestions,
        icon: <Lightbulb />,
      },
    ],
  },
]

const RULES: Crumb = { label: s.nav.rules, href: paths.rules }
const CRUMBS: Readonly<Record<string, readonly Crumb[]>> = {
  [paths.status]: [{ label: s.nav.status }],
  [paths.usage]: [{ label: s.nav.usage }],
  [paths.controlLog]: [{ label: s.nav.controlLog }],
  [paths.users]: [{ label: s.nav.users }],
  [paths.terminals]: [{ label: s.nav.terminals }],
  [paths.rules]: [{ label: s.nav.rules }],
  [paths.suggestions]: [{ label: s.nav.suggestions }],
  [paths.ruleNew]: [RULES, { label: s.ruleNew }],
  [paths.ruleEdit]: [RULES, { label: s.ruleEdit }],
}
/** A-5는 사이드 메뉴에서 A-4(자동화 규칙)를 지금 위치로 */
const NAV_PATH: Readonly<Record<string, string>> = {
  [paths.ruleNew]: paths.rules,
  [paths.ruleEdit]: paths.rules,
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
        crumbs={[...(CRUMBS[pathname] ?? [{ label: s.nav.status }])]}
        current={NAV_PATH[pathname]}
        defaultIsRail={false}
        data-role={account.role}
      >
        <TourProvider role={account.role} userId={account.userId}>
          {children}
        </TourProvider>
      </AdminFrame>
    </NavLocation>
  )
}
