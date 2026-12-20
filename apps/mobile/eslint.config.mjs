import { base } from "@vso/config/eslint"
import { mobileParts } from "@vso/config/eslint-parts"

// 이 앱만의 막음 둘(D-051):
// - 실시간 어댑터는 확장자 없이 가져온다 — 「./adapter.ts」로 적으면 Metro가 ios · android에서 adapter.native.ts를 고르지 못해 브라우저 어댑터가 들어간다(check:boundary가 본 일)
// - SVG의 CSS 읽기에 닿지 않는다 — 감사에서 무시한 css-what 셋의 전제(QR 로고 logoSVG · react-native-svg/css 금지)
const ADAPTER_MESSAGE =
  "실시간 어댑터는 「./adapter」로(확장자 없이) — Metro가 플랫폼 파일(adapter.native.ts)을 고르게(D-051)"
const SVG_CSS_MESSAGE =
  "SVG의 CSS 읽기(react-native-svg/css · QR logoSVG)를 쓰지 않는다 — 감사에서 무시한 css-what 셋의 전제(D-051)"
const appSelectors = [
  {
    selector:
      "ImportDeclaration[source.value=/\\/adapter(?:\\.native)?\\.ts$/]",
    message: ADAPTER_MESSAGE,
  },
  {
    selector: "ImportDeclaration[source.value=/^react-native-svg\\/css/]",
    message: SVG_CSS_MESSAGE,
  },
  { selector: 'JSXAttribute[name.name="logoSVG"]', message: SVG_CSS_MESSAGE },
]

const parts = mobileParts()
export default [
  ...base(),
  ...parts.map((p, i) =>
    i === 0
      ? {
          ...p,
          rules: {
            ...p.rules,
            "no-restricted-syntax": [
              ...p.rules["no-restricted-syntax"],
              ...appSelectors,
            ],
          },
        }
      : p
  ),
]
