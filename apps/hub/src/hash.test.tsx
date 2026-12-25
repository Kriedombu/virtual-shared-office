// @vitest-environment happy-dom
// 해시 자리로 들어오면 그린 뒤 그 패널로 — 서버 알림 높이가 바뀌면 다시 · 사람이 스크롤하면 그만(D-104)
import { renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useHashTarget } from "./hash.ts"

let target: HTMLElement
let into: ReturnType<typeof vi.fn>

beforeEach(() => {
  target = document.createElement("div")
  target.id = "mobile"
  into = vi.fn()
  target.scrollIntoView = into as unknown as HTMLElement["scrollIntoView"]
  document.body.append(target)
})
afterEach(() => {
  target.remove()
  history.replaceState(null, "", "/")
})

describe("useHashTarget", () => {
  it("#mobile로 들어오면 그린 뒤 그 패널로 옮김", () => {
    history.replaceState(null, "", "/#mobile")
    renderHook(() => useHashTarget("checking"))
    expect(into).toHaveBeenCalledTimes(1)
    expect(into).toHaveBeenCalledWith({ block: "start" })
  })
  it("해시가 없으면 옮기지 않음", () => {
    renderHook(() => useHashTarget("checking"))
    expect(into).not.toHaveBeenCalled()
  })
  it("알림이 바뀌면 다시 맞추고, 사람이 스크롤한 뒤에는 그만둠", () => {
    history.replaceState(null, "", "/#mobile")
    const { rerender } = renderHook(({ k }) => useHashTarget(k), {
      initialProps: { k: "checking" },
    })
    rerender({ k: "waking" })
    expect(into).toHaveBeenCalledTimes(2)
    dispatchEvent(new Event("wheel"))
    rerender({ k: "ready" })
    expect(into).toHaveBeenCalledTimes(2)
  })
})
