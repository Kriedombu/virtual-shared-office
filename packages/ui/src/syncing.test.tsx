// @vitest-environment happy-dom
// 판정 표 06 U-6 — 「다시 맞추는 중」 표시 · 제어 잠금 신호 · 반쯤 바뀐 값을 보이지 않음
import { cleanup, render, screen } from "@testing-library/react"
import { Button } from "kriedombu-ui"
import { afterEach, describe, expect, expectTypeOf, test } from "vitest"
import {
  ControlLock,
  SyncingNotice,
  useControlLock,
  useHeldWhileSyncing,
} from "./index.ts"

afterEach(cleanup)

function TurnOn() {
  const locked = useControlLock()
  return <Button isDisabled={locked}>켜기</Button>
}

function Shown({
  value,
  syncing,
  source = "server",
}: {
  value: string | undefined
  syncing: boolean
  source?: string
}) {
  return (
    <output>
      {useHeldWhileSyncing(value, syncing, source) ?? "불러오는 중"}
    </output>
  )
}

describe("U-6 다시 맞추는 중", () => {
  test("U-6 맞추는 동안만 진행 글(BusyNote)을 보인다", () => {
    const { container, rerender } = render(
      <SyncingNotice
        syncing
        title="다시 맞추는 중입니다"
        note="전체 상태를 받는 중입니다"
      />
    )
    expect(
      container.querySelector('[data-part="syncing"]')?.textContent
    ).toContain("다시 맞추는 중입니다")
    rerender(<SyncingNotice syncing={false} title="다시 맞추는 중입니다" />)
    expect(container.textContent).toBe("")
  })

  test("U-6 잠금 신호 — 안의 제어 단추가 잠기고 풀리며, 겹친 잠금은 바깥이 이긴다", () => {
    const view = (outer: boolean, inner: boolean) => (
      <ControlLock locked={outer}>
        <ControlLock locked={inner}>
          <TurnOn />
        </ControlLock>
      </ControlLock>
    )
    const { rerender } = render(view(false, true))
    const button = () => screen.getByRole("button", { name: "켜기" })
    expect(button().hasAttribute("disabled")).toBe(true)
    rerender(view(false, false))
    expect(button().hasAttribute("disabled")).toBe(false)
    rerender(view(true, false))
    expect(button().hasAttribute("disabled")).toBe(true)
  })

  test("U-6 맞추는 중에 넘어온 값은 보이지 않고, 끝나면 마지막 값으로 한 번에 바뀐다", () => {
    const { container, rerender } = render(
      <Shown value="세대 1 · 켜짐" syncing={false} />
    )
    rerender(<Shown value="세대 2 · 반쯤" syncing />)
    expect(container.textContent).toBe("세대 1 · 켜짐")
    rerender(<Shown value="세대 2 · 꺼짐" syncing />)
    expect(container.textContent).toBe("세대 1 · 켜짐")
    rerender(<Shown value="세대 2 · 꺼짐" syncing={false} />)
    expect(container.textContent).toBe("세대 2 · 꺼짐")
    // 끝난 뒤에는 오는 대로
    rerender(<Shown value="세대 2 · 켜짐" syncing={false} />)
    expect(container.textContent).toBe("세대 2 · 켜짐")
  })

  test("U-6 다른 출처(로컬 시뮬레이션)에서 붙잡은 값은 서버로 돌아와 맞추는 동안 내지 않는다 — 지금 값(없으면 불러오는 중)", () => {
    const { container, rerender } = render(
      <Shown value="세대 local · 켜짐" syncing={false} source="local" />
    )
    // 서버로 돌아옴 — realtime이 로컬 값을 버려 지금 값은 없음 · 맞추는 중
    rerender(<Shown value={undefined} syncing source="server" />)
    expect(container.textContent).toBe("불러오는 중")
    rerender(<Shown value="세대 3 · 꺼짐" syncing={false} source="server" />)
    expect(container.textContent).toBe("세대 3 · 꺼짐")
    // 같은 출처(서버 → 끊김 → 서버)는 그대로 붙잡는다
    rerender(<Shown value={undefined} syncing source="server" />)
    expect(container.textContent).toBe("세대 3 · 꺼짐")
  })

  test("U-6 출처는 반드시 넘긴다(형 · tsc가 판정)", () => {
    expectTypeOf(useHeldWhileSyncing).parameters.toEqualTypeOf<
      [unknown, boolean, string]
    >()
  })
})
