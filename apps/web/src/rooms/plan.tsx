// W-3 도면 탭(B10 — 판정 표 09 W3-68 · D-034 2번 · D-031 5번 칠한 구역)
// W-2와 같은 배치(`planLayout`) · 방을 지금 진행 중 예약의 서버 `status` 옅은 면으로 칠함(없으면 「비어 있음」) + 방 이름 옆 상태 글 ·
// 방을 누르거나 Tab · Enter로 고르면 방 상세(주소 `?room=`) · 기기 표시는 그리지 않음 · 구역 밖 방은 칠하지 않음(W3-67)
import { FloorPlan, PlanSpot, type Tone } from "@vso/ui"
import { Button, Stack, StatusBadge } from "kriedombu-ui"
import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { floorName, planLayout, type PlanRoom } from "../control/model.ts"
import { messages } from "../messages.ts"
import { slotTone } from "../status.ts"
import type { RoomsCtx } from "./dialogs.tsx"
import { currentOf, statusText, type SlotView } from "./model.ts"

const t = messages.rooms

/** tone → 방을 칠하는 옅은 면(테마 역할 — W-2 도면과 같은 대응) */
const SOFT: Readonly<Record<Tone, string>> = {
  success: "var(--success-soft)",
  info: "var(--info-soft)",
  warning: "var(--warning-soft)",
  danger: "var(--danger-soft)",
  neutral: "var(--surface-secondary)",
}

/** 방 이름 단추가 방 칸 너비에서 차지해도 되는 몫 — 넘으면 도면을 넓힌다(W-2 FILL과 같은 값) */
const FILL = 0.9

/** 도면 칸 높이 상한 — W-2와 같은 식(화면 높이 토큰 − 상단 바 − 헤더) */
const PLAN_MAX_BLOCK =
  "calc(var(--kui-screen-h) - var(--kui-top-h) - var(--kui-header-h))"

export function RoomsPlan({
  ctx,
  shown,
  onRoom,
}: {
  readonly ctx: RoomsCtx
  /** 구역 필터 뒤 보이는 방 */
  readonly shown: ReadonlySet<string>
  readonly onRoom: (roomId: string) => void
}) {
  const plan = useMemo(() => planLayout(ctx.data), [ctx.data])
  const floor = floorName(ctx.data)
  const wrap = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)
  // 방 이름 · 상태 글이 방 칸보다 넓으면 도면을 넓힌다(W-2 PlanView와 같은 꼴 — 늘리기만 · 칸 너비가 바뀌면 다시 잼)
  useLayoutEffect(() => {
    const el = wrap.current
    if (el === null) return
    let lastWidth = -1
    const measure = () => {
      const w = el.clientWidth
      if (w === 0) return
      const resized = w !== lastWidth
      lastWidth = w
      const unit = w / plan.width
      let need = 1
      for (const s of el.querySelectorAll<HTMLElement>(
        '[data-part="plan-room-head"]'
      ))
        need = Math.max(
          need,
          s.offsetWidth / (Number(s.dataset.span) * FILL * unit)
        )
      setFit((prev) =>
        Math.abs(prev - need) < 0.01 || (!resized && need < prev) ? prev : need
      )
    }
    measure()
    // 다시 그리기는 다음 프레임에(Rooms useWidth와 같은 까닭 — 관찰 콜백 안 그리기는 ResizeObserver loop 오류)
    let frame = 0
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    })
    ro.observe(el)
    for (const s of el.querySelectorAll('[data-part="plan-room-head"]'))
      ro.observe(s)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
    }
  }, [plan])

  const paint = (r: PlanRoom): { view: SlotView; text: string } | undefined => {
    if (!shown.has(r.id)) return undefined
    const cur = currentOf(ctx.list, r.id, ctx.now)
    if (cur === undefined) return { view: "free", text: t.status.vacant }
    return { view: cur.status, text: statusText(cur, ctx.now) }
  }
  const rooms: readonly PlanRoom[] = [...plan.rooms, plan.lounge]

  return (
    <div ref={wrap} data-part="rooms-plan" data-fit={fit}>
      <FloorPlan
        label={t.planLabel(floor)}
        width={plan.width}
        height={plan.height}
        scale={fit}
        maxBlockSize={PLAN_MAX_BLOCK}
        drawing={
          <>
            {rooms.map((r) => {
              const p = r.id === plan.lounge.id ? undefined : paint(r)
              const tone = p === undefined ? undefined : slotTone(p.view)
              return (
                <rect
                  key={r.id}
                  x={r.x}
                  y={r.y}
                  width={r.width}
                  height={r.height}
                  fill={tone === undefined ? "var(--surface)" : SOFT[tone]}
                  stroke="var(--border)"
                  vectorEffect="non-scaling-stroke"
                  data-part="plan-room-fill"
                  data-room={r.id}
                  data-view={p?.view ?? "none"}
                  data-tone={tone ?? "none"}
                />
              )
            })}
          </>
        }
      >
        {plan.rooms.map((r) => {
          const p = paint(r)
          return (
            <PlanSpot key={r.id} x={r.x + r.width / 2} y={r.y + r.height / 2}>
              <div
                data-part="plan-room-head"
                data-room={r.id}
                data-span={r.width}
                data-view={p?.view ?? "none"}
              >
                <Stack gap="tight">
                  <Button
                    variant="outline"
                    size="sm"
                    onPress={() => onRoom(r.id)}
                    aria-label={
                      p === undefined ? r.name : t.planRoom(r.name, p.text)
                    }
                    data-part="plan-room-name"
                    data-room={r.id}
                  >
                    {r.name}
                  </Button>
                  {p !== undefined && (
                    <StatusBadge
                      tone={slotTone(p.view)}
                      data-part="room-paint-text"
                      data-room={r.id}
                      data-view={p.view}
                    >
                      {p.text}
                    </StatusBadge>
                  )}
                </Stack>
              </div>
            </PlanSpot>
          )
        })}
      </FloorPlan>
    </div>
  )
}
