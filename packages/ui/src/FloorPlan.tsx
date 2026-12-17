// 판정 표 06 U-3 — 도면 위 기기 표시(직접 만듦 — kriedombu-ui에 없음 · 화면 정리 4절)
// 도면 그림은 SVG(viewBox = 도면 좌표), 기기 표시는 그 위 같은 칸에 도면 좌표의 비율로 놓는다.
// 표시를 SVG 안(foreignObject)에 넣으면 도면이 좁아질 때 함께 줄어 누르는 크기가 IconButton보다 작아진다 →
// 그림만 늘고 줄고, 표시는 kriedombu-ui Button 그대로의 크기(밀도 토큰 --kui-c-h)를 지킨다
// 값: 크기 · 색 숫자를 쓰지 않는다(U-10) — 자리는 도면 좌표에서 계산한 비율(%)뿐
import { Button, StatusBadge, Tooltip } from "kriedombu-ui"
import { createContext, useContext, type ReactNode } from "react"
import type { Tone } from "./tone.ts"

type PlanSize = { readonly width: number; readonly height: number }
const PlanContext = createContext<PlanSize | null>(null)

export type FloorPlanProps = {
  /** 도면 이름 — 무리(group)의 읽는 이름 */
  readonly label: string
  /** 도면 좌표의 너비 · 높이(SVG viewBox) */
  readonly width: number
  readonly height: number
  /** SVG 안에 그릴 방 · 벽 — 앱이 그린다(색은 테마 역할 var(--…)) */
  readonly drawing: ReactNode
  /** 기기 표시 — PlanSpot들. 이 차례가 Tab 차례다 */
  readonly children: ReactNode
}

const percent = (n: number, of: number) => `${(n / of) * 100}%`

/** 도면 — 넘치는 표시는 도면 칸 안에서 스크롤(페이지 가로 스크롤을 만들지 않음) */
export function FloorPlan({
  label,
  width,
  height,
  drawing,
  children,
}: FloorPlanProps) {
  return (
    <div
      role="group"
      aria-label={label}
      data-part="floor-plan"
      style={{ overflow: "auto", minInlineSize: 0 }}
    >
      <div
        style={{ position: "relative", aspectRatio: `${width} / ${height}` }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          aria-hidden="true"
          focusable="false"
          style={{
            position: "absolute",
            inset: 0,
            inlineSize: "100%",
            blockSize: "100%",
          }}
        >
          {drawing}
        </svg>
        <PlanContext value={{ width, height }}>{children}</PlanContext>
      </div>
    </div>
  )
}

export type PlanSpotProps = {
  /** 도면 좌표 — 표시의 가운데가 놓일 곳 */
  readonly x: number
  readonly y: number
  readonly children: ReactNode
}

/** 도면 좌표 한 점 — 안의 표시를 그 점 가운데에 놓는다 */
export function PlanSpot({ x, y, children }: PlanSpotProps) {
  const plan = useContext(PlanContext)
  // 개발자 오류 — 화면 문구가 아니라 영어(U-14 린트는 한글 글을 막는다)
  if (!plan) throw new Error("PlanSpot must be placed inside FloorPlan")
  return (
    <div
      data-part="plan-spot"
      style={{
        position: "absolute",
        insetInlineStart: percent(x, plan.width),
        insetBlockStart: percent(y, plan.height),
        transform: "translate(-50%, -50%)",
      }}
    >
      {children}
    </div>
  )
}

export type ReportedState = {
  /** 기기가 보고한 상태의 tone — 명령 진행(CommandProgress)의 tone이 아니다 */
  readonly tone: Tone
  /** 기기가 보고한 상태의 글(「켜짐」 · 「보고 없음」) */
  readonly text: string
}

export type DeviceMarkerProps = {
  /** 기기 이름 — 읽는 이름의 앞 · 툴팁 첫 줄 */
  readonly name: string
  /**
   * 기기가 보고한 상태만(플랜 3장 8번 「화면 표현」). 명령 결과(응답 성공 등)는 여기에 넣지 않는다 —
   * 명령은 따로 CommandProgress로 다른 자리에 그린다
   */
  readonly reported: ReportedState
  /** 기기 종류 그림(앱이 고름 — 그림 16) */
  readonly icon?: ReactNode
  readonly onPress?: () => void
  readonly isDisabled?: boolean
}

/**
 * 도면 위 기기 표시 — 누르는 대상은 kriedombu-ui Button(테두리 · md)이라 높이 · 초점 고리 · 누름 모양이 IconButton과 같다.
 * 안: 종류 그림 + 보고 상태 배지(아이콘 + 글). 툴팁: 이름 · 보고 상태
 */
export function DeviceMarker({
  name,
  reported,
  icon,
  onPress,
  isDisabled,
}: DeviceMarkerProps) {
  return (
    <Tooltip
      describes={false}
      content={
        <>
          <span data-part="marker-name">{name}</span>{" "}
          <span>{reported.text}</span>
        </>
      }
    >
      <Button
        variant="outline"
        startIcon={icon}
        onPress={onPress}
        isDisabled={isDisabled}
        aria-label={`${name} ${reported.text}`}
        data-part="device-marker"
      >
        <StatusBadge tone={reported.tone} data-part="marker-state">
          {reported.text}
        </StatusBadge>
      </Button>
    </Tooltip>
  )
}
