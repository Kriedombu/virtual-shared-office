// 판단만 하는 함수 — Electron을 가져오지 않는다(단위 시험이 Node에서 곧바로 부름 · test/policy.test.js)
// 허용 출처(DT-15 · DT-23 · 정할 것 2번) · IPC 검사(DT-18 · 정할 것 4번) · CSP 머리글 있음(DT-19 · 정할 것 5번) ·
// 다시 붙기 간격(DT-8 · DT-11 · 정할 것 6 · 7번) · 앱 메뉴(DT-7 · 정할 것 11번) · 기록에 남길 주소 꼴(DT-15 — 경로 · 쿼리 · 토큰을 찍지 않음)
import {
  CHANNELS,
  CREDENTIAL_MAX,
  RETRY_JITTER,
  RETRY_STEPS_MS,
} from "./values.js"

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"])

/**
 * 허용할 키오스크 출처 하나 — 뜰 때 한 번 정하고 실행 중 바꾸지 않는다(정할 것 2번).
 * 개발 실행: 이 기계(loopback)의 http · https 출처만 · 묶은 앱: https만 · loopback 아님(DT-2 · DT-23b).
 * 출처 꼴만 받는다 — 경로(「/」 말고) · 쿼리 · 조각 · 사용자 정보가 붙으면 거절
 * @param {string | undefined} raw
 * @param {{ packaged: boolean }} opts
 * @returns {{ ok: true, origin: string } | { ok: false, reason: string }}
 */
export function parseKioskOrigin(raw, { packaged }) {
  if (raw === undefined || raw.trim() === "")
    return { ok: false, reason: "missing" }
  let u
  try {
    u = new URL(raw)
  } catch {
    return { ok: false, reason: "malformed" }
  }
  if (u.username !== "" || u.password !== "")
    return { ok: false, reason: "credentials" }
  if (u.pathname !== "/" || u.search !== "" || u.hash !== "")
    return { ok: false, reason: "not-origin" }
  if (packaged) {
    if (u.protocol !== "https:") return { ok: false, reason: "not-https" }
    if (LOOPBACK.has(u.hostname)) return { ok: false, reason: "loopback" }
  } else {
    if (u.protocol !== "http:" && u.protocol !== "https:")
      return { ok: false, reason: "scheme" }
    if (!LOOPBACK.has(u.hostname)) return { ok: false, reason: "not-loopback" }
  }
  return { ok: true, origin: u.origin }
}

/**
 * 주소가 허용 출처와 완전히 같은가 — scheme · host · port를 URL로 풀어 견준다(접두 문자열로 견주지 않음 · 체크리스트 13)
 * @param {string} url
 * @param {string} origin
 */
export function isAllowedUrl(url, origin) {
  let u
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false
  if (u.username !== "" || u.password !== "") return false
  return u.origin === origin
}

/**
 * 기록에 남길 주소 꼴 — 출처(또는 스킴)만. 경로 · 쿼리 · 조각(토큰이 들 수 있음)을 찍지 않는다(DT-15a)
 * @param {string} url
 */
export function logUrl(url) {
  try {
    const u = new URL(url)
    return u.origin === "null" ? u.protocol : u.origin
  } catch {
    return "invalid"
  }
}

/**
 * n번째(0부터) 다시 시도까지 기다릴 시간 — 1 · 2 · 4 · 8 · 16 · 30초, 그 뒤 30초마다 · ±20%(D-010 2번)
 * @param {number} attempt
 * @param {() => number} [random]
 */
export function retryDelay(attempt, random = Math.random) {
  const steps = RETRY_STEPS_MS
  const base = steps[Math.min(attempt, steps.length - 1)] ?? 30_000
  const spread = (random() * 2 - 1) * RETRY_JITTER
  return Math.round(base * (1 + spread))
}

/**
 * 렌더러가 죽은 뒤 다시 띄우기까지 — 처음은 곧(0) · 이어 죽으면 다시 붙기 간격대로(정할 것 6번)
 * @param {number} streak 이어 죽은 수(이번 것 포함 · 1부터)
 * @param {() => number} [random]
 */
export function crashDelay(streak, random = Math.random) {
  return streak <= 1 ? 0 : retryDelay(streak - 2, random)
}

/** @type {ReadonlySet<string>} */
const ALLOWED_CHANNELS = new Set(Object.values(CHANNELS))
const CREDENTIAL_SHAPE = /^[A-Za-z0-9_-]+$/

/**
 * IPC 호출 하나를 검사 — ① 채널이 허용 목록인가 ② 보낸 프레임이 맨 위 프레임이고 출처가 허용 출처인가 ③ 입력 꼴(DT-18a).
 * 거절 까닭만 돌려준다(입력 원문을 돌려주거나 찍지 않음)
 * @param {string} channel
 * @param {{ origin: string | undefined, mainFrame: boolean }} sender
 * @param {readonly unknown[]} args
 * @param {string} allowedOrigin
 * @returns {{ ok: true, value?: string } | { ok: false, reason: "channel" | "frame" | "origin" | "input" }}
 */
export function checkCall(channel, sender, args, allowedOrigin) {
  if (!ALLOWED_CHANNELS.has(channel)) return { ok: false, reason: "channel" }
  if (!sender.mainFrame) return { ok: false, reason: "frame" }
  if (sender.origin !== allowedOrigin) return { ok: false, reason: "origin" }
  if (channel === CHANNELS.saveCredential) {
    const [value] = args
    if (
      args.length !== 1 ||
      typeof value !== "string" ||
      value.length === 0 ||
      value.length > CREDENTIAL_MAX ||
      !CREDENTIAL_SHAPE.test(value)
    )
      return { ok: false, reason: "input" }
    return { ok: true, value }
  }
  if (args.length !== 0) return { ok: false, reason: "input" }
  return { ok: true }
}

/**
 * 응답 머리글에 CSP가 있는가(이름은 대소문자 무관 · 값이 비지 않음 — DT-19a · 정할 것 5번)
 * @param {Record<string, string | string[]> | undefined} headers
 */
export function hasCsp(headers) {
  if (headers === undefined) return false
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() !== "content-security-policy") continue
    const values = Array.isArray(value) ? value : [value]
    if (values.some((v) => typeof v === "string" && v.trim() !== ""))
      return true
  }
  return false
}

/** 앱 메뉴에 두지 않는 역할 — 창 닫기 · 끝내기 · 작게 · 가리기 · 전체 화면 풀기(정할 것 11번) + 그 역할을 품은 묶음 · 다시 읽기 · 개발자 도구 */
export const FORBIDDEN_ROLES = new Set([
  "close",
  "quit",
  "minimize",
  "hide",
  "hideothers",
  "togglefullscreen",
  "zoom",
  "reload",
  "forcereload",
  "toggledevtools",
  "appmenu",
  "filemenu",
  "viewmenu",
  "windowmenu",
])

/** 막을 단축키(정할 것 11번 — 창 닫기 · 끝내기 · 최소화 · 숨기기 · 전체 화면 전환. CmdOrCtrl은 맥 Cmd · Windows · Linux Ctrl, Ctrl+Cmd+F는 맥 전체 화면) — 메뉴 항목의 accelerator로 걸리면 안 됨 */
export const FORBIDDEN_ACCELERATORS = [
  "CmdOrCtrl+W",
  "CmdOrCtrl+Q",
  "CmdOrCtrl+M",
  "CmdOrCtrl+H",
  "Ctrl+Cmd+F",
]

/**
 * 앱 메뉴 틀 — 앱 이름 아래 「정보」 하나 + 편집(글 칸의 복사 · 붙여 넣기 단축키를 살림). 막을 역할 · 단축키는 넣지 않는다
 * @param {{ appName: string, edit: string }} labels
 * @returns {import("electron").MenuItemConstructorOptions[]}
 */
export function menuTemplate({ appName, edit }) {
  return [
    { label: appName, submenu: [{ role: "about" }] },
    {
      label: edit,
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
  ]
}

/**
 * 메뉴(틀 또는 Menu.getApplicationMenu()를 옮긴 꼴)에서 막을 역할 · 단축키를 찾는다 — 찾은 것 목록(빈 목록이면 통과)
 * @param {ReadonlyArray<{ role?: string | null, accelerator?: string | null, submenu?: unknown }>} items
 * @returns {string[]}
 */
export function forbiddenMenuItems(items) {
  /** @type {string[]} */
  const found = []
  const norm = (/** @type {string} */ a) => a.toLowerCase().replace(/\s+/g, "")
  const keys = new Set(
    FORBIDDEN_ACCELERATORS.flatMap((a) => [
      norm(a),
      norm(a.replace("CmdOrCtrl", "Command")),
      norm(a.replace("CmdOrCtrl", "Cmd")),
      norm(a.replace("Cmd", "Command")),
    ])
  )
  const walk = (
    /** @type {ReadonlyArray<{ role?: string | null, accelerator?: string | null, submenu?: unknown }>} */ list
  ) => {
    for (const it of list) {
      if (it.role && FORBIDDEN_ROLES.has(it.role.toLowerCase()))
        found.push(`role ${it.role}`)
      if (it.accelerator && keys.has(norm(it.accelerator)))
        found.push(`accelerator ${it.accelerator}`)
      const sub = /** @type {{ items?: unknown } | unknown[] | undefined} */ (
        it.submenu
      )
      const subItems = Array.isArray(sub)
        ? sub
        : sub && typeof sub === "object" && Array.isArray(sub.items)
          ? sub.items
          : []
      walk(subItems)
    }
  }
  walk(items)
  return found
}

/**
 * 전체 화면 자리 되돌리기 — 창 옮기기 잠금(movable: false)을 구현하지 않는 곳(Electron 문서 — X11)에서는 전체 화면 창도 옮겨진다(잰 것 — setPosition).
 * 전체 화면인데 창 자리가 화면 원점이 아니면 되돌릴 자리(화면 원점)를 · 아니면 null. 이름이 아니라 결과로 가린다
 * @param {{ fullScreen: boolean, bounds: { x: number, y: number }, display: { x: number, y: number } }} s
 * @returns {{ x: number, y: number } | null}
 */
export function fullScreenMoveBack({ fullScreen, bounds, display }) {
  if (!fullScreen) return null
  if (bounds.x === display.x && bounds.y === display.y) return null
  return { x: display.x, y: display.y }
}
