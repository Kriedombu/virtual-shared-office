// 판정 표 06 U-10 · U-11 — packages/ui에는 CSS 파일을 두지 않는다
// 색 · 크기 숫자 검사(U-10)는 ESLint가 .ts/.tsx를 보고, 패키지 부품 덮기(U-11)는 kriedombu-ui check가 본다.
// CSS 파일은 두 도구 모두 색 · 크기를 보지 않으므로 아예 두지 않는다 — 모양은 kriedombu-ui 부품 · 테마 변수 · 밀도 토큰으로만
import { expect, test } from "vitest"

test("U-10 packages/ui의 src · sample에 CSS 파일이 없다", () => {
  const css = Object.keys(
    import.meta.glob([
      "../src/**/*.{css,scss,sass,less}",
      "../sample/**/*.{css,scss,sass,less}",
      "!../sample/dist/**",
    ])
  )
  expect(css).toEqual([])
})
