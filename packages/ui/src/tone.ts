// 판정 표 06 U-1 — 상태 → tone 대응. 색 값이 아니라 kriedombu-ui의 역할 이름(StatusTone)만 낸다(5-2 1번)
// 상태 값(기기 · 명령 일곱 · 재실 셋)은 core의 타입이다. packages/ui는 core에 기대지 않으므로(레포 CLAUDE.md 의존 그림 — ui → tokens만, 판정 표 U-12)
// 대응 표는 앱이 core 타입을 K로 적어 만든다: toneMap<CommandStatus>({ … }). 빠진 값 · 없는 값 · 역할 밖 tone은 형 오류(D-022 — 값을 손으로 다시 적지 않음)
import type { StatusTone } from "kriedombu-ui"

/** kriedombu-ui 상태 역할 — info · success · warning · danger · neutral */
export type Tone = StatusTone

/** K의 값마다 tone 하나 — 빠지거나 더한 키는 형 오류 */
export type ToneTable<K extends string> = { readonly [P in K]: Tone }

/** K를 적지 않았거나(never) 넓은 string이면 표 자리에 이 글이 형으로 선다 */
type NeedsUnion<K extends string> = [K] extends [never]
  ? "toneMap<상태 유니언>()처럼 상태 타입을 적습니다"
  : string extends K
    ? "넓은 string이 아니라 값 유니언(core 타입)을 적습니다"
    : ToneTable<K>

/**
 * 상태 유니언 K의 tone 대응 함수. K는 추론하지 않는다(NoInfer) — 앱이 core 타입을 적어야 빠진 값이 형 오류가 된다
 * @example const commandTone = toneMap<CommandStatus>({ sent: "info", … })
 */
export function toneMap<K extends string = never>(
  table: NeedsUnion<NoInfer<K>>
): (key: K) => Tone {
  const frozen = Object.freeze({ ...(table as ToneTable<K>) })
  return (key) => frozen[key]
}
