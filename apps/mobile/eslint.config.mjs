import { base } from "@vso/config/eslint"
import { mobileParts } from "@vso/config/eslint-parts"

// 이 앱만의 막음 둘(D-051):
// - 실시간 어댑터는 확장자 없이 가져온다 — 「./adapter.ts」로 적으면 Metro가 ios · android에서 adapter.native.ts를 고르지 못해 브라우저 어댑터가 들어간다(check:boundary가 본 일)
// - SVG의 CSS 읽기에 닿지 않는다 — 감사에서 무시한 css-what 셋 · domutils 여섯의 전제(QR 로고 logoSVG · react-native-svg/css 금지)
const ADAPTER_MESSAGE =
  "실시간 어댑터는 「./adapter」로(확장자 없이) — Metro가 플랫폼 파일(adapter.native.ts)을 고르게(D-051)"
const SVG_CSS_MESSAGE =
  "SVG의 CSS 읽기(react-native-svg/css · QR logoSVG)를 쓰지 않는다 — 감사에서 무시한 css-what 셋 · domutils 여섯의 전제(D-051)"
// M-4 알림(판정 표 20 · D-061):
// - 알림 파일도 확장자 없이 「./notify-os」로 — 웹 내보내기에 알림 패키지가 들어가지 않게(NT-22)
// - 알림 패키지는 notify-os.native.ts 한 곳에서만 가져온다
// - 서버 푸시 토큰을 받는 함수를 쓰지 않는다 — 앱이 내는 로컬 알림만(NT-8 · Expo Go는 서버 푸시를 지원하지 않음)
const NOTIFY_FILE_MESSAGE =
  "알림은 「./notify-os」로(확장자 없이) — Metro가 notify-os.native.ts를 고르게 · 웹 번들에 알림 패키지가 들어가지 않게(판정 표 20 NT-22)"
const NOTIFY_PACKAGE_MESSAGE =
  "expo-notifications는 src/notify-os.native.ts에서만 가져온다(판정 표 20 NT-22)"
const PUSH_TOKEN_MESSAGE =
  "서버 푸시 토큰을 받지 않는다 — 앱이 내는 로컬 알림만(판정 표 20 NT-8)"
const PUSH_TOKEN =
  "/^(getExpoPushTokenAsync|getDevicePushTokenAsync|addPushTokenListener)$/"
const notifyPackage = {
  selector: "ImportDeclaration[source.value='expo-notifications']",
  message: NOTIFY_PACKAGE_MESSAGE,
}
const appSelectors = [
  {
    selector:
      "ImportDeclaration[source.value=/\\/adapter(?:\\.native)?\\.ts$/]",
    message: ADAPTER_MESSAGE,
  },
  {
    selector:
      "ImportDeclaration[source.value=/\\/notify-os(?:\\.native)?\\.ts$/]",
    message: NOTIFY_FILE_MESSAGE,
  },
  {
    selector: `MemberExpression[property.name=${PUSH_TOKEN}]`,
    message: PUSH_TOKEN_MESSAGE,
  },
  {
    selector: `ImportSpecifier[imported.name=${PUSH_TOKEN}]`,
    message: PUSH_TOKEN_MESSAGE,
  },
  { selector: `Identifier[name=${PUSH_TOKEN}]`, message: PUSH_TOKEN_MESSAGE },
  {
    selector: "ImportDeclaration[source.value=/^react-native-svg\\/css/]",
    message: SVG_CSS_MESSAGE,
  },
  { selector: 'JSXAttribute[name.name="logoSVG"]', message: SVG_CSS_MESSAGE },
]

const parts = mobileParts()
const withSelectors = (p, selectors) => ({
  ...p,
  rules: {
    ...p.rules,
    "no-restricted-syntax": [...p.rules["no-restricted-syntax"], ...selectors],
  },
})
export default [
  ...base(),
  ...parts.map((p, i) =>
    i === 0 ? withSelectors(p, [...appSelectors, notifyPackage]) : p
  ),
  // 알림 패키지를 가져오는 한 곳
  {
    ...withSelectors(parts[0], appSelectors),
    files: ["src/notify-os.native.ts"],
  },
  // 설정 플러그인 — Expo가 require로 부르는 CommonJS(D-121 · 앱 번들에 들지 않고 prebuild · 지문만 읽음)
  {
    files: ["plugins/**/*.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { require: "readonly", module: "writable" },
    },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
]
