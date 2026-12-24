// @vitest-environment happy-dom
// 끊긴 요청의 결과가 새 요청의 상태를 덮지 않는다 — StrictMode는 효과를 한 번 걷었다 다시 건다(개발) · 「다시 시도」도 앞 요청을 끊는다
import { act, renderHook } from "@testing-library/react"
import { StrictMode, type ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useServerStatus } from "./server.ts"

/** 끊기 전에는 끝나지 않는 요청 — 끊으면 실패로 끝난다(브라우저 fetch와 같음) */
function hangingFetch() {
  return vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError"))
        )
      })
  )
}

const strict = ({ children }: { children: ReactNode }) => (
  <StrictMode>{children}</StrictMode>
)

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("useServerStatus", () => {
  it("StrictMode에서 걷힌 첫 요청이 「닿지 않음」으로 덮지 않는다", async () => {
    vi.stubGlobal("fetch", hangingFetch())
    const { result } = renderHook(() => useServerStatus(""), {
      wrapper: strict,
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current.phase).toBe("checking")
  })
  it("다시 시도 — 앞 요청을 끊어도 새 요청은 「확인 중」", async () => {
    vi.stubGlobal("fetch", hangingFetch())
    const { result } = renderHook(() => useServerStatus(""))
    act(() => result.current.retry())
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(result.current.phase).toBe("checking")
  })
})
