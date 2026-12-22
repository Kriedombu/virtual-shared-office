// 모바일 짝 부품 쪽(개발 전용 · 납품 전 지움) — 모바일 앱이 직접 만든 부품과 같은 역할의 kriedombu-ui 부품을 360 폭 · compact · 라이트로 그린다
// 판정 표 15 MB-16 간격 대조: `pnpm capture:mobile-pairs`가 이 쪽을 띄워 같은 값(높이 · 안쪽 여백 · 모서리 · 글자 크기)을 재고 찍는다
// 짝: 단추 ↔ Button · 칩 ↔ StatusTabs 칩(목록 위 하나 선택 · wrap={false}면 가로로 밂) · 카드(기기 타일 · 예약 카드) ↔ Panel · 알림 상자 ↔ Alert ·
//   알림 카드 ↔ 카드형 List의 ListRow + StatusBadge · 배지 ↔ StatusBadge · 시트 ↔ BottomSheet · 빈 상태 · 조회 실패 ↔ EmptyState(ErrorState block과 같은 꼴) ·
//   아래 탭 ↔ BottomNav(v0.13.0 — 장부 K-19 · SiteFrame bottomNav 칸 · 앞은 근사 StickyBar + SegmentedControl · D-072)
// `?sheet`이면 시트를 연 채로(시트는 모달이라 다른 짝을 가림)
import "pretendard/dist/web/variable/pretendardvariable.css"
import "../../css/index.css"
import {
  Alert,
  AriaRouter,
  BottomSheet,
  Button,
  EmptyState,
  List,
  ListRow,
  OverviewPage,
  Panel,
  Row,
  SiteFrame,
  Stack,
  StatusBadge,
  StatusTabs,
} from "kriedombu-ui"
import { Bell, CalendarDays, Lightbulb } from "lucide-react"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { pairs as t } from "./messages.ts"

const sheet = new URLSearchParams(location.search).has("sheet")
document.title = t.title

function Pairs() {
  return (
    <SiteFrame
      brand={{ name: t.title, href: "?" }}
      nav={[]}
      navTitle={t.tabsLabel}
      footer={{ lines: [t.title] }}
      bottomNav={{
        label: t.tabsLabel,
        current: "?tab=control",
        items: [
          { href: "?tab=control", label: t.tabs.control, icon: Lightbulb },
          { href: "?tab=alerts", label: t.tabs.alerts, icon: Bell },
          { href: "?tab=rooms", label: t.tabs.rooms, icon: CalendarDays },
        ],
      }}
    >
      <OverviewPage width="full" header={{ title: t.title }}>
        <Stack>
          <Row gap="item">
            <div data-pair="Btn">
              <Button variant="primary">{t.on}</Button>
            </div>
            <div data-pair="Btn outline">
              <Button variant="outline">{t.off}</Button>
            </div>
          </Row>
          <div data-pair="Chip">
            <StatusTabs
              label={t.rooms}
              wrap={false}
              items={t.filters.map((label, i) => ({
                label,
                href: `#f${i}`,
                isCurrent: i === 0,
              }))}
            />
          </div>
          <div data-pair="Card">
            <Panel aria-label={t.cardLabel}>
              <Stack gap="tight">
                <strong>{t.cardLabel}</strong>
                <span>{t.cardState}</span>
                <span>{t.cardValue}</span>
              </Stack>
            </Panel>
          </div>
          <div data-pair="Notice">
            <Alert tone="info" title={t.notice} />
          </div>
          <div data-pair="Empty">
            <EmptyState title={t.emptyTitle} description={t.emptyHint} />
          </div>
          <div data-pair="AlertCard">
            <List label={t.alertsTitle} variant="card">
              <ListRow
                title={t.alertTitle}
                description={t.alertWhere}
                badge={<StatusBadge tone="warning">{t.severity}</StatusBadge>}
              />
            </List>
          </div>
        </Stack>
        {sheet && (
          <BottomSheet
            defaultOpen
            title={t.sheetTitle}
            closeLabel={t.close}
            footer={
              <Button variant="primary" fullWidth>
                {t.on}
              </Button>
            }
          >
            <span>{t.sheetBody}</span>
          </BottomSheet>
        )}
      </OverviewPage>
    </SiteFrame>
  )
}

const root = document.getElementById("root")
if (!root) throw new Error("#root")
createRoot(root).render(
  <StrictMode>
    <AriaRouter
      navigate={(href) => location.assign(href)}
      locale="ko-KR"
      timeZone="Asia/Seoul"
    >
      <Pairs />
    </AriaRouter>
  </StrictMode>
)
