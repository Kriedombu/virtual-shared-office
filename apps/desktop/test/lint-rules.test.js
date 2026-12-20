// 정적 검사 규칙 단위 시험 — 위험 꼴마다 빨강 · 안전한 꼴은 초록(DT-1 · DT-22 · DT-25 — 체크리스트 2-4 · 6 · 8-12 · 15)
import { readFileSync } from "node:fs"
import { Linter } from "eslint"
import { describe, expect, it } from "vitest"
import config, { desktopRestrictions } from "../eslint.config.js"

const linter = new Linter({ configType: "flat" })
/** @param {string} code */
const lint = (code) =>
  linter
    .verify(
      code,
      [{ files: ["**/*.js"], rules: desktopRestrictions }],
      "src/x.js"
    )
    .map((m) => m.ruleId)

describe("desktopRestrictions", () => {
  it.each([
    [
      "nodeIntegration: true",
      "new W({ webPreferences: { nodeIntegration: true } })",
    ],
    [
      "nodeIntegrationInSubFrames: true",
      "x({ nodeIntegrationInSubFrames: true })",
    ],
    ["nodeIntegrationInWorker: true", "x({ nodeIntegrationInWorker: true })"],
    ["contextIsolation: false", "x({ contextIsolation: false })"],
    ["sandbox: false", "x({ sandbox: false })"],
    ["webSecurity: false", "x({ webSecurity: false })"],
    [
      "allowRunningInsecureContent: true",
      "x({ allowRunningInsecureContent: true })",
    ],
    ["experimentalFeatures: true", "x({ experimentalFeatures: true })"],
    ["webviewTag: true", "x({ webviewTag: true })"],
    ["enableBlinkFeatures", "x({ enableBlinkFeatures: 'A' })"],
    ["shell.openExternal", "electron.shell.openExternal('https://a.test')"],
    ["openExternal 키", "const { openExternal } = s"],
    ["shell 가져오기", "import { shell } from 'electron'"],
    ["<webview> 글", "const h = '<webview src=x>'"],
    ["<webview> 틀 글", "const h = `<WebView ${1}>`"],
    [
      "certificate-error 처리",
      "app.on('certificate-error', (e, w, u, er, c, cb) => cb(true))",
    ],
    [
      "ignore-certificate-errors 스위치",
      "app.commandLine.appendSwitch(`ignore-certificate-errors`)",
    ],
    [
      "setCertificateVerifyProc",
      "ses.setCertificateVerifyProc((r, cb) => cb(0))",
    ],
  ])("%s → 빨강", (_name, code) => {
    expect(lint(code)).toContain("no-restricted-syntax")
  })
  it.each([
    ["workspace 패키지", "import x from '@vso/core'"],
    ["kriedombu-ui", "import x from 'kriedombu-ui/button'"],
    ["앱 밖 파일", "import x from '../../packages/core/src/index.js'"],
  ])("%s 가져오기 → 빨강", (_name, code) => {
    expect(lint(code)).toContain("no-restricted-imports")
  })
  it("안전한 값은 초록", () => {
    expect(
      lint(
        "import { app } from 'electron'\nimport v from './values.js'\nx({ sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false })"
      )
    ).toEqual([])
  })
  it("패키지 설정이 src에 이 규칙을 건다", () => {
    const entry = config.find((c) => c.rules === desktopRestrictions)
    expect(entry?.files).toEqual(["src/**/*.{js,cjs}"])
  })
})

describe("의존(DT-1 — workspace 패키지를 쓰지 않음 · Electron 판 고정 DT-26)", () => {
  const pkg = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8")
  )
  it("실행 의존 없음 · 개발 의존의 workspace는 config 하나", () => {
    expect(pkg.dependencies ?? {}).toEqual({})
    const ws = Object.entries(pkg.devDependencies).filter(([, v]) =>
      String(v).startsWith("workspace:")
    )
    expect(ws.map(([n]) => n)).toEqual(["@vso/config"])
  })
  it("electron은 패치 판까지 못 박음", () => {
    expect(pkg.devDependencies.electron).toMatch(/^\d+\.\d+\.\d+$/)
  })
  it("묶는 도구(Forge · Fuses)도 패치 판까지 못 박음(정할 것 1번)", () => {
    const tools = Object.entries(pkg.devDependencies).filter(([n]) =>
      /^@electron(-forge)?\//.test(n)
    )
    expect(tools.map(([n]) => n).sort()).toEqual([
      "@electron-forge/core",
      "@electron-forge/maker-zip",
      "@electron-forge/plugin-fuses",
      "@electron/fuses",
    ])
    for (const [, v] of tools) expect(v).toMatch(/^\d+\.\d+\.\d+$/)
  })
})
