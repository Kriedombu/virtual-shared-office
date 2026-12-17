// 판정 표 06 U-1 — 상태 → tone 대응 함수. 형 검사(tsc)도 판정이다: 아래 expectTypeOf가 틀리면 tsc가 실패한다(억제 주석은 kuiLint가 막아 쓰지 않음)
// 시험 자료는 합성 유니언(packages/ui는 core에 기대지 않음 — U-12). 실제 core 타입(Power · CommandStatus · OccupancyView)의 표는 앱이 같은 함수로 만든다
import type { StatusTone } from "kriedombu-ui"
import { describe, expect, expectTypeOf, test } from "vitest"
import { toneMap, type Tone } from "./tone.ts"

/** kriedombu-ui 상태 역할 전부 — 빠지거나 더하면 형 오류(Record) */
const ROLES: Record<StatusTone, true> = {
  info: true,
  success: true,
  warning: true,
  danger: true,
  neutral: true,
}

// 합성 상태 유니언 — 명령 상태 일곱과 같은 개수
type Seven = "s1" | "s2" | "s3" | "s4" | "s5" | "s6" | "s7"

const seven = toneMap<Seven>({
  s1: "info",
  s2: "info",
  s3: "info",
  s4: "success",
  s5: "danger",
  s6: "warning",
  s7: "neutral",
})

describe("U-1 상태 색 — tone 대응", () => {
  test("U-1 값마다 정한 tone을 내고, 모두 kriedombu-ui 역할이다", () => {
    const keys: Seven[] = ["s1", "s2", "s3", "s4", "s5", "s6", "s7"]
    for (const k of keys) expect(Object.hasOwn(ROLES, seven(k)), k).toBe(true)
    expect(seven("s4")).toBe("success")
    expect(seven("s6")).toBe("warning")
  })

  test("U-1 색 값을 내지 않는다 — 결과는 역할 이름뿐(색 값 · 색 함수 · CSS 변수 없음)", () => {
    const out: Tone[] = (
      ["s1", "s2", "s3", "s4", "s5", "s6", "s7"] as const
    ).map(seven)
    for (const t of out) expect(t).toMatch(/^[a-z]+$/)
  })

  test("U-1 만든 뒤 넘긴 표를 바꿔도 대응은 그대로다", () => {
    const table = { on: "success", off: "neutral" } as const
    const power = toneMap<"on" | "off">({ ...table })
    expect(power("on")).toBe("success")
  })

  test("U-1 빠진 값 · 없는 값 · 역할 밖 tone · 상태 타입을 적지 않음은 형 오류(tsc가 판정)", () => {
    type Arg<K extends string> = Parameters<typeof toneMap<K>>[0]
    // 표의 형은 정확히 「값마다 tone 하나」 — 더한 키는 넘길 때 초과 속성 오류
    expectTypeOf<Arg<"on" | "off">>().toEqualTypeOf<{
      readonly on: Tone
      readonly off: Tone
    }>()
    // 빠진 값(off)
    expectTypeOf<{ on: "success" }>().not.toExtend<Arg<"on" | "off">>()
    // 역할 밖 tone(HeroUI 색 이름)
    expectTypeOf<{ on: "accent"; off: "neutral" }>().not.toExtend<
      Arg<"on" | "off">
    >()
    // 상태 타입을 적지 않음 · 넓은 string — 표 자리가 안내 글 형이 되어 어떤 표도 받지 않는다
    expectTypeOf<Arg<never>>().toBeString()
    expectTypeOf<Arg<string>>().toBeString()
    expectTypeOf<{ on: "success" }>().not.toExtend<Arg<string>>()
  })
})
