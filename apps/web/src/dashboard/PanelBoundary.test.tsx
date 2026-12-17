// @vitest-environment happy-dom
// 판정 표 07 W1-33 — 패널 하나가 던져도 그 패널만 오류 경계 글 · 나머지 패널은 그대로 갱신된다
import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { messages } from "../messages.ts"
import { PanelBoundary } from "./PanelBoundary.tsx"

afterEach(cleanup)

function Value({ n, fail }: { readonly n: number; readonly fail?: boolean }) {
  if (fail) throw new Error("panel failed")
  return <output>{`v${n}`}</output>
}

test("W1-33 패널 하나만 실패 — 다른 패널은 갱신되고 실패한 패널만 다시 시도", async () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {})
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
  const view = (n: number, fail: boolean) => (
    <>
      <PanelBoundary>
        <Value n={n} />
      </PanelBoundary>
      <PanelBoundary>
        <Value n={n} fail={fail} />
      </PanelBoundary>
    </>
  )
  const { rerender } = render(view(1, true))
  expect(screen.getByText("v1")).toBeTruthy()
  expect(screen.getAllByText(messages.dashboard.panelFailed)).toHaveLength(1)
  rerender(view(2, true))
  expect(screen.getByText("v2")).toBeTruthy()
  expect(screen.getAllByText(messages.dashboard.panelFailed)).toHaveLength(1)
  // 실패가 풀린 뒤 다시 시도 → 그 패널도 그린다
  rerender(view(3, false))
  await act(async () => {
    screen.getByRole("button").click()
  })
  expect(screen.getAllByText("v3")).toHaveLength(2)
  expect(screen.queryByText(messages.dashboard.panelFailed)).toBeNull()
  quiet.mockRestore()
  warn.mockRestore()
})
