// 판단 함수 단위 시험 — 허용 출처(DT-15 · DT-23) · IPC 검사(DT-18) · CSP 있음(DT-19) · 다시 붙기 간격(DT-8 · DT-11) · 메뉴(DT-7)
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import {
  checkCall,
  crashDelay,
  forbiddenMenuItems,
  fullScreenMoveBack,
  hasCsp,
  isAllowedUrl,
  logUrl,
  menuTemplate,
  parseKioskOrigin,
  retryDelay,
} from "../src/policy.js"
import { BRIDGE_FUNCTIONS, BRIDGE_NAME, CHANNELS } from "../src/values.js"

const ORIGIN = "http://127.0.0.1:5175"
const TOP = { origin: ORIGIN, mainFrame: true }
const CRED = "A".repeat(43)

describe("parseKioskOrigin — 허용 출처 하나(정할 것 2번)", () => {
  it("개발 실행은 이 기계의 http · https만", () => {
    expect(
      parseKioskOrigin("http://127.0.0.1:5175", { packaged: false })
    ).toEqual({
      ok: true,
      origin: ORIGIN,
    })
    expect(
      parseKioskOrigin("http://localhost:4000/", { packaged: false }).ok
    ).toBe(true)
    expect(parseKioskOrigin("http://[::1]:4000", { packaged: false }).ok).toBe(
      true
    )
    expect(
      parseKioskOrigin("http://example.test", { packaged: false })
    ).toEqual({
      ok: false,
      reason: "not-loopback",
    })
    expect(parseKioskOrigin("file:///tmp/x", { packaged: false }).ok).toBe(
      false
    )
  })
  it("묶은 앱은 https만 · loopback 아님(DT-23b)", () => {
    expect(
      parseKioskOrigin("https://kiosk.example.test", { packaged: true }).ok
    ).toBe(true)
    expect(
      parseKioskOrigin("http://kiosk.example.test", { packaged: true })
    ).toEqual({
      ok: false,
      reason: "not-https",
    })
    expect(parseKioskOrigin("https://127.0.0.1", { packaged: true })).toEqual({
      ok: false,
      reason: "loopback",
    })
  })
  it("출처 꼴만 — 경로 · 쿼리 · 조각 · 사용자 정보 · 빈 값 · 깨진 값 거절", () => {
    for (const [raw, reason] of [
      [undefined, "missing"],
      ["  ", "missing"],
      ["not a url", "malformed"],
      ["http://u:p@127.0.0.1:5175", "credentials"],
      ["http://127.0.0.1:5175/kiosk", "not-origin"],
      ["http://127.0.0.1:5175/?a=1", "not-origin"],
      ["http://127.0.0.1:5175/#x", "not-origin"],
    ])
      expect(parseKioskOrigin(raw, { packaged: false })).toEqual({
        ok: false,
        reason,
      })
  })
})

describe("isAllowedUrl — 출처가 완전히 같을 때만(DT-15a · 체크리스트 13)", () => {
  it("같은 출처의 경로 · 쿼리는 됨", () => {
    expect(isAllowedUrl(`${ORIGIN}/`, ORIGIN)).toBe(true)
    expect(isAllowedUrl(`${ORIGIN}/a?b=c#d`, ORIGIN)).toBe(true)
  })
  it("접두만 같은 꼴 · 다른 포트 · 다른 스킴 · 사용자 정보 · 깨진 주소는 거절", () => {
    for (const url of [
      `${ORIGIN}@attacker.example/`,
      `${ORIGIN}.attacker.example/`,
      "http://127.0.0.1.attacker.example:5175/",
      "http://127.0.0.1:51750/",
      "http://localhost:5175/",
      "https://127.0.0.1:5175/",
      "http://u@127.0.0.1:5175/",
      "file:///etc/hosts",
      "javascript:alert(1)",
      "vso-desktop://notice/",
      "::",
    ])
      expect(isAllowedUrl(url, ORIGIN), url).toBe(false)
  })
})

describe("logUrl — 기록에는 출처만(DT-15a · DT-20)", () => {
  it("경로 · 쿼리 · 조각을 찍지 않음", () => {
    expect(logUrl("https://a.example.test/p?token=secret#x")).toBe(
      "https://a.example.test"
    )
    expect(logUrl("javascript:alert(1)")).toBe("javascript:")
    expect(logUrl("::")).toBe("invalid")
  })
})

describe("retryDelay · crashDelay — 1 · 2 · 4 · 8 · 16 · 30초 · 그 뒤 30초 · ±20%(D-010 2번)", () => {
  it("흔들기 없음(가운데)이면 단계 값 그대로", () => {
    const mid = () => 0.5
    expect([0, 1, 2, 3, 4, 5, 6, 20].map((n) => retryDelay(n, mid))).toEqual([
      1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000,
    ])
  })
  it("흔들기 끝 값은 ±20%", () => {
    expect(retryDelay(0, () => 0)).toBe(800)
    expect(retryDelay(0, () => 1)).toBe(1200)
    expect(retryDelay(5, () => 0)).toBe(24000)
  })
  it("렌더러 죽음 — 처음은 곧 · 이어지면 간격대로(정할 것 6번)", () => {
    const mid = () => 0.5
    expect([1, 2, 3, 4].map((s) => crashDelay(s, mid))).toEqual([
      0, 1000, 2000, 4000,
    ])
  })
})

describe("checkCall — 채널 · 프레임 · 출처 · 입력(DT-18a)", () => {
  it("허용 꼴은 통과", () => {
    expect(checkCall(CHANNELS.saveCredential, TOP, [CRED], ORIGIN)).toEqual({
      ok: true,
      value: CRED,
    })
    expect(checkCall(CHANNELS.loadCredential, TOP, [], ORIGIN)).toEqual({
      ok: true,
    })
    expect(checkCall(CHANNELS.clearCredential, TOP, [], ORIGIN)).toEqual({
      ok: true,
    })
  })
  it("모르는 채널 · 하위 프레임 · 다른 출처는 거절", () => {
    expect(checkCall("vso:shell:open", TOP, [], ORIGIN)).toEqual({
      ok: false,
      reason: "channel",
    })
    expect(
      checkCall(
        CHANNELS.loadCredential,
        { origin: ORIGIN, mainFrame: false },
        [],
        ORIGIN
      )
    ).toEqual({ ok: false, reason: "frame" })
    for (const origin of [
      "vso-desktop://notice",
      "http://127.0.0.1:1",
      undefined,
      "null",
    ])
      expect(
        checkCall(
          CHANNELS.loadCredential,
          { origin, mainFrame: true },
          [],
          ORIGIN
        )
      ).toEqual({ ok: false, reason: "origin" })
  })
  it("입력 꼴이 다르면 거절 — 원문을 돌려주지 않음", () => {
    for (const args of [
      [],
      [""],
      ["A".repeat(44)],
      ["a b"],
      ["a/b"],
      ["a=b"],
      [42],
      [{ value: CRED }],
      [CRED, CRED],
    ]) {
      const r = checkCall(CHANNELS.saveCredential, TOP, args, ORIGIN)
      expect(r).toEqual({ ok: false, reason: "input" })
      expect(JSON.stringify(r)).not.toContain(CRED)
    }
    expect(checkCall(CHANNELS.loadCredential, TOP, ["x"], ORIGIN)).toEqual({
      ok: false,
      reason: "input",
    })
  })
})

describe("hasCsp — 머리글 이름 대소문자 무관 · 빈 값 아님(DT-19a)", () => {
  it("판단", () => {
    expect(hasCsp({ "Content-Security-Policy": ["default-src 'self'"] })).toBe(
      true
    )
    expect(hasCsp({ "content-security-policy": "default-src 'self'" })).toBe(
      true
    )
    expect(hasCsp({ "content-security-policy": [" "] })).toBe(false)
    expect(
      hasCsp({ "content-security-policy-report-only": ["default-src 'self'"] })
    ).toBe(false)
    expect(hasCsp({})).toBe(false)
    expect(hasCsp(undefined)).toBe(false)
  })
})

describe("메뉴 — 막을 역할 · 단축키가 없음(DT-7a · 정할 것 11번)", () => {
  it("앱 메뉴 틀에는 없음", () => {
    expect(
      forbiddenMenuItems(menuTemplate({ appName: "키오스크", edit: "편집" }))
    ).toEqual([])
  })
  it("넣으면 찾음(역할 · 단축키 · 안쪽 메뉴)", () => {
    expect(
      forbiddenMenuItems([
        { role: "quit" },
        { submenu: [{ role: "close" }, { accelerator: "Command+W" }] },
        {
          submenu: {
            items: [
              { accelerator: "Ctrl+Command+F" },
              { role: "toggleDevTools" },
            ],
          },
        },
      ])
    ).toEqual([
      "role quit",
      "role close",
      "accelerator Command+W",
      "accelerator Ctrl+Command+F",
      "role toggleDevTools",
    ])
  })
})

describe("preload — 이름 하나 · 함수 셋 · 채널 글이 values와 같음(DT-17a)", () => {
  const src = readFileSync(
    new URL("../src/preload.cjs", import.meta.url),
    "utf8"
  )
  it("내보내는 이름 · 함수 · 채널", () => {
    expect(
      [...src.matchAll(/exposeInMainWorld\(\s*"([^"]+)"/g)].map((m) => m[1])
    ).toEqual([BRIDGE_NAME])
    expect([...src.matchAll(/^\s*(\w+):\s*\(/gm)].map((m) => m[1])).toEqual([
      ...BRIDGE_FUNCTIONS,
    ])
    expect([...src.matchAll(/"(vso:[^"]+)"/g)].map((m) => m[1])).toEqual(
      BRIDGE_FUNCTIONS.map((f) => CHANNELS[f])
    )
    expect(src).not.toMatch(
      /ipcRenderer\.(send|on|sendSync)\b|require\("(?!electron")/
    )
  })
})

describe("fullScreenMoveBack — 전체 화면 창이 옮겨졌을 때만 화면 원점으로(DT-6)", () => {
  const display = { x: 0, y: 0 }
  it.each([
    [
      { fullScreen: true, bounds: { x: 40, y: 40 } },
      { x: 0, y: 0 },
    ],
    [{ fullScreen: true, bounds: { x: 0, y: 0 } }, null],
    [{ fullScreen: false, bounds: { x: 40, y: 40 } }, null],
  ])("%o → %o", (s, want) => {
    expect(fullScreenMoveBack({ ...s, display })).toEqual(want)
  })
  it("둘째 화면(원점이 0이 아님)도 그 화면 원점으로", () => {
    expect(
      fullScreenMoveBack({
        fullScreen: true,
        bounds: { x: 1920, y: 40 },
        display: { x: 1920, y: 0 },
      })
    ).toEqual({ x: 1920, y: 0 })
  })
})
