// 견본 (나) K-2 문 앞 현황판 꼴 — 화면 정리 초안 K-2: 템플릿 없음 · PlainFrame 안에 배치 부품(Split · Stack · Row)으로 직접 놓는다
// 맨 위 줄(데모 표시 · 연결 모드 · 지금 시각) → 왼쪽 큰 칸(상태 배지 → 방 이름 → 비어 있는 때 → 재실 · 센서 → 터치 단추) /
// 오른쪽 좁은 칸 320(오늘 일정) → 맨 아래 줄. 바탕은 테마 그대로, 상태는 배지와 글로 말한다(초안 7절 11번)
import {
  Button,
  DetailList,
  List,
  ListRow,
  PlainFrame,
  Row,
  SectionHead,
  Split,
  Stack,
  StatusBadge,
  Panel,
  Tag,
  timeText,
} from "kriedombu-ui"
import { sampleMessages as m } from "./messages.ts"
import { KIOSK, NOW } from "./sample-data.ts"

export function KioskSample() {
  return (
    <PlainFrame>
      {/* 여백은 밀도마다 바뀌는 패키지 토큰(--kui-sec) — 숫자를 쓰지 않는다 */}
      <div className="p-(--kui-sec)">
        <Stack gap="section">
          <Row justify="between" align="center">
            <Tag>{m.kioskDemo}</Tag>
            <StatusBadge tone="info">{m.modeServer}</StatusBadge>
            <span>{timeText(NOW)}</span>
          </Row>
          <Split layout="aside" asideWidth={320}>
            <Stack gap="card">
              <Row>
                <StatusBadge tone="success">{m.kioskAvailable}</StatusBadge>
              </Row>
              <SectionHead
                level={2}
                title={KIOSK.room}
                description={m.kioskFreeUntil(
                  KIOSK.zone,
                  timeText(KIOSK.freeUntil)
                )}
              />
              <DetailList
                items={[
                  {
                    label: m.labelOccupancy,
                    value: <StatusBadge tone="neutral">{m.vacant}</StatusBadge>,
                  },
                  { label: m.labelTemp, value: `${KIOSK.temperature}℃` },
                  { label: m.labelHumidity, value: `${KIOSK.humidity}%` },
                  { label: m.labelPm, value: `${KIOSK.pm25}㎍/㎥` },
                ]}
              />
              <Row gap="item">
                <Button>{m.kioskBook30}</Button>
                <Button variant="secondary">{m.kioskBook60}</Button>
              </Row>
            </Stack>
            <Panel title={m.kioskToday} headingLevel={2}>
              <List label={m.kioskTodayLabel}>
                {KIOSK.today.map((r) => (
                  <ListRow
                    key={r.id}
                    title={r.title}
                    description={`${timeText(r.from)} - ${timeText(r.to)}`}
                  />
                ))}
              </List>
            </Panel>
          </Split>
          <p>{m.kioskShared}</p>
        </Stack>
      </div>
    </PlainFrame>
  )
}
