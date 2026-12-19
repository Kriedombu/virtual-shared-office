// RouterLink가 AppLink 전용 칸(prefetch · scroll)을 <a>에 흘리지 않는지 — 흘리면 React 개발 모드가
// 「non-boolean attribute」 경고를 낸다(마크업에는 찍히지 않으므로 경고를 센다 · 판정 표 09 W-3 빠른 확인)
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import { RouterLink } from "./router-link.tsx"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("RouterLink", () => {
  it("prefetch · scroll · replace를 DOM 속성으로 내지 않고 React 경고도 없다", () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {})
    const html = renderToStaticMarkup(
      createElement(
        RouterLink,
        { href: "/rooms", prefetch: false, scroll: false, replace: true },
        "방"
      )
    )
    expect(html).toBe('<a href="/rooms">방</a>')
    expect(warn).not.toHaveBeenCalled()
  })
})
