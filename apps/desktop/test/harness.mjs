// 시험 도구 — Playwright `_electron`으로 소스의 main(층 a 「desktop·개발」) 또는 묶은 앱(층 b 「desktop·묶음」)을 띄운다(판정 표 12 · 0-나 5-15)
// - 개발: 앱마다 새 앱 데이터 폴더(VSO_DESKTOP_USER_DATA — 개발 실행에서만 읽음) · 허용 출처는 VSO_KIOSK_URL(뜰 때 한 번 — 정할 것 2번)
// - 묶음: launchPacked 주석 — 층마다 다른 것은 layers.mjs 한 곳이고 사례(cases-*.mjs)는 a · b가 함께 쓴다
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

/** 사례 이름 · 실패 글의 판정 표 ID — 층 a(개발) · b(묶음)마다 같은 사례가 제 ID를 단다(예: tag("b")(14) → 「DT-14b」) */
export const tag = (/** @type {"a" | "b"} */ L) => (/** @type {number} */ n) =>
  `DT-${n}${L}`

/**
 * 개발 실행 앱 하나 — 소스의 main을 electron으로(Playwright 로더가 붙음 · 층 a)
 * @param {{ kioskUrl: string, userData?: string, env?: Record<string, string> }} o
 */
export function launchDev({ kioskUrl, userData = tempDir("ud"), env = {} }) {
  return start(
    {
      args: [DESKTOP],
      env: {
        VSO_KIOSK_URL: kioskUrl,
        VSO_DESKTOP_USER_DATA: userData,
        ...env,
      },
    },
    { userData, origin: kioskUrl }
  )
}

/**
 * 묶은 앱 하나 — 묶은 실행 파일을 executablePath로(층 b — 0-나 5-15 「묶은 앱 실행」). 허용 출처는 앱 안 build-config.json 그대로이고,
 * 시험은 실행 인자(Chromium 스위치)로만 바깥을 맞춘다: 허용 호스트를 이 기계의 시험 서버로(--host-resolver-rules) ·
 * 시험 인증서 하나의 공개 키만 믿음(--ignore-certificate-errors-spki-list) · 앱 데이터 폴더(--user-data-dir). 앱 코드 · 설정은 배포판과 같다(검증 기록 12 §14)
 * @param {{ executablePath: string, origin: string, port: number, spki?: string, userData?: string, env?: Record<string, string> }} o
 */
export function launchPacked({
  executablePath,
  origin,
  port,
  spki,
  userData = tempDir("ud"),
  env = {},
}) {
  const host = new URL(origin).hostname
  return start(
    {
      executablePath,
      args: [
        `--host-resolver-rules=MAP ${host} 127.0.0.1:${port}`,
        ...(spki ? [`--ignore-certificate-errors-spki-list=${spki}`] : []),
        `--user-data-dir=${userData}`,
      ],
      env,
    },
    { userData, origin }
  )
}

/**
 * 앱 하나 띄우기 — { app, page, origin, events, raw(), errors, waitEvent, info, close }
 * @param {{ args: string[], env: Record<string, string>, executablePath?: string }} launchOptions
 * @param {{ userData: string, origin: string }} o
 */
async function start({ args, env, executablePath }, { userData, origin }) {
  const childEnv = { ...process.env }
  delete childEnv.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({
    ...(executablePath ? { executablePath } : {}),
    args,
    env: { ...childEnv, ...env },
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
    /** 이 앱의 허용 출처(개발: VSO_KIOSK_URL · 묶음: build-config.json) */
    origin,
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

/**
 * 앱 데이터 폴더의 모든 파일에서 글(원문)을 찾는다 — utf8 · utf16le 둘(DT-31a) · { hits, locked }
 * locked: 잠겨 읽지 못한 파일 — 앱이 떠 있으면 운영체제에 따라 Chromium이 독점으로 연 파일(Windows: Network 쿠키 DB · LOCK)을
 * 읽을 수 없다. 건너뛴 채 통과로 치지 않게 목록으로 돌려주고, 사례는 앱을 닫은 뒤 다시 훑어 locked가 빈 것까지 본다
 * @param {string} dir
 * @param {string} needle
 * @returns {{ hits: string[], locked: string[] }}
 */
export function filesContaining(dir, needle) {
  /** @type {string[]} */
  const hits = []
  /** @type {string[]} */
  const locked = []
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
        let buf
        try {
          buf = readFileSync(p)
        } catch (e) {
          const code = /** @type {NodeJS.ErrnoException} */ (e).code
          if (code === "EBUSY" || code === "EPERM" || code === "EACCES")
            locked.push(p.slice(dir.length))
          continue
        }
        if (buf.includes(n8) || buf.includes(n16))
          hits.push(p.slice(dir.length))
      }
    }
  }
  walk(dir)
  return { hits, locked }
}
