// 가상 디스플레이(Xvfb)와 창 관리자를 이 스크립트 안에서 띄우고 desktop 시험(run.mjs)을 돌린 뒤 닫는다 —
// `pnpm --filter @vso/desktop check:dev:xvfb`(층 a) · `check:packed:xvfb`(층 b · 인자는 run.mjs로 그대로)
// - 쓰는 곳: 화면이 있는 X 서버가 없거나, 같은 화면에서 다른 세션이 창을 띄워 초점을 다툴 때(키오스크 창이 사람 화면을 덮지 않음)
// - 창 관리자가 꼭 있어야 한다: X11에서 전체 화면(_NET_WM_STATE_FULLSCREEN)은 창 관리자가 들어주는 요청이라 없으면 창이 처음 크기
//   그대로다(isFullScreen()은 참 · 창 800×600 ≠ 화면 — DT-5 거짓 빨강 · docs/desktop-os/linux.md). Alt+F4 같은 창 닫기 단축키도 창 관리자 몫
//   VSO_XVFB_WM(실행 파일 하나) · 없으면 PATH의 openbox · 둘 다 없으면 종료 코드 2(긴 시험에 들어가지 않음)
// - 화면 1920×1080×24(층 입구 창 크기 — 판정 표 12 정할 것 3번) · TCP는 듣지 않음
// - 백그라운드 없음 — 띄운 X 서버 · 창 관리자는 시험이 끝나면(성공 · 실패 · 신호) 이 스크립트가 끝낸다
import { spawn, spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"

const here = import.meta.dirname
const SCREEN = "1920x1080x24"

const onPath = (/** @type {string} */ cmd) =>
  spawnSync("sh", ["-c", 'command -v "$0"', cmd], { stdio: "ignore" })
    .status === 0
const wm =
  process.env.VSO_XVFB_WM ?? (onPath("openbox") ? "openbox" : undefined)
if (!onPath("Xvfb")) {
  console.error("Xvfb가 없습니다 — 가상 디스플레이 패키지(xvfb)를 깝니다")
  process.exit(2)
}
if (!wm || !onPath(wm)) {
  console.error(
    `창 관리자가 없습니다(${wm ?? "VSO_XVFB_WM 없음 · PATH에 openbox 없음"}) — 창 관리자 없는 Xvfb는 전체 화면을 들어주지 않아 DT-5 · DT-6이 거짓 빨강입니다. openbox를 깔거나 VSO_XVFB_WM=<창 관리자 실행 파일>`
  )
  process.exit(2)
}

/** @type {import("node:child_process").ChildProcess[]} */
const started = []
const stopAll = () => {
  for (const p of started.reverse())
    if (p.exitCode === null && p.signalCode === null) p.kill("SIGTERM")
}
for (const sig of /** @type {const} */ (["SIGINT", "SIGTERM", "SIGHUP"]))
  process.on(sig, () => {
    stopAll()
    process.exit(130)
  })

let code = 1
try {
  // 빈 디스플레이 번호(잠금 파일이 없는 99부터 — xvfb-run -a와 같은 자리)를 정해 주고, 뜨면 그 번호를 fd 3으로 받는다(-displayfd).
  // 번호를 X 서버에 고르게 하면(-displayfd만) 소켓 폴더가 읽기 전용인 곳(WSLg)에서 번호마다 실패로 보고 끝까지 넘긴다(잰 것)
  let n = 99
  while (existsSync(`/tmp/.X${n}-lock`)) n += 1
  const xvfb = spawn(
    "Xvfb",
    [`:${n}`, "-displayfd", "3", "-screen", "0", SCREEN, "-nolisten", "tcp"],
    { stdio: ["ignore", "ignore", "pipe", "pipe"] }
  )
  started.push(xvfb)
  let xerr = ""
  xvfb.stderr?.on("data", (d) => (xerr += d))
  const display = await new Promise((ok, fail) => {
    let buf = ""
    const timer = setTimeout(
      () => fail(new Error(`Xvfb가 10초 안에 뜨지 않음 — ${xerr.slice(-400)}`)),
      10_000
    )
    xvfb.stdio[3]?.on("data", (d) => {
      buf += d
      if (buf.includes("\n")) {
        clearTimeout(timer)
        ok(`:${buf.trim()}`)
      }
    })
    xvfb.once("exit", (c) => {
      clearTimeout(timer)
      fail(new Error(`Xvfb가 끝남(종료 ${c}) — ${xerr.slice(-400)}`))
    })
  })
  // 화면 있는 세션의 Wayland · 세션 꼴을 물려받지 않게 — 시험 앱은 이 X 서버에만 붙는다
  /** @type {Record<string, string | undefined>} */
  const env = { ...process.env, DISPLAY: display }
  delete env.WAYLAND_DISPLAY
  delete env.XDG_SESSION_TYPE

  const wmp = spawn(wm, [], { env, stdio: "ignore" })
  started.push(wmp)
  // 창 관리자가 붙을 틈(뜨자마자 끝나면 — 다른 창 관리자가 있거나 실행 파일이 틀림 — 그 사실로 멈춤)
  await new Promise((r) => setTimeout(r, 1_500))
  if (wmp.exitCode !== null || wmp.signalCode !== null)
    throw new Error(`창 관리자 ${wm}가 뜨자마자 끝남(종료 ${wmp.exitCode})`)
  console.log(`가상 디스플레이 ${display}(${SCREEN}) · 창 관리자 ${wm}`)

  const run = spawn(
    process.execPath,
    [join(here, "run.mjs"), ...process.argv.slice(2)],
    { env, stdio: "inherit" }
  )
  code = await new Promise((r) => run.once("exit", (c) => r(c ?? 1)))
} catch (e) {
  console.error(`가상 디스플레이 — ${/** @type {Error} */ (e).message}`)
  code = 2
} finally {
  stopAll()
}
process.exit(code)
