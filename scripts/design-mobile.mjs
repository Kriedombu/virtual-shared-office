// 모바일 디자인을 사람이 직접 보고 찍는 실행기 — `pnpm design:mobile ios`(기본) · `pnpm design:mobile android`
// ios: iPhone 18 Pro 시뮬레이터를 켜고 앱(README 「공개 주소」 표의 iOS 시뮬레이터 빌드)이 없으면 받아 깐 뒤 엶. 화면 찍기는 기기 창(Simulator · Xcode 27은 DeviceHub)에서 Cmd+S(바탕화면에 PNG)
// android: 360×800 에뮬레이터(AVD spike_360x800_api36)를 켜고 앱(README 「공개 주소」 표의 Android 설치 파일)이 없으면 받아 깐 뒤 엶. 찍기는 에뮬레이터 옆 막대의 사진기 단추
// 빌드 주소는 README 「공개 주소」 표의 .apk · .tar.gz 링크에서 읽는다(README 안 첫 링크 — 같은 주소가 docs/README-자세히.md 「모바일 보는 길 넷」에도 있음). 앱은 실행할 때 채널 preview 업데이트를 받아 다음 실행에 쓰므로 두 번 연다
// 끝: ios는 열고 바로 끝남 · android는 에뮬레이터 창을 닫거나 Ctrl+C로 끝남. 성공 · 실패 모두 알림 도우미(GATE_NOTIFY · 없으면 홈의 .claude/hooks/notify-done.sh)
import { spawn, spawnSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"

const BID = "com.kriedombu.virtualsharedoffice"
const IOS_DEVICE = "iPhone 18 Pro"
const AVD = "spike_360x800_api36"
const SDK = join(homedir(), "Library", "Android", "sdk")
const ADB = join(SDK, "platform-tools", "adb")
const EMULATOR = join(SDK, "emulator", "emulator")
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const which = process.argv[2] ?? "ios"
const readme = readFileSync(
  join(import.meta.dirname, "..", "README.md"),
  "utf8"
)
const link = (ext) =>
  readme.match(
    new RegExp(`https://expo\\.dev/artifacts/eas/[\\w-]+\\.${ext}`)
  )?.[0]
const work = mkdtempSync(join(tmpdir(), "vso-design-"))
const sh = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8" })
const download = (url, file) => {
  console.log(`앱 받는 중 — ${url}`)
  const r = sh("curl", ["-fsSL", "-o", file, url])
  if (r.status !== 0)
    throw new Error(`받기 실패(기한이 지났을 수 있음): ${url}`)
}

async function ios() {
  const list = JSON.parse(
    sh("xcrun", ["simctl", "list", "devices", "available", "-j"]).stdout
  )
  const dev = Object.entries(list.devices)
    .filter(([rt]) => rt.includes("iOS"))
    .flatMap(([, ds]) => ds)
    .find((d) => d.name === IOS_DEVICE)
  if (!dev) throw new Error(`시뮬레이터 「${IOS_DEVICE}」가 없습니다`)
  if (dev.state !== "Booted") sh("xcrun", ["simctl", "boot", dev.udid])
  // Xcode 27은 Simulator.app 대신 DeviceHub — `open -a Simulator`가 실패하면 DeviceHub의 `devices://` 링크로 그 기기 창을 엶
  // (출처: @expo/cli `ensureSimulatorAppRunning.js` openSimulatorBundleAsync → openDeviceHubAsync 꼴 그대로)
  if (
    sh("open", ["-a", "Simulator", "--args", "-CurrentDeviceUDID", dev.udid])
      .status !== 0 &&
    sh("open", [`devices://device/open?id=${dev.udid}`]).status !== 0
  )
    throw new Error(
      "시뮬레이터 창을 열지 못했습니다(Simulator · DeviceHub 둘 다)"
    )
  const has = sh("xcrun", ["simctl", "get_app_container", dev.udid, BID])
  if (has.status !== 0) {
    const url = link("tar\\.gz")
    if (!url)
      throw new Error(
        "README 「공개 주소」 표에서 iOS 시뮬레이터 빌드 주소를 찾지 못했습니다"
      )
    const tgz = join(work, "app.tar.gz")
    download(url, tgz)
    const dir = join(work, "x")
    mkdirSync(dir)
    sh("tar", ["-xzf", tgz, "-C", dir])
    const app = readdirSync(dir).find((f) => f.endsWith(".app"))
    if (!app) throw new Error("받은 묶음에 .app이 없습니다")
    if (sh("xcrun", ["simctl", "install", dev.udid, join(dir, app)]).status)
      throw new Error("설치 실패")
  }
  for (const n of [1, 2]) {
    sh("xcrun", ["simctl", "terminate", dev.udid, BID])
    sh("xcrun", ["simctl", "launch", dev.udid, BID])
    if (n === 1) await sleep(15_000)
  }
  console.log(
    `열었습니다 — ${IOS_DEVICE} · 화면 찍기: 기기 창(Simulator · Xcode 27은 DeviceHub)에서 Cmd+S(바탕화면에 PNG)`
  )
  return 0
}

async function android() {
  const adb = (...a) => sh(ADB, a)
  const running = () =>
    adb("devices")
      .stdout.split("\n")
      .find((l) => /^emulator-\d+\s+device/.test(l))
  let emu
  if (!running()) {
    emu = spawn(EMULATOR, ["-avd", AVD, "-no-snapshot-save"], {
      stdio: "ignore",
    })
    console.log(`에뮬레이터 켜는 중 — ${AVD}(360×800)`)
  }
  for (let i = 0; i < 120; i++) {
    const s = running()?.split(/\s+/)[0]
    if (
      s &&
      sh(ADB, [
        "-s",
        s,
        "shell",
        "getprop",
        "sys.boot_completed",
      ]).stdout.trim() === "1"
    )
      break
    await sleep(2000)
  }
  const serial = running()?.split(/\s+/)[0]
  if (!serial) throw new Error("에뮬레이터가 뜨지 않았습니다")
  const a = (...x) => sh(ADB, ["-s", serial, ...x])
  if (!a("shell", "pm", "path", BID).stdout.includes("package:")) {
    const url = link("apk")
    if (!url)
      throw new Error(
        "README 「공개 주소」 표에서 Android 설치 파일 주소를 찾지 못했습니다"
      )
    const apk = join(work, "app.apk")
    download(url, apk)
    if (a("install", "-r", apk).status) throw new Error("설치 실패")
  }
  for (const n of [1, 2]) {
    a("shell", "am", "force-stop", BID)
    a(
      "shell",
      "monkey",
      "-p",
      BID,
      "-c",
      "android.intent.category.LAUNCHER",
      "1"
    )
    if (n === 1) await sleep(20_000)
  }
  console.log(
    `열었습니다 — ${AVD} · 화면 찍기: 에뮬레이터 옆 막대의 사진기 단추(바탕화면에 PNG) · 끝내려면 에뮬레이터 창을 닫거나 Ctrl+C`
  )
  // DESIGN_NO_WAIT=1이면 에뮬레이터를 기다리지 않고 끝냄(세션이 길만 확인할 때 — 끝낸 뒤 `adb emu kill`)
  if (!emu || process.env.DESIGN_NO_WAIT === "1") {
    emu?.unref()
    return 0
  }
  return await new Promise((r) => emu.on("exit", () => r(0)))
}

let code = 1
let note = ""
try {
  if (which !== "ios" && which !== "android")
    throw new Error("쓰는 법: pnpm design:mobile [ios | android]")
  code = which === "ios" ? await ios() : await android()
} catch (e) {
  note = e.message
  console.error(note)
}
const summary = join(work, "요약.txt")
writeFileSync(
  summary,
  `design:mobile ${which} 끝 — 종료 코드 ${code}${note ? ` · ${note}` : ""}\n`
)
const notify =
  process.env.GATE_NOTIFY ??
  join(homedir(), ".claude", "hooks", "notify-done.sh")
if (existsSync(notify))
  spawnSync(notify, [`design:mobile ${which}`, summary], {
    stdio: "ignore",
    timeout: 30_000,
  })
process.exit(code)
