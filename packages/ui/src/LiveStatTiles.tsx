// 판정 표 06 U-2 — 실시간 수치 카드. 직접 만들지 않고 kriedombu-ui StatTiles 위에 얹는다(화면 정리 7절 17번)
// 끊김 · 기준 넘음은 hint 자리에 StatusBadge(아이콘 + 글)로 — StatTiles의 tone은 링크 타일에만 그려져 읽는 타일에서는 쓰지 않는다
// 라이브 영역을 두지 않는다: 1초마다 값이 바뀌어도 화면 낭독이 쏟아지지 않게(StatTiles에도 라이브 영역이 없다)
import { StatTiles, StatusBadge, type StatTile } from "kriedombu-ui"
import type { ReactNode } from "react"

export type LiveStat = {
  readonly id: string
  readonly label: string
  /** 숫자 값 — 받은 적이 없으면 null(「—」). 끊겨도 마지막 받은 값을 그대로 둔다 */
  readonly value: number | null
  readonly unit: string
  /** 마지막 수신 글 — 시각을 글로 만드는 것은 앱(messages.ts) */
  readonly lastSeen?: string
  /** 기준을 넘었을 때의 글 — 있으면 경고 배지(아이콘 + 글 · 색만으로 말하지 않음) */
  readonly alert?: string
  /** 끊겼을 때의 글 — 있으면 끊김 배지 */
  readonly disconnected?: string
}

export type LiveStatTilesProps = {
  /** 앱 표지(`data-*` — 데모 안내 둘러보기의 짚을 곳 등)는 StatTiles 루트로 넘긴다 */
  readonly [data: `data-${string}`]: string | undefined
  /** 묶음 이름(목록의 읽는 이름) */
  readonly label: string
  readonly stats: readonly LiveStat[]
  /** 숫자 값의 글 — 없으면 StatTiles 기본(천 단위 쉼표) */
  readonly formatValue?: (n: number) => string
}

function hintOf(stat: LiveStat): ReactNode {
  const parts: ReactNode[] = []
  if (stat.disconnected !== undefined)
    parts.push(
      <StatusBadge key="off" tone="neutral" data-part="stat-off">
        {stat.disconnected}
      </StatusBadge>
    )
  if (stat.alert !== undefined)
    parts.push(
      <StatusBadge key="alert" tone="warning" data-part="stat-alert">
        {stat.alert}
      </StatusBadge>
    )
  if (stat.lastSeen !== undefined)
    parts.push(<span key="seen">{stat.lastSeen}</span>)
  if (parts.length === 0) return undefined
  // 낱말 사이는 공백 하나 — 줄이 좁으면 낱말 단위로 넘긴다(자르지 않음)
  return parts.flatMap((p, i) => (i === 0 ? [p] : [" ", p]))
}

export function LiveStatTiles({
  label,
  stats,
  formatValue,
  ...data
}: LiveStatTilesProps) {
  const tiles: StatTile[] = stats.map((s) => ({
    id: s.id,
    label: s.label,
    value: s.value,
    unit: s.unit,
    hint: hintOf(s),
  }))
  return (
    <StatTiles
      {...data}
      label={label}
      tiles={tiles}
      formatValue={formatValue}
    />
  )
}
