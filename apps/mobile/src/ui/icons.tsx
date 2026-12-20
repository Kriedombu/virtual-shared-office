// 아래 탭 아이콘 셋 — 이름 글과 함께만 쓴다(MB-9 — 아이콘만 두지 않음). 모양은 직접 그린 채움 도형(24칸 viewBox)
// 상태 아이콘 — kriedombu-ui StatusIcon과 같은 그림(체크 · × · 느낌표 · i — 원 · 세모 없음 · 늘 장식) · 알림 상자(Alert) · 배지(StatusBadge)가 쓴다
import Svg, { Circle, Path } from "react-native-svg"

const PATHS = {
  // 전구
  control: "M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2zM9 19h6v2H9z",
  // 종
  alerts:
    "M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zM18 16v-5a6 6 0 0 0-5-5.9V4h-2v1.1A6 6 0 0 0 6 11v5l-2 2v1h16v-1z",
  // 달력
  rooms:
    "M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2zM5 9h14v11H5z",
} as const

export type IconName = keyof typeof PATHS

export function TabIcon({
  name,
  color,
  size,
}: {
  readonly name: IconName
  readonly color: string
  readonly size: number
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Path d={PATHS[name]} fill={color} />
    </Svg>
  )
}

export type StatusKind = "info" | "success" | "warning" | "danger"

/** 느낌표 · i의 좁은 상자 — 14칸 그림에서 양옆 약 2.5만 남김(kriedombu-ui StatusIcon `narrow` · 배지 안) */
const NARROW_W = (14 * 7) / 12
const NARROW_BOX = `${7 - NARROW_W / 2} 0 ${NARROW_W} 14`
const STROKE = { strokeLinecap: "round", strokeLinejoin: "round" } as const

export function StatusGlyph({
  kind,
  color,
  size,
  narrow = false,
}: {
  readonly kind: StatusKind
  readonly color: string
  readonly size: number
  readonly narrow?: boolean
}) {
  const hidden = {
    accessibilityElementsHidden: true,
    importantForAccessibility: "no",
  } as const
  if (kind === "success" || kind === "danger")
    return (
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        {...hidden}
      >
        {kind === "success" ? (
          <Path
            d="M20 6 9 17l-5-5"
            stroke={color}
            strokeWidth="2.5"
            {...STROKE}
          />
        ) : (
          <Path
            d="M18 6 6 18M6 6l12 12"
            stroke={color}
            strokeWidth="2.5"
            {...STROKE}
          />
        )}
      </Svg>
    )
  const slim = narrow
  return (
    <Svg
      width={slim ? (size * NARROW_W) / 14 : size}
      height={size}
      viewBox={slim ? NARROW_BOX : "0 0 14 14"}
      {...hidden}
    >
      {kind === "warning" ? (
        <>
          <Path d="M7 2.5v5.2" stroke={color} strokeWidth="2" {...STROKE} />
          <Circle cx="7" cy="11" r="1.2" fill={color} />
        </>
      ) : (
        <>
          <Circle cx="7" cy="3" r="1.2" fill={color} />
          <Path d="M7 6.3v5.2" stroke={color} strokeWidth="2" {...STROKE} />
        </>
      )}
    </Svg>
  )
}

/** 닫기 × — kriedombu-ui 시트 닫기 단추의 lucide X(굵기 2)와 같은 그림 · 장식(이름은 단추가 가짐) */
export function CloseGlyph({
  color,
  size,
}: {
  readonly color: string
  readonly size: number
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Path
        d="M18 6 6 18M6 6l12 12"
        stroke={color}
        strokeWidth="2"
        {...STROKE}
      />
    </Svg>
  )
}
