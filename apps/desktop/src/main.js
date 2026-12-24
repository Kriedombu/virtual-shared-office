// Electron 메인 — 허용한 kiosk 출처 하나를 키오스크 창으로 띄우는 껍데기(판정 표 12 · 플랜 3장 12번)
// - 보안 기본값(DT-14 · DT-22): nodeIntegration 끔 · contextIsolation 켬 · sandbox 켬 · webSecurity 켬 · 위험 설정 끔 · <webview> 막음
// - 허용 출처만 · 옮기기 · 리다이렉트 막기(DT-15) · 새 창 · 팝업 막기(DT-16) · 권한 요청 모두 거절(DT-21)
// - preload 함수 셋 · IPC마다 채널 · 보낸 프레임 출처 · 입력 검사(DT-17 · DT-18) · 갱신 자격은 safeStorage(DT-30 - DT-33 — credential.js)
// - kiosk 문서 응답에 CSP 머리글이 없으면 띄우지 않고 안내 쪽(DT-19a — 머리글은 덮지 않음 · 정할 것 5번)
// - 전체 화면 · 키오스크 모드(DT-5 · DT-6) · 창 닫기 · 끝내기 역할 없는 메뉴 · close 막기(DT-7 · 정할 것 11번)
//   렌더러의 window.close()는 창 close 사건 없이 창을 없앤다(Electron 45.8.2에서 잼 — webContents close → destroyed → closed) →
//   끝내기 요청이 아닌데 창이 없어지면 렌더러 죽음과 같은 길로 창을 다시 만든다(검증 기록 12 §3)
// - 렌더러 죽음 · 멈춤 → 다시 띄우기(DT-8 · 정할 것 6번) · 처음 띄울 때 받지 못하면 안내 쪽 → 다시 붙기 간격으로 다시 열기(DT-11 · 정할 것 7번)
// 기록은 표준 출력에 JSON 한 줄씩 — 주소는 출처만(경로 · 쿼리 · 토큰 없음) · 갱신 자격 원문을 찍지 않는다
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  protocol,
  safeStorage,
  screen,
  session,
} from "electron"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { createCredentialStore } from "./credential.js"
import { messages } from "./messages.js"
import { NOTICE_CSP, NOTICE_CSS, NOTICE_SCRIPT, noticeHtml } from "./notice.js"
import {
  checkCall,
  crashDelay,
  fullScreenMoveBack,
  hasCsp,
  isAllowedUrl,
  logUrl,
  menuTemplate,
  parseKioskOrigin,
  retryDelay,
} from "./policy.js"
import {
  CHANNELS,
  CRASH_STREAK_RESET_MS,
  NOTICE_ORIGIN,
  NOTICE_SCHEME,
  UNRESPONSIVE_MS,
} from "./values.js"

const here = dirname(fileURLToPath(import.meta.url))

/** @param {string} event @param {Record<string, unknown>} [data] */
const log = (event, data = {}) =>
  console.log(JSON.stringify({ desktop: event, ...data }))

// 개발 실행만 — 앱 데이터 폴더를 바꿀 수 있다(시험이 실행마다 새 폴더를 씀). 묶은 앱은 운영체제 기본 자리
if (!app.isPackaged && process.env.VSO_DESKTOP_USER_DATA)
  app.setPath("userData", process.env.VSO_DESKTOP_USER_DATA)

/**
 * 허용 출처 — 뜰 때 한 번(정할 것 2번). 개발 실행은 환경 변수 VSO_KIOSK_URL(이 기계의 vite preview 출처) ·
 * 묶은 앱은 묶을 때 넣는 build-config.json의 kioskUrl(먼저 순서 12 ② 몫 — 없으면 「주소가 정해지지 않음」)
 * @returns {string | undefined}
 */
function rawKioskUrl() {
  if (!app.isPackaged) return process.env.VSO_KIOSK_URL
  try {
    const cfg = JSON.parse(
      readFileSync(join(here, "../build-config.json"), "utf8")
    )
    return typeof cfg?.kioskUrl === "string" ? cfg.kioskUrl : undefined
  } catch {
    return undefined
  }
}
const parsed = parseKioskOrigin(rawKioskUrl(), { packaged: app.isPackaged })
/** 허용 출처 하나(없으면 빈 글 — 어떤 주소 · 프레임과도 같지 않음) */
const KIOSK_ORIGIN = parsed.ok ? parsed.origin : ""
log("start", {
  packaged: app.isPackaged,
  electron: process.versions.electron,
  origin: parsed.ok ? parsed.origin : null,
  ...(parsed.ok ? {} : { configError: parsed.reason }),
})

// 안내 쪽 프로토콜 — standard · secure(앱 안에서만 · file:// 대신)
protocol.registerSchemesAsPrivileged([
  { scheme: NOTICE_SCHEME, privileges: { standard: true, secure: true } },
])

/** 끝내기 요청이 왔는가(운영체제 끝내기 · 시험 도구) — 그때만 창을 닫게 둔다(창 닫기 단축키 · 창.close()는 막음) */
let quitting = false
app.on("before-quit", () => {
  quitting = true
})
// 끝내기 요청 없이 창이 모두 없어지면 끝내지 않는다 — 창을 다시 만든다(아래 closed)
app.on("window-all-closed", () => {
  if (quitting) app.quit()
})

// 모든 webContents에 거는 막음 — 창 · 안내 쪽 · (막혀서 생기지 않을) 새 창 · 웹뷰 모두
app.on("web-contents-created", (_e, contents) => {
  contents.on("will-navigate", (e, url) => {
    if (isAllowedUrl(url, KIOSK_ORIGIN)) return
    e.preventDefault()
    log("blocked-navigation", { to: logUrl(url) })
  })
  contents.on("will-frame-navigate", (e) => {
    if (e.isMainFrame || isAllowedUrl(e.url, KIOSK_ORIGIN)) return
    e.preventDefault()
    log("blocked-frame-navigation", { to: logUrl(e.url) })
  })
  contents.on("will-redirect", (e, url) => {
    if (isAllowedUrl(url, KIOSK_ORIGIN)) return
    e.preventDefault()
    log("blocked-redirect", { to: logUrl(url) })
  })
  contents.setWindowOpenHandler(({ url }) => {
    log("blocked-window", { to: logUrl(url) })
    return { action: "deny" }
  })
  contents.on("will-attach-webview", (e) => {
    e.preventDefault()
    log("blocked-webview")
  })
})

app.whenReady().then(() => {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(
      menuTemplate({ appName: messages.appName, edit: messages.menu.edit })
    )
  )
  const ses = session.defaultSession

  // 권한 요청 · 확인 모두 거절 — 대화상자 없이(DT-21a)
  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    log("permission-denied", { permission })
    callback(false)
  })
  ses.setPermissionCheckHandler(() => false)

  // 안내 쪽 — 지금 안내(reason · deadline)를 그린다
  /** @type {{ reason: import("./notice.js").NoticeReason, deadline?: number }} */
  let notice = { reason: "config" }
  const respond = (/** @type {string} */ body, /** @type {string} */ type) =>
    new Response(body, {
      headers: {
        "content-type": `${type}; charset=utf-8`,
        "content-security-policy": NOTICE_CSP,
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
      },
    })
  ses.protocol.handle(NOTICE_SCHEME, (req) => {
    const { pathname } = new URL(req.url)
    if (pathname === "/") return respond(noticeHtml(notice), "text/html")
    if (pathname === "/notice.css") return respond(NOTICE_CSS, "text/css")
    if (pathname === "/notice-page.js")
      return respond(NOTICE_SCRIPT, "text/javascript")
    return new Response("", { status: 404 })
  })

  // kiosk 문서 응답에 CSP 머리글이 없으면 띄우지 않는다(덮지도 · 더하지도 않음 — DT-19a)
  let blockedNoCsp = false
  ses.webRequest.onHeadersReceived((details, callback) => {
    if (
      details.resourceType === "mainFrame" &&
      isAllowedUrl(details.url, KIOSK_ORIGIN) &&
      !hasCsp(details.responseHeaders)
    ) {
      blockedNoCsp = true
      log("blocked-no-csp", { to: logUrl(details.url) })
      callback({ cancel: true })
      return
    }
    callback({})
  })

  const credentials = createCredentialStore({
    dir: app.getPath("userData"),
    safeStorage,
    log,
  })

  /** 지금 창(다시 만들면 바뀜) */
  /** @type {BrowserWindow} */
  let win

  // IPC — 채널 셋 · 지금 창의 맨 위 프레임 · 허용 출처 · 입력 꼴(DT-18a). 거절은 까닭만 기록하고 던진다(상태 바꾸지 않음)
  for (const channel of Object.values(CHANNELS)) {
    ipcMain.handle(channel, async (event, ...args) => {
      const frame = event.senderFrame
      const verdict =
        !win.isDestroyed() && event.sender === win.webContents
          ? checkCall(
              channel,
              {
                origin: frame?.origin,
                mainFrame: frame !== null && frame.parent === null,
              },
              args,
              KIOSK_ORIGIN
            )
          : /** @type {const} */ ({ ok: false, reason: "frame" })
      if (!verdict.ok) {
        log("ipc-rejected", { channel, reason: verdict.reason })
        throw new Error("rejected")
      }
      if (channel === CHANNELS.saveCredential)
        return credentials.save(/** @type {string} */ (verdict.value))
      if (channel === CHANNELS.loadCredential) return credentials.load()
      return credentials.clear()
    })
  }

  // 열기 · 안내 쪽 · 다시 열기
  let attempt = 0
  /** @type {NodeJS.Timeout | undefined} */
  let retryTimer
  const openKiosk = () => {
    clearTimeout(retryTimer)
    if (win.isDestroyed()) return
    blockedNoCsp = false
    win.webContents.loadURL(`${KIOSK_ORIGIN}/`).catch(() => {})
  }
  /** @param {import("./notice.js").NoticeReason} reason */
  const showNotice = (reason) => {
    clearTimeout(retryTimer)
    if (reason === "config") {
      notice = { reason }
      log("notice", { reason })
    } else {
      const delay = retryDelay(attempt)
      attempt += 1
      notice = { reason, deadline: Date.now() + delay }
      log("notice", { reason, attempt, delayMs: delay })
      retryTimer = setTimeout(openKiosk, delay)
    }
    if (!win.isDestroyed())
      win.webContents.loadURL(`${NOTICE_ORIGIN}/`).catch(() => {})
  }

  // 다시 띄우기(렌더러 죽음 · 멈춤 · 끝내기 요청 없이 창이 없어짐) — 처음은 곧 · 이어지면 다시 붙기 간격(DT-8a · 정할 것 6번)
  let streak = 0
  let lastCrashAt = 0
  /** @param {string} why @param {() => void} then */
  const recover = (why, then) => {
    const now = Date.now()
    streak = now - lastCrashAt < CRASH_STREAK_RESET_MS ? streak + 1 : 1
    const delay = crashDelay(streak)
    lastCrashAt = now + delay
    log(why, { streak, delayMs: delay })
    setTimeout(then, delay)
  }

  const createWindow = () => {
    const w = new BrowserWindow({
      kiosk: true,
      title: messages.appName,
      backgroundColor: "#ecfdff",
      movable: false,
      // resizable은 만든 뒤에 끈다(아래) — 만들 때 끄면 Windows에서 키오스크 · 전체 화면이 창 크기를 바꾸지 못한다
      // (isFullScreen()은 참인데 창은 기본 크기 그대로 · 작업 표시줄이 보임 — docs/desktop-os/windows.md)
      minimizable: false,
      maximizable: false,
      webPreferences: {
        preload: join(here, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        nodeIntegrationInWorker: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        experimentalFeatures: false,
        webviewTag: false,
        navigateOnDragDrop: false,
        spellcheck: false,
        devTools: !app.isPackaged,
      },
    })
    // 키오스크로 화면을 덮은 뒤 크기 바꾸기를 끈다(같은 틱 — 덮은 크기 그대로 · setSize도 먹지 않음 · DT-5 · DT-6)
    w.setResizable(false)
    // 작게 만들면 곧 되살린다 — minimizable: false는 단추만 없애고, Windows에서는 minimize() · 운영체제 길(Win+D 등)이 그래도 먹는다
    // (되살리면 덮은 크기 · 키오스크 그대로 — DT-6 · docs/desktop-os/windows.md)
    w.on("minimize", () => {
      log("restored-minimize")
      w.restore()
    })
    const contents = w.webContents

    // 옮기기 잠금이 없는 곳에서 옮겨지면 화면 원점으로 되돌린다(policy.js fullScreenMoveBack · DT-6)
    w.on("move", () => {
      if (w.isDestroyed()) return
      const bounds = w.getBounds()
      const back = fullScreenMoveBack({
        fullScreen: w.isFullScreen(),
        bounds,
        display: screen.getDisplayMatching(bounds).bounds,
      })
      if (!back) return
      w.setPosition(back.x, back.y)
      log("fullscreen-move-back", { x: bounds.x, y: bounds.y })
    })

    // 창 닫기(단축키 · 창.close())를 막는다 — 끝내기 요청 때만 닫힘(DT-7a)
    w.on("close", (e) => {
      if (quitting) return
      e.preventDefault()
      log("blocked-close")
    })
    // 그래도 창이 없어지면(렌더러 window.close()) 다시 만든다
    w.on("closed", () => {
      if (quitting) return
      recover("window-gone", () => {
        if (quitting) return
        win = createWindow()
        openKiosk()
      })
    })

    contents.on("did-fail-load", (_e, code, _desc, url, isMainFrame) => {
      if (!isMainFrame || !isAllowedUrl(url, KIOSK_ORIGIN)) return
      // 다른 이동이 앞을 끊은 것(ERR_ABORTED)은 받지 못한 것이 아니다 — CSP로 막은 때만 빼고
      if (code === -3 && !blockedNoCsp) return
      log("load-failed", { code, to: logUrl(url) })
      showNotice(blockedNoCsp ? "policy" : "unreachable")
    })
    // 받은 kiosk 문서만 「열림」 — 받지 못한 이동도 did-fail-load 뒤에 실패한 주소로 did-finish-load를 낸다(잰 순서:
    // fail → finish · did-navigate 없음). 그래서 허용 주소의 문서가 실제로 들어선(did-navigate · HTTP 응답) 때만 센다
    let committed = false
    contents.on("did-start-navigation", (d) => {
      if (d.isMainFrame && !d.isSameDocument) committed = false
    })
    contents.on("did-navigate", (_e, url, httpCode) => {
      committed = isAllowedUrl(url, KIOSK_ORIGIN) && httpCode > 0
    })
    contents.on("did-finish-load", () => {
      if (!committed) return
      attempt = 0
      log("kiosk-loaded")
    })

    contents.on("render-process-gone", (_e, details) => {
      if (quitting || w.isDestroyed()) return
      recover("renderer-gone", openKiosk)
      log("renderer-gone-reason", { reason: details.reason })
    })
    // 멈춤이 10초 넘게 이어지면 렌더러를 끊고 위 길로 다시 띄움
    /** @type {NodeJS.Timeout | undefined} */
    let hangTimer
    w.on("unresponsive", () => {
      log("unresponsive")
      clearTimeout(hangTimer)
      hangTimer = setTimeout(() => {
        if (w.isDestroyed()) return
        log("unresponsive-restart")
        contents.forcefullyCrashRenderer()
      }, UNRESPONSIVE_MS)
    })
    w.on("responsive", () => {
      clearTimeout(hangTimer)
      log("responsive")
    })
    return w
  }

  win = createWindow()
  if (parsed.ok) openKiosk()
  else showNotice("config")
})
