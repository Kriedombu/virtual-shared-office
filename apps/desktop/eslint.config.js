import globals from "globals"
import { base } from "@vso/config/eslint"

// 데스크톱 — 공통 설정 + Electron 위험 꼴 막기(판정 표 12 DT-25 — 체크리스트 2-4 · 6 · 8-12 · 15) + workspace 패키지 가져오기 막기(DT-1)
// 값으로 막는 것은 글자 그대로 적힌 꼴만 잡는다 — 실제로 걸린 값은 개발 실행 시험이 getLastWebPreferences()로 읽는다(DT-14a · DT-22a)
/** @param {string} key @param {boolean} value @param {string} why */
const danger = (key, value, why) => ({
  selector: `Property[key.name='${key}'][value.value=${value}]`,
  message: `${key}: ${value} — ${why}`,
})
/** @type {import("eslint").Linter.RulesRecord} */
export const desktopRestrictions = {
  "no-restricted-syntax": [
    "error",
    danger("nodeIntegration", true, "렌더러에 Node를 열지 않는다(DT-14)"),
    danger("nodeIntegrationInSubFrames", true, "DT-14"),
    danger("nodeIntegrationInWorker", true, "DT-14"),
    danger("contextIsolation", false, "격리를 끄지 않는다(DT-14)"),
    danger("sandbox", false, "샌드박스를 끄지 않는다(DT-14)"),
    danger("webSecurity", false, "같은 출처 정책을 끄지 않는다(DT-22)"),
    danger("allowRunningInsecureContent", true, "DT-22"),
    danger("experimentalFeatures", true, "DT-22"),
    danger("webviewTag", true, "<webview>를 쓰지 않는다(DT-22)"),
    {
      selector: "Property[key.name='enableBlinkFeatures']",
      message: "enableBlinkFeatures를 쓰지 않는다(DT-22 · 체크리스트 9)",
    },
    {
      selector: "MemberExpression[property.name='openExternal']",
      message:
        "shell.openExternal을 쓰지 않는다(DT-16 · DT-25 · 체크리스트 15)",
    },
    {
      selector: "Property[key.name='openExternal']",
      message: "shell.openExternal을 쓰지 않는다(DT-25)",
    },
    {
      selector: "ImportSpecifier[imported.name='shell']",
      message: "electron shell을 가져오지 않는다(DT-25)",
    },
    {
      selector:
        "Literal[value=/<webview/i], TemplateElement[value.raw=/<webview/i]",
      message: "<webview>를 쓰지 않는다(DT-22 · DT-25)",
    },
    // 인증서 오류를 받아 주는 길 — 묶은 앱 시험은 시험 쪽 실행 인자로만 시험 인증서를 믿는다(검증 기록 12 §14 · DT-23b)
    {
      selector:
        "Literal[value=/certificate-error|ignore-certificate-errors/i], TemplateElement[value.raw=/certificate-error|ignore-certificate-errors/i]",
      message:
        "인증서 오류를 받아 주지 않는다 — certificate-error 처리 · ignore-certificate-errors 스위치(DT-23 · 체크리스트 1)",
    },
    {
      selector: "MemberExpression[property.name='setCertificateVerifyProc']",
      message: "인증서 확인을 바꾸지 않는다(DT-23 · 체크리스트 1)",
    },
  ],
  "no-restricted-imports": [
    "error",
    {
      patterns: [
        {
          group: ["@vso/*", "kriedombu-ui", "kriedombu-ui/*"],
          message:
            "desktop은 workspace 패키지 · kriedombu-ui를 가져오지 않는다(DT-1 · apps/desktop CLAUDE.md)",
        },
        {
          regex: "^(\\.\\./){2,}",
          message: "앱 폴더 밖 파일을 가져오지 않는다(DT-1)",
        },
      ],
    },
  ],
}

export default [
  ...base(),
  {
    files: ["src/**/*.{js,cjs}"],
    languageOptions: { globals: globals.node },
    rules: desktopRestrictions,
  },
  {
    // 샌드박스 preload는 CommonJS(require는 electron 일부만)
    files: ["src/**/*.cjs"],
    languageOptions: { sourceType: "commonjs" },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // 개발 실행 시험 — page.evaluate로 창 안에서 도는 함수를 함께 둔다
    files: ["test/**/*.{js,mjs}"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
]
