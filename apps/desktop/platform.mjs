// 운영체제마다 다른 값 한 곳 — 묶은 앱 자리 · 실행 파일 · app.asar · 묶은 뒤 할 일 · 서명 검사 · 여는 명령 · 강제 종료 · 보안 저장소
// - macOS(darwin): 채움 · 확인함(판정 표 12)
// - Windows(win32): 채움 · 확인함(브랜치 desktop-windows — docs/desktop-os/windows.md)
// - Linux(linux): 비움 — 스팀덱 세션이 채우고 시험한다(브랜치 desktop-linux · 사용자 2026-12-24
//   「운영체제 관계 없이 띄워야지」 · 「스팀덱에서 wsl이랑 윈도우에서 동시에 구현 및 테스트」). 칸이 비어 있으면 묶은 앱 시험 · desktop:kiosk가
//   종료 코드 2로 그 사실을 알린다(개발 실행 시험은 칸 없이도 돈다)
// - 운영체제를 가리는 글(darwin · win32 · linux · .app · Contents/MacOS · codesign · process.platform)은 이 파일 밖에 쓰지 않는다 —
//   test/platform.test.js가 막는다. 묶기 설정(forge.config.js) · 시험(test/) · 사람 실행기(scripts/desktop-kiosk.mjs)는 여기를 읽는다
// 앱(asar)에는 들어가지 않는다(forge.config.js ignore — package.json · src/ 만)
import { execFileSync, spawnSync } from "node:child_process"
import { closeSync, openSync } from "node:fs"
import { dirname, join } from "node:path"

/**
 * @typedef {object} PlatformSpec
 * @property {string} label 사람이 읽는 이름
 * @property {(productName: string, arch: string) => string} bundle dist-pack/<갈래>/ 아래 묶은 앱의 자리(Forge package 결과 폴더 기준)
 * @property {(app: string, productName: string) => string} exe 묶은 앱의 실행 파일
 * @property {(app: string) => string} asar 묶은 앱의 app.asar
 * @property {(out: string, productName: string) => void} afterPackage 묶은 뒤(Forge postPackage) 할 일 — out은 package 결과 폴더
 * @property {(app: string) => string[]} checkSigned 묶은 앱 서명 검사 — 실패 글 목록(빈 목록이면 통과)
 * @property {(app: string, exe: string) => import("node:child_process").SpawnSyncReturns<Buffer>} open 사람이 볼 때 앱을 연다
 * @property {string} forceQuit 키오스크에서 나가는 운영체제 강제 종료(README · 실행기 안내)
 * @property {string} secureStore Electron safeStorage가 쓰는 운영체제 보안 저장소(기록 · README)
 * @property {boolean} [asarIntegrity] Electron이 app.asar 무결성(EnableEmbeddedAsarIntegrityValidation)을 검사함(없으면 참). 공식 문서는 macOS(16+) ·
 *   Windows(30+)만 지원 — Linux는 거짓: Fuse는 켜 두되 DT-24 「한 바이트 바꿈 → 뜨지 않음」 대신 「뜸」을 재어 기록한다(설치 폴더 쓰기 권한이 막음 — 결과 파일)
 * @property {boolean} [mockKeychain] Playwright 로더가 개발 층에 붙이는 --use-mock-keychain이 이 운영체제의 저장소를 가짜로 바꿈(없으면 거짓). 맥 키체인만 바꾸는
 *   스위치라 Windows 개발 층은 실제 DPAPI를 쓴다(Windows 결과 §5-7 · §8-5) — 기록 글만 고른다(판정에는 쓰지 않음)
 * @property {boolean} [windowLockGetters] 창의 isMovable() · isMinimizable()이 실제 잠금을 알려 줌(없으면 참). Linux는 Electron이 늘 true를
 *   돌려준다(Electron 문서 @platform darwin,win32) → 거짓으로 두고 DT-6은 동작(작게 만들기 · 옮기기를 불러도 그대로)으로만 판정한다
 */

/** @type {PlatformSpec} */
const darwin = {
  label: "macOS",
  bundle: (productName, arch) =>
    join(`${productName}-darwin-${arch}`, `${productName}.app`),
  exe: (app, productName) => join(app, "Contents/MacOS", productName),
  asar: (app) => join(app, "Contents/Resources/app.asar"),
  // Fuse를 뒤집어 서명이 깨진 Electron Framework만 ad-hoc(신원 없음 — 서명 · 공증이 아님)으로 다시 서명하고 확인한다.
  // 앱 실행 파일은 Electron이 준 링커 서명 그대로 둔다 — 키체인 접근 허용이 그 해시에 묶여, 앱 코드만 바꿔 다시 묶어도 그대로다(DT-34 · 검증 기록 12 §13)
  afterPackage: (out, productName) => {
    const framework = join(
      out,
      `${productName}.app/Contents/Frameworks/Electron Framework.framework`
    )
    execFileSync("codesign", ["--sign", "-", "--force", framework])
    execFileSync("codesign", ["--verify", "--strict", framework])
  },
  checkSigned: (app) => {
    /** @type {string[]} */
    const bad = []
    try {
      execFileSync(
        "codesign",
        [
          "--verify",
          "--strict",
          join(app, "Contents/Frameworks/Electron Framework.framework"),
        ],
        { stdio: "pipe" }
      )
    } catch (e) {
      bad.push(
        `Electron Framework 서명이 깨짐 — ${String(/** @type {{ stderr?: Buffer }} */ (e).stderr ?? e).trim()}`
      )
    }
    // 앱 실행 파일은 링커 서명이어야 한다 — 앱 전체를 다시 서명하면 봉인이 깨져 보안 저장소가 암호화를 거절한다(검증 기록 12 §13)
    // codesign -dv는 설명을 표준 오류로 찍는다
    const desc = spawnSync("codesign", ["-dv", app], {
      encoding: "utf8",
    }).stderr
    if (!/flags=\S*linker-signed/.test(desc))
      bad.push(
        `앱 실행 파일이 링커 서명이 아님 — ${desc.match(/flags=\S+/)?.[0] ?? desc.trim().slice(0, 200)}`
      )
    return bad
  },
  open: (app) => spawnSync("open", ["-n", app], { stdio: "inherit" }),
  forceQuit: "Option+Cmd+Esc(강제 종료 창)",
  secureStore: "키체인",
  mockKeychain: true,
}

// Linux — 스팀덱 WSL2 Ubuntu 26.04에서 잼(docs/desktop-os/linux.md)
// - 묶은 앱은 폴더 하나(Forge 출력 VsoKiosk-linux-<arch>/ 자체) · 실행 파일은 확장자 없는 VsoKiosk(Packager executableName || name) · 서명 없음
// - Fuse는 실행 파일 안에 있어 다시 서명할 것이 없다 → 묶은 뒤 할 일 · 서명 검사 없음
// - 여는 법: 맥 open -n처럼 바로 돌아온다(setsid -f — 앱은 실행기와 떨어져 돌고, 실행기는 끝 알림을 보낸다). 앱 출력은 묶음 옆 기록 파일에
/** @type {PlatformSpec} */
const linux = {
  label: "Linux",
  asarIntegrity: false,
  windowLockGetters: false,
  bundle: (productName, arch) => `${productName}-linux-${arch}`,
  exe: (app, productName) => join(app, productName),
  asar: (app) => join(app, "resources/app.asar"),
  afterPackage: () => {},
  checkSigned: () => [],
  open: (app, exe) => {
    const log = openSync(join(dirname(app), "open.log"), "a")
    try {
      return spawnSync("setsid", ["-f", exe], {
        stdio: ["ignore", log, log],
      })
    } finally {
      closeSync(log)
    }
  },
  forceQuit:
    "다른 터미널(또는 SSH)에서 pkill -o -x VsoKiosk(메인 프로세스에 끝내기 요청 — 창이 닫힘) · 듣지 않으면 pkill -KILL -o -x VsoKiosk",
  secureStore:
    "Secret Service(libsecret — GNOME 키링 등) · 데스크톱 환경이 없어 basic_text(소스에 박힌 키)로 떨어지면 쓸 수 없음으로 보고 메모리에만",
}

/**
 * Windows — 판정 · 근거 docs/desktop-os/windows.md(Windows 11 Home · x64에서 잼)
 * @type {PlatformSpec}
 */
const win32 = {
  label: "Windows",
  // Forge package 결과 폴더 자체가 앱(그 안에 실행 파일 · resources · DLL)
  bundle: (productName, arch) => `${productName}-win32-${arch}`,
  exe: (app, productName) => join(app, `${productName}.exe`),
  asar: (app) => join(app, "resources", "app.asar"),
  // 할 일 없음 — Packager(20.3)가 asar 무결성 해시를 resedit로 실행 파일 리소스(INTEGRITY/ELECTRONASAR)에 스스로 넣고,
  // Fuses는 FusesPlugin이 packageAfterCopy에서 이미 뒤집었다. 서명이 없으니 다시 서명할 것도 없다(Wine 불필요)
  afterPackage: () => {},
  // 서명하지 않는다(Authenticode 인증서 없음 — 플랜 「서명 · 공증 없음」) → 검사할 서명이 없다
  checkSigned: () => [],
  // 바로 돌아온다(desktop:kiosk가 연 뒤 끝 알림을 보냄) — Start-Process는 띄우고 끝난다.
  // 경로는 환경 변수로 넘긴다(한글 · 공백 · 따옴표가 든 경로를 명령 글로 엮지 않음)
  open: (_app, exe) =>
    spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Start-Process -FilePath $env:VSO_DESKTOP_OPEN_EXE",
      ],
      { stdio: "inherit", env: { ...process.env, VSO_DESKTOP_OPEN_EXE: exe } }
    ),
  // Ctrl+Shift+Esc는 키오스크 창 위로 작업 관리자를 띄움(잼) · Ctrl+Alt+Del은 합성 키로 보낼 수 없어 사람 몫
  forceQuit:
    "Ctrl+Shift+Esc 또는 Ctrl+Alt+Del → 작업 관리자 → VsoKiosk 작업 끝내기",
  secureStore: "DPAPI(현재 사용자)",
}

/**
 * 운영체제 칸 — 비어 있는 칸(null)은 아직 채우지 않음
 * @type {Readonly<Record<string, PlatformSpec | null>>}
 */
export const PLATFORMS = Object.freeze({
  darwin,
  win32,
  linux,
})

/** 지금 운영체제 이름(process.platform) */
export const HOST = process.platform

/**
 * 그 운영체제의 칸 — 비어 있으면 왜 못 하는지 글과 함께 던진다
 * @param {string} [platform]
 * @returns {PlatformSpec}
 */
export function platformSpec(platform = HOST) {
  const spec = PLATFORMS[platform]
  if (!spec)
    throw new Error(
      `${platform}의 묶은 앱 칸이 비어 있습니다 — apps/desktop/platform.mjs PLATFORMS.${platform}을 채웁니다(개발 실행 시험은 칸 없이 돕니다)`
    )
  return spec
}

/** 묶기 설정이 zip을 만드는 운영체제 — 칸이 있든 없든 셋 모두(묶기는 지금 운영체제 것만 만든다) */
/** @type {("darwin" | "win32" | "linux")[]} */
export const ZIP_PLATFORMS = ["darwin", "win32", "linux"]
