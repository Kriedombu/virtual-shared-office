// 판정 표 06 U-3 — 도면 위 기기 표시(직접 만듦 — kriedombu-ui에 없음 · 화면 정리 4절)
// 도면 그림은 SVG(viewBox = 도면 좌표), 기기 표시는 그 위 같은 칸에 도면 좌표의 비율로 놓는다.
// 표시를 SVG 안(foreignObject)에 넣으면 도면이 좁아질 때 함께 줄어 누르는 크기가 IconButton보다 작아진다 →
// 그림만 늘고 줄고, 표시는 kriedombu-ui Button 그대로의 크기(밀도 토큰 --kui-c-h)를 지킨다
// 값: 크기 · 색 숫자를 쓰지 않는다(U-10) — 자리는 도면 좌표에서 계산한 비율(%)뿐 · 크기는 밀도 토큰 · 색은 테마 역할
// 표시(D-034 6번 · 판정 표 06 U-3 바뀐 줄): 종류 아이콘 + 상태 점(모양으로도 가름 — WCAG 1.4.1) + 덧표시 칸 하나. 글은 읽는 이름 · 툴팁에만
import { Button, Tooltip } from "kriedombu-ui"
import { createContext, useContext, type ReactNode, type Ref } from "react"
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
  /**
   * 도면의 배율(1 이상 · 기본 1 = 칸 너비에 맞춤). 1보다 크면 도면 칸 안에서 스크롤한다 — 확대 · 축소와,
   * 칸이 좁아 표시가 서로 겹칠 때 앱이 잰 값으로 넓힌다(판정 표 08 W2-7 · W2-8). 표시 크기는 배율과 상관없이 그대로
   */
  readonly scale?: number
  /**
   * 도면 칸의 높이 상한(CSS 길이 — 화면 높이 토큰 `var(--kui-screen-h)` 기준식을 앱이 넘김 · 판정 표 08 「사람이 정할 것」 12번).
   * 넘으면 칸 안에서 세로 스크롤 — 높이에 맞추려고 배율을 1 아래로 줄이지 않는다. 없으면 상한 없음
   */
  readonly maxBlockSize?: string
}

const percent = (n: number, of: number) => `${(n / of) * 100}%`

/** 도면 — 넘치는 표시는 도면 칸 안에서 스크롤(페이지 가로 스크롤을 만들지 않음) */
export function FloorPlan({
  label,
  width,
  height,
  drawing,
  children,
  scale = 1,
  maxBlockSize,
}: FloorPlanProps) {
  const fit = Math.max(1, Number.isFinite(scale) ? scale : 1)
  return (
    <div
      role="group"
      aria-label={label}
      data-part="floor-plan"
      data-capped={maxBlockSize === undefined ? undefined : ""}
      style={{ overflow: "auto", minInlineSize: 0, maxBlockSize }}
    >
      <div
        data-part="floor-plan-canvas"
        data-scale={fit}
        style={{
          position: "relative",
          aspectRatio: `${width} / ${height}`,
          inlineSize: percent(fit, 1),
        }}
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
        // 도면 오른쪽 끝의 점도 표시 너비 그대로 — 절대 위치 칸은 남은 너비로 줄어 글이 접힌다(W2-7 · W2-8)
        inlineSize: "max-content",
      }}
    >
      {children}
    </div>
  )
}

/** 상태 점의 모양 — 켜짐 채운 점 · 꺼짐 빈 점 · 보고 없음 줄표(앱이 고름). 색(tone)과 함께 모양으로도 가른다(WCAG 1.4.1) */
export type MarkerDot = "filled" | "hollow" | "dash"

export type ReportedState = {
  /** 기기가 보고한 상태의 tone — 명령 진행(CommandProgress)의 tone이 아니다 */
  readonly tone: Tone
  /** 기기가 보고한 상태의 글(「켜짐」 · 「보고 없음」) — 읽는 이름 · 툴팁에만(표시 안에는 점) */
  readonly text: string
  /** 상태 점의 모양 */
  readonly dot: MarkerDot
}

/** 앱이 주는 덧표시 하나(예: 장애 주입) — 표시 안에는 아이콘, 글은 읽는 이름 · 툴팁에 */
export type MarkerExtra = {
  /** 그림 16(앱이 고름 — 장식으로 그림) */
  readonly icon: ReactNode
  /** 읽는 이름 · 툴팁 끝에 붙는 글(「장애 주입 중」) */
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
  /** 덧표시 하나 — 없어도 칸은 비워 두어 있음 · 없음에 표시 폭이 같다 */
  readonly extra?: MarkerExtra
  readonly onPress?: () => void
  readonly isDisabled?: boolean
  /** 누르는 대상(Button) — 기기 카드 팝오버의 기준점 · 닫은 뒤 초점 되돌리기 */
  readonly ref?: Ref<HTMLButtonElement>
}

/** 상태 점의 색 — 테마 역할(배지 글 색과 같은 역할 — 바탕 위에서 읽히는 진한 쪽) */
const DOT_COLOR: Readonly<Record<Tone, string>> = {
  success: "var(--success-soft-foreground)",
  warning: "var(--warning-soft-foreground)",
  danger: "var(--danger-soft-foreground)",
  info: "var(--info-foreground)",
  neutral: "var(--muted)",
}

export type StateDotProps = { dot: MarkerDot; tone: Tone }

/**
 * 상태 점 — 채운 점 · 빈 점 · 줄표(늘 장식 — 뜻은 읽는 이름에). 기기 표시 안과 범례가 같은 그림을 쓰게 내보낸다
 * (앱이 모양 · 색을 복제하지 않음 — 판정 표 06 U-3 · 08 W2-7 범례)
 */
export function StateDot({ dot, tone }: StateDotProps) {
  return (
    <svg
      data-part="marker-dot"
      data-dot={dot}
      data-tone={tone}
      viewBox="0 0 12 12"
      aria-hidden="true"
      focusable="false"
      style={{
        inlineSize: "var(--kui-space-3)",
        blockSize: "var(--kui-space-3)",
        color: DOT_COLOR[tone],
      }}
    >
      {dot === "filled" ? (
        <circle cx={6} cy={6} r={4.5} fill="currentColor" />
      ) : dot === "hollow" ? (
        <circle
          cx={6}
          cy={6}
          r={3.75}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
        />
      ) : (
        <path
          d="M2 6h8"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}

/**
 * 도면 위 기기 표시 — 누르는 대상은 kriedombu-ui Button(테두리 · md)이라 높이 · 초점 고리 · 누름 모양이 IconButton과 같다.
 * 안: 종류 그림 + 상태 점 + 덧표시 칸(늘 같은 폭 — 덧표시가 있어도 넓어지지 않음). 읽는 이름 · 툴팁: 「이름 보고 상태 [덧표시 글]」
 */
export function DeviceMarker({
  name,
  reported,
  icon,
  extra,
  onPress,
  isDisabled,
  ref,
}: DeviceMarkerProps) {
  const label = [name, reported.text, extra?.text]
    .filter((x) => x !== undefined)
    .join(" ")
  return (
    <Tooltip
      describes={false}
      content={
        <>
          <span data-part="marker-name">{name}</span>{" "}
          <span data-part="marker-state-text">{reported.text}</span>
          {extra !== undefined && (
            <>
              {" "}
              <span data-part="marker-extra-text">{extra.text}</span>
            </>
          )}
        </>
      }
    >
      <Button
        ref={ref}
        variant="outline"
        startIcon={icon}
        onPress={onPress}
        isDisabled={isDisabled}
        aria-label={label}
        data-part="device-marker"
        data-dot={reported.dot}
        data-extra={extra === undefined ? undefined : ""}
      >
        <span
          data-part="marker-marks"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "var(--kui-space-1)",
          }}
        >
          <StateDot dot={reported.dot} tone={reported.tone} />
          {/* 덧표시 칸 — 비어도 그림 한 칸(16)을 잡아 둔다 */}
          <span
            data-part="marker-extra"
            aria-hidden="true"
            style={{
              display: "inline-flex",
              justifyContent: "center",
              minInlineSize: "var(--kui-space-4)",
            }}
          >
            {extra?.icon}
          </span>
        </span>
      </Button>
    </Tooltip>
  )
}
