// 개발 실행 시험 도구 — Playwright `_electron`으로 소스의 main(apps/desktop)을 띄운다(판정 표 12 층 「desktop·개발」 · 0-나 5-15)
// - 앱마다 새 앱 데이터 폴더(VSO_DESKTOP_USER_DATA — 개발 실행에서만 읽음) · 허용 출처는 VSO_KIOSK_URL(뜰 때 한 번 — 정할 것 2번)
// - 메인 기록(표준 출력 JSON 한 줄 — {"desktop": 사건, …})을 모아 시험이 읽는다 · 창의 콘솔 오류 · 페이지 오류를 모은다
// - 백그라운드 실행 없음 — 띄운 앱은 사례 끝(성공 · 실패 · 시간 초과)마다 닫고, 닫히지 않으면 죽인다
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import {
  installSteadyClick,
  waitFor,
} from "../../../scripts/lib/flow-helpers.mjs"

export const DESKTOP = resolve(import.meta.dirname, "..")
export const ROOT = resolve(DESKTOP, "../..")

const req = createRequire(join(DESKTOP, "package.json"))
const pw = await import(pathToFileURL(req.resolve("playwright")).href)
const electron = pw._electron ?? pw.default._electron

/** 띄운 앱 모두 — 사례가 시간 초과로 끝나도 남기지 않는다 */
const running = new Set()
export async function closeAll() {
  for (const a of [...running]) await a.close()
}

/** 이 실행의 임시 폴더(레포 밖) — 끝에서 지운다 */
const temps = []
export function tempDir(tag) {
  const d = mkdtempSync(join(tmpdir(), `vso-desktop-${tag}-`))
  temps.push(d)
  return d
}
export function cleanTemps() {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
}

/**
 * 앱 하나 띄우기 — { app, page, events, raw(), errors, waitEvent, info, close }
 * @param {{ kioskUrl: string, userData?: string, env?: Record<string, string> }} o
 */
export async function launch({ kioskUrl, userData = tempDir("ud"), env = {} }) {
  const childEnv = { ...process.env }
  delete childEnv.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({
    args: [DESKTOP],
    env: {
      ...childEnv,
      VSO_KIOSK_URL: kioskUrl,
      VSO_DESKTOP_USER_DATA: userData,
      ...env,
    },
    timeout: 30_000,
  })
  // 자식 프로세스는 처음에 한 번 잡아 둔다 — 앱을 닫은 뒤 app.process()는 던진다(Playwright 1.63)
  const proc = app.process()
  const exited = new Promise((r) => {
    if (proc.exitCode !== null || proc.signalCode !== null) r(undefined)
    else proc.once("exit", r)
  })
  /** @type {Array<Record<string, unknown>>} */
  const events = []
  let raw = ""
  let pending = ""
  proc.stdout.on("data", (b) => {
    const s = b.toString()
    raw += s
    pending += s
    const lines = pending.split("\n")
    pending = lines.pop() ?? ""
    for (const line of lines) {
      try {
        const e = JSON.parse(line)
        // _at: 시험 쪽에서 받은 시각(간격 재기 — 앱 기록에는 시각을 넣지 않음)
        if (e && typeof e.desktop === "string")
          events.push({ ...e, _at: Date.now() })
      } catch {
        // JSON이 아닌 줄(Electron 자체 글)
      }
    }
  })
  proc.stderr.on("data", (b) => {
    raw += b.toString()
  })
  const page = await app.firstWindow()
  installSteadyClick(page)
  /** @type {string[]} */
  const errors = []
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`콘솔 오류 ${m.text().slice(0, 200)}`)
  })
  page.on("pageerror", (e) =>
    errors.push(`페이지 오류 ${String(e).slice(0, 200)}`)
  )
  const handle = {
    app,
    proc,
    page,
    userData,
    events,
    raw: () => raw,
    errors,
    /** 메인 기록에 그 사건이 (조건대로) 생길 때까지 — 찾은 사건 */
    waitEvent: (name, pred = () => true, timeout = 15_000) =>
      waitFor(
        `메인 기록 ${name}`,
        () => events.find((e) => e.desktop === name && pred(e)),
        { timeout }
      ),
    count: (name, pred = () => true) =>
      events.filter((e) => e.desktop === name && pred(e)).length,
    /**
     * 렌더러 보기 — 렌더러가 죽은 뒤에도 쓰는 page 대역(evaluate · context만).
     * Playwright는 한 번 죽은 페이지를 다시 잇지 않는다(1.63 `_didCrash` → lifecycle "crashed" · 세션 `_markAsCrashed` —
     * Electron은 같은 대상에서 렌더러만 갈아 끼워 새 페이지 사건도 없다) → 메인의 `executeJavaScript`로 지금 렌더러를 읽는다
     */
    view: {
      evaluate: (fn, arg) =>
        app.evaluate(
          ({ BrowserWindow }, src) => {
            const w = BrowserWindow.getAllWindows()[0]
            if (!w || w.webContents.isCrashed()) throw new Error("렌더러 없음")
            return w.webContents.executeJavaScript(src)
          },
          `(${fn})(${arg === undefined ? "" : JSON.stringify(arg)})`
        ),
      context: () => page.context(),
    },
    /** 창 상태(메인에서 읽음) */
    info: () =>
      app.evaluate(({ BrowserWindow }) => {
        const all = BrowserWindow.getAllWindows()
        const w = all[0]
        if (!w) return { count: 0 }
        const p = w.webContents.getLastWebPreferences() ?? {}
        return {
          count: all.length,
          id: w.webContents.id,
          url: w.webContents.getURL(),
          fullScreen: w.isFullScreen(),
          kiosk: w.isKiosk(),
          movable: w.isMovable(),
          resizable: w.isResizable(),
          minimizable: w.isMinimizable(),
          minimized: w.isMinimized(),
          bounds: w.getBounds(),
          prefs: {
            nodeIntegration: p.nodeIntegration,
            nodeIntegrationInSubFrames: p.nodeIntegrationInSubFrames,
            nodeIntegrationInWorker: p.nodeIntegrationInWorker,
            contextIsolation: p.contextIsolation,
            sandbox: p.sandbox,
            webSecurity: p.webSecurity,
            allowRunningInsecureContent: p.allowRunningInsecureContent,
            experimentalFeatures: p.experimentalFeatures,
            webviewTag: p.webviewTag,
            enableBlinkFeatures: p.enableBlinkFeatures ?? "",
          },
        }
      }),
    async close() {
      running.delete(handle)
      const alive = () => proc.exitCode === null && proc.signalCode === null
      if (!alive()) return
      await Promise.race([
        app.close().catch(() => {}),
        new Promise((r) => setTimeout(r, 10_000)),
      ])
      if (alive()) {
        proc.kill("SIGKILL")
        await exited
      }
    },
  }
  running.add(handle)
  return handle
}

/** 앱 데이터 폴더의 모든 파일에서 글(원문)을 찾는다 — utf8 · utf16le 둘(DT-31a) */
export function filesContaining(dir, needle) {
  const hits = []
  const n8 = Buffer.from(needle, "utf8")
  const n16 = Buffer.from(needle, "utf16le")
  const walk = (d) => {
    let names
    try {
      names = readdirSync(d)
    } catch {
      return
    }
    for (const name of names) {
      const p = join(d, name)
      let st
      try {
        st = statSync(p)
      } catch {
        continue
      }
      if (st.isDirectory()) walk(p)
      else if (st.isFile()) {
        const buf = readFileSync(p)
        if (buf.includes(n8) || buf.includes(n16))
          hits.push(p.slice(dir.length))
      }
    }
  }
  walk(dir)
  return hits
}
