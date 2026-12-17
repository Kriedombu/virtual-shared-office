// 도면 제어(W-2) · 회의실 예약(W-3)의 메뉴 자리 — 화면은 먼저 순서 8 · 9에서 만든다(판정 표 08 · 09)
import { EmptyState, OverviewPage, TextLink } from "kriedombu-ui"
import { messages } from "../messages.ts"
import { paths } from "../router.ts"

export function Pending({ title }: { readonly title: string }) {
  const p = messages.pending
  return (
    <OverviewPage width="full" header={{ title }}>
      <EmptyState
        title={p.title}
        description={p.description}
        actions={<TextLink href={paths.dashboard}>{p.toDashboard}</TextLink>}
        data-part="pending-screen"
      />
    </OverviewPage>
  )
}
