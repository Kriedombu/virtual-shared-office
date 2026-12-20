// 묶은 앱의 Fuses 검사(판정 표 12 DT-24 · 정할 것 10번) — `pnpm --filter @vso/desktop check:fuses`(묶은 뒤) · 묶은 앱 시험(packed.mjs)이 먼저 부른다
// ① `@electron/fuses read --app <배포판>`이 찍은 값 = forge.config.js APPROVED_FUSES · 시험 갈래는 TEST_ONLY_FUSES 하나만 다름
// ② Fuse를 뒤집어 다시 서명한 Electron Framework의 서명이 깨지지 않음(검증 기록 12 §13 — 깨지면 보안 저장소가 암호화를 거절)
// ③ 실행으로 확인: ELECTRON_RUN_AS_NODE=1로 띄워도 Node로 돌지 않음 · NODE_OPTIONS --require가 먹지 않음 · --inspect로 Node 검사기가 열리지 않음 ·
//    app.asar 안 파일 한 바이트를 바꾸면 띄우지 않음(asar 무결성)
// 띄운 앱은 이 스크립트가 기다렸다가 끝낸다(백그라운드 없음). 앱이 뜨면 키오스크 창이 잠깐 화면을 덮는다
import { execFileSync, spawn, spawnSync } from "node:child_process"
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { stripVTControlCharacters } from "node:util"
import { APPROVED_FUSES, TEST_ONLY_FUSES } from "../forge.config.js"

const DESKTOP = join(import.meta.dirname, "..")
const { productName } = JSON.parse(
  readFileSync(join(DESKTOP, "package.json"), "utf8")
)
/** @param {"release" | "test"} pack */
export const appPath = (pack) =>
  join(
    DESKTOP,
    `dist-pack/${pack}/${productName}-darwin-${process.arch}/${productName}.app`
  )
/** @param {string} app */
export const exePath = (app) => join(app, `Contents/MacOS/${productName}`)

// `electron-fuses` 명령(패키지 bin) — 패키지가 내보내는 진입점(dist/index.js) 옆
const fusesBin = join(
  fileURLToPath(import.meta.resolve("@electron/fuses")),
  "../bin.js"
)

/** `@electron/fuses read --app` 결과 — { 이름: "Enabled" | "Disabled" | … } · 원문 */
export function readFuses(app) {
  const raw = stripVTControlCharacters(
    execFileSync(process.execPath, [fusesBin, "read", "--app", app], {
      encoding: "utf8",
      env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
    })
  )
  /** @type {Record<string, string>} */
  const state = {}
  for (const m of raw.matchAll(/^\s+(\w+) is (\w+)$/gm)) state[m[1]] = m[2]
  return { state, raw }
}

/** 승인 값과 다른 것 — ["이름: 읽은 값 ≠ 기대"] */
function diffFuses(state, expected) {
  return Object.entries(expected)
    .filter(([name, on]) => state[name] !== (on ? "Enabled" : "Disabled"))
    .map(
      ([name, on]) =>
        `${name}: ${state[name] ?? "없음"} ≠ ${on ? "Enabled" : "Disabled"}`
    )
}

/**
 * 묶은 앱 실행 파일을 띄우고 출력을 모은다 — until(출력)이 참이거나 끝나거나 ms가 지나면 멈춘다(끝내지 않았으면 SIGKILL)
 * @param {string} exe
 * @param {{ args?: string[], env?: Record<string, string>, until?: (out: string) => boolean, ms?: number }} o
 */
export function runExe(
  exe,
  { args = [], env = {}, until = () => false, ms = 15_000 }
) {
  return new Promise((done) => {
    const childEnv = { ...process.env, ...env }
    if (!("ELECTRON_RUN_AS_NODE" in env)) delete childEnv.ELECTRON_RUN_AS_NODE
    if (!("NODE_OPTIONS" in env)) delete childEnv.NODE_OPTIONS
    const child = spawn(exe, args, { env: childEnv })
    let out = ""
    let finished = false
    const finish = (/** @type {string} */ why) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      if (child.exitCode === null && child.signalCode === null) {
        child.once("exit", () => done({ out, why, code: null }))
        child.kill("SIGKILL")
      } else done({ out, why, code: child.exitCode })
    }
    const take = (/** @type {Buffer} */ b) => {
      out += b.toString()
      if (until(out)) finish("until")
    }
    child.stdout.on("data", take)
    child.stderr.on("data", take)
    child.on("exit", () => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      done({ out, why: "exit", code: child.exitCode })
    })
    const timer = setTimeout(() => finish("timeout"), ms)
  })
}

const started = (/** @type {string} */ out) =>
  out.includes('{"desktop":"start"')

/**
 * @param {{ note?: (t: string) => void }} [o]
 * @returns {Promise<string[]>} 실패 글(빈 목록이면 통과)
 */
export async function checkFuses({ note = (t) => console.log(t) } = {}) {
  const failures = []
  const fail = (/** @type {string} */ m) => failures.push(m)
  const release = appPath("release")
  const test = appPath("test")
  const work = mkdtempSync(join(tmpdir(), "vso-desktop-fuses-"))
  try {
    // ① 읽은 값
    const r = readFuses(release)
    const d = diffFuses(r.state, APPROVED_FUSES)
    if (d.length) fail(`DT-24 배포판 Fuses가 승인 값과 다름 — ${d.join(" · ")}`)
    note(
      `DT-24 fuses read(배포판) ${Object.entries(r.state)
        .map(([k, v]) => `${k}=${v}`)
        .join(" · ")}`
    )
    const t = readFuses(test)
    const dt = diffFuses(t.state, { ...APPROVED_FUSES, ...TEST_ONLY_FUSES })
    const beyond = Object.keys(r.state).filter(
      (k) => !(k in TEST_ONLY_FUSES) && r.state[k] !== t.state[k]
    )
    if (dt.length || beyond.length)
      fail(
        `DT-24 시험 갈래 Fuses가 배포판과 「${Object.keys(TEST_ONLY_FUSES).join(" · ")}」 밖에서도 다름 — ${[...dt, ...beyond].join(" · ")}`
      )

    // ② Fuse가 든 Electron Framework 서명
    for (const app of [release, test]) {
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
        fail(
          `DT-24 Electron Framework 서명이 깨짐(${app.includes("/test/") ? "시험" : "배포판"}) — ${String(/** @type {{ stderr?: Buffer }} */ (e).stderr ?? e).trim()}`
        )
      }
      // 앱 실행 파일은 Electron이 준 링커 서명 그대로여야 한다 — 앱 전체를 다시 서명하면 봉인이 깨져 보안 저장소가 암호화를 거절한다(검증 기록 §13)
      // codesign -dv는 설명을 표준 오류로 찍는다
      const desc = spawnSync("codesign", ["-dv", app], {
        encoding: "utf8",
      }).stderr
      if (!/flags=\S*linker-signed/.test(desc))
        fail(
          `DT-24 앱 실행 파일이 링커 서명이 아님(${app.includes("/test/") ? "시험" : "배포판"}) — ${desc.match(/flags=\S+/)?.[0] ?? desc.trim().slice(0, 200)}`
        )
    }

    // ③ 실행으로 확인 — 앱 데이터 폴더는 임시 폴더(운영체제 기본 자리를 건드리지 않음)
    const exe = exePath(release)
    const ud = `--user-data-dir=${join(work, "ud")}`
    const runAsNode = await runExe(exe, {
      args: ["-e", "console.log('VSO_RAN_AS_NODE')", ud],
      env: { ELECTRON_RUN_AS_NODE: "1" },
      until: (o) => o.includes("VSO_RAN_AS_NODE") || started(o),
    })
    const runAsNodeOk =
      !runAsNode.out.includes("VSO_RAN_AS_NODE") && started(runAsNode.out)
    if (!runAsNodeOk)
      fail(
        `DT-24 ELECTRON_RUN_AS_NODE=1 — Node로 돌았거나 앱이 뜨지 않음(${runAsNode.why} · ${runAsNode.out.slice(0, 200)})`
      )
    const probe = join(work, "probe.cjs")
    writeFileSync(probe, "console.log('VSO_NODE_OPTIONS_RAN')\n")
    const nodeOptions = await runExe(exe, {
      args: [ud],
      env: { NODE_OPTIONS: `--require ${probe}` },
      until: (o) => o.includes("VSO_NODE_OPTIONS_RAN") || started(o),
    })
    const nodeOptionsOk =
      !nodeOptions.out.includes("VSO_NODE_OPTIONS_RAN") &&
      started(nodeOptions.out)
    if (!nodeOptionsOk)
      fail(
        `DT-24 NODE_OPTIONS --require가 먹었거나 앱이 뜨지 않음(${nodeOptions.why})`
      )
    let startedAt = 0
    const inspect = await runExe(exe, {
      args: ["--inspect=0", ud],
      until: (o) => {
        if (o.includes("Debugger listening")) return true
        if (started(o) && startedAt === 0) startedAt = Date.now()
        return false
      },
      ms: 8_000,
    })
    const inspectOk =
      !inspect.out.includes("Debugger listening") && started(inspect.out)
    if (!inspectOk)
      fail(
        `DT-24 --inspect로 Node 검사기가 열렸거나 앱이 뜨지 않음(${inspect.why})`
      )

    // asar 무결성 — 배포판을 임시 폴더에 옮겨 app.asar 안 build-config.json의 한 바이트를 바꿈(머리글은 그대로)
    const copy = join(work, `${productName}.app`)
    cpSync(release, copy, { recursive: true, verbatimSymlinks: true })
    const asar = join(copy, "Contents/Resources/app.asar")
    const bytes = readFileSync(asar)
    const marker = '{"kioskUrl":"'
    const at = bytes.indexOf(marker)
    if (at < 0) fail("DT-24 app.asar에서 build-config.json을 찾지 못함")
    else {
      bytes[at + marker.length] ^= 0x20
      writeFileSync(asar, bytes)
      const tampered = await runExe(exePath(copy), {
        args: [ud],
        until: started,
        ms: 10_000,
      })
      const violation = /ASAR Integrity Violation/.test(tampered.out)
      if (started(tampered.out) || !violation)
        fail(
          `DT-24 app.asar를 바꿨는데 떴거나 무결성 위반을 알리지 않음(${tampered.why} · ${tampered.out.slice(0, 200)})`
        )
      note(
        `DT-24 실행 확인 — RUN_AS_NODE: ${runAsNodeOk ? "앱으로 뜸" : "실패"} · NODE_OPTIONS: ${nodeOptionsOk ? "먹지 않음" : "실패"} · --inspect: ${inspectOk ? "검사기 없음" : "실패"} · app.asar 한 바이트 바꿈: ${violation ? "「ASAR Integrity Violation」 · 뜨지 않음" : "실패"}(종료 ${tampered.code ?? tampered.why})`
      )
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
  return failures
}

if (import.meta.main) {
  if (process.platform !== "darwin") {
    console.error("묶은 앱 검사는 macOS에서만 돈다(판정 표 12 DT-3)")
    process.exit(2)
  }
  const failures = await checkFuses()
  if (failures.length) {
    console.error(
      `Fuses 검사 실패 ${failures.length}건\n- ${failures.join("\n- ")}`
    )
    process.exitCode = 1
  } else console.log("Fuses 검사 통과")
}
