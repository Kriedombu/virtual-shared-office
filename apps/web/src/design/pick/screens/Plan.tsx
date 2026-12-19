// 시안 고르기 — 도면(축 5 「도면 표현」): ① 칠한 구역(방을 상태 tone의 옅은 면으로) ② 선 도면 + 기기 표시(지금 앱)
// 배치는 앱의 planLayout 그대로(같은 데이터 같은 배치) · 맞춤 배율은 앱 Control.tsx와 같은 식(표시가 칸의 90%를 넘지 않게)
import { DeviceMarker, FloorPlan, PlanSpot, type Tone } from "@vso/ui"
import { StatusBadge } from "kriedombu-ui"
import { AirVent, Lightbulb, Plug, Thermometer, Users } from "lucide-react"
import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import {
  SLOT,
  headOf,
  planLayout,
  reportedOf,
  type PlanRoom,
} from "../../../control/model.ts"
import { deviceName } from "../../../dashboard/model.ts"
import { powerTone } from "../../../status.ts"
import type { DeviceKind } from "../../../types.ts"
import { office } from "../office.ts"

const FILL = 0.9
const plan = planLayout(office)

export const KIND_ICON: Readonly<Record<DeviceKind, ReactNode>> = {
  light: <Lightbulb />,
  hvac: <AirVent />,
  outlet: <Plug />,
  envSensor: <Thermometer />,
  occupancySensor: <Users />,
}

/** tone → 방을 칠하는 옅은 면(테마 역할) */
const SOFT: Readonly<Record<Tone, string>> = {
  success: "var(--success-soft)",
  info: "var(--info-soft)",
  warning: "var(--warning-soft)",
  danger: "var(--danger-soft)",
  neutral: "var(--surface-secondary)",
}

export type PlanViewProps = {
  readonly label: string
  readonly mode: "fill" | "line"
  /** 방 · 라운지 id → tone(칠한 구역에서만 씀) */
  readonly toneOf: (roomId: string) => Tone | undefined
  /** 방 이름 옆 상태 글(칠한 구역) */
  readonly badgeOf?: (
    roomId: string
  ) => { tone: Tone; text: string } | undefined
  /** 기기 표시를 그리나(층 입구 안내는 방만) */
  readonly devices: boolean
  /** 기기를 눌렀을 때 — 팝오버를 여는 쪽이 준다 */
  readonly marker?: (id: string, marker: ReactNode) => ReactNode
}

export function PlanView({
  label,
  mode,
  toneOf,
  badgeOf,
  devices,
  marker,
}: PlanViewProps) {
  const wrap = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)
  useLayoutEffect(() => {
    const el = wrap.current
    if (el === null || !devices) return
    const measure = () => {
      const w = el.clientWidth
      if (w === 0) return
      let mw = 0
      let mh = 0
      for (const s of el.querySelectorAll<HTMLElement>(
        '[data-part="plan-spot"]'
      )) {
        mw = Math.max(mw, s.offsetWidth)
        mh = Math.max(mh, s.offsetHeight)
      }
      const unit = w / plan.width
      setFit(
        Math.max(
          1,
          mw / (SLOT.width * FILL * unit),
          mh / (SLOT.height * FILL * unit)
        )
      )
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [devices])

  const all: readonly PlanRoom[] = [...plan.rooms, plan.lounge]
  const fillOf = (id: string) => {
    if (mode === "line") return "var(--surface)"
    const tone = toneOf(id)
    return tone === undefined ? "var(--surface)" : SOFT[tone]
  }
  const spot = (id: string) => {
    const d = office.devices.get(id)
    const at = plan.spots.get(id)
    if (d === undefined || at === undefined) return null
    const reported = reportedOf(d)
    const m = (
      <DeviceMarker
        name={deviceName(d, office)}
        reported={{
          tone: powerTone(reported.power),
          text: reported.short,
          dot: reported.dot,
        }}
        icon={KIND_ICON[d.kind]}
      />
    )
    return (
      <PlanSpot key={id} x={at.x} y={at.y}>
        {marker === undefined ? m : marker(id, m)}
      </PlanSpot>
    )
  }
  const head = (r: PlanRoom) => {
    const at = devices
      ? headOf(r)
      : { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    const badge = mode === "fill" ? badgeOf?.(r.id) : undefined
    return (
      <PlanSpot key={`head-${r.id}`} x={at.x} y={at.y}>
        <span>
          {r.name}{" "}
          {badge !== undefined && (
            <StatusBadge tone={badge.tone}>{badge.text}</StatusBadge>
          )}
        </span>
      </PlanSpot>
    )
  }
  return (
    <div ref={wrap}>
      <FloorPlan
        label={label}
        width={plan.width}
        height={plan.height}
        scale={devices ? fit : 1}
        drawing={
          <>
            {all.map((r) => (
              <rect
                key={r.id}
                x={r.x}
                y={r.y}
                width={r.width}
                height={r.height}
                fill={fillOf(r.id)}
                stroke="var(--border)"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </>
        }
      >
        {all.map((r) => [head(r), ...(devices ? r.deviceIds.map(spot) : [])])}
      </FloorPlan>
    </div>
  )
}

export const planRooms = plan.rooms
