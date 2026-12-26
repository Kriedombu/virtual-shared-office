// 모바일 앱을 EAS에 올린다 — 업데이트(소유자 · 구성원의 Expo Go — 누구나 여는 길 2는 expo-go.mjs) · 빌드(길 3 Android 설치 파일 · 길 4 iOS 시뮬레이터)(판정 표 16 MS-5 · MS-6 · MS-14 · MS-23 · MS-29)
// 실행: `pnpm eas:qr`(EAS 채널 QR을 터미널에 — 소유자 · 구성원만 열림 · D-074) · `pnpm eas:update` · `pnpm eas:build apk-preview` · `pnpm eas:build ios-simulator`
// 🔴 EAS 프로젝트 만들기(`eas init`)는 첫 배포라 대화에서 승인받은 뒤 한 번(2026-12-21 승인 · 끝남). 같은 프로젝트에 업데이트 · 빌드를 다시 올리는 것은 묻지 않는다
//    빌드는 무료 횟수(Android 15 · iOS 15 — 플랜 573행)를 쓴다 — 빌드 전에 로컬 내보내기 · `expo-doctor`가 초록인지 본다(MS-3)
// 차례 — 하나라도 어긋나면 올리지 않고 0이 아닌 값으로 끝난다
//   1. `eas whoami` 첫 줄 = targets EAS.account(다르면 멈춤 — 다른 계정으로 돌려 올리지 않음)
//   2. app.config.ts · eas.json = targets EAS · SERVER_URL(eas-config.mjs)
//   3. update: 네이티브 지문이 깔린 빌드(apps/mobile/native-builds.json)와 같은지 — 다르면 멈춤(D-115 · eas-fingerprint.mjs)
//      → `eas update --channel <채널> --environment preview`(SDK 55부터 --environment 필요 — 문서) · 서버 주소는 EXPO_PUBLIC_SERVER_URL로 넘김
//      → 내보낸 번들에 서버 주소가 있고 이 기계 주소가 없는지 → 업데이트 묶음 ID · 대시보드 주소
//      build: `eas build --profile <프로필> --platform <android|ios> --no-wait` → 빌드 ID · 대시보드 주소 → native-builds.json에 빌드 ID · 커밋 · 지문(커밋은 사람 · 세션)(빌드는 원격에서 15분 안팎 — 결과는 `eas build:view`)
// CLI는 깔지 않고 판을 고정해 부른다(`pnpm dlx eas-cli@<EAS.cli>` — MS-6). 계정 메일 등 whoami의 나머지 줄은 찍지 않는다
// 끝나면 성공 · 실패 모두 알림 도우미(GATE_NOTIFY · 없으면 홈의 .claude/hooks/notify-done.sh가 있을 때만)
import { spawnSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import {
  MOBILE_DIR,
  PROFILES,
  easMismatches,
  readAppConfig,
  readEasJson,
} from "./eas-config.mjs"
import {
  RECORD,
  nativeFingerprint,
  readRecord,
  staleBuilds,
  writeRecord,
} from "./eas-fingerprint.mjs"
import { EAS, SERVER_URL } from "./targets.mjs"
import { ROOT } from "./vercel-config.mjs"

const LOCAL_ADDRESS = /127\.0\.0\.1|localhost:8787/
/** Expo Go가 여는 채널 주소(런타임 = SDK 판 정책 — app.config.ts runtimeVersion · 검증기록 16 §2-2) */
export const CHANNEL_URL = `exp://u.expo.dev/${EAS.projectId}?channel-name=${EAS.channel}&runtime-version=exposdk:58.0.0`
const OUT = "dist-update"

const eas = (args, opts = {}) =>
  spawnSync("pnpm", ["dlx", `eas-cli@${EAS.cli}`, ...args], {
    cwd: MOBILE_DIR,
    encoding: "utf8",
    ...opts,
  })

function finish(code, summary) {
  const notify =
    process.env.GATE_NOTIFY ??
    join(homedir(), ".claude", "hooks", "notify-done.sh")
  if (existsSync(notify))
    spawnSync(notify, ["eas", summary], { stdio: "ignore", timeout: 30_000 })
  process.exit(code)
}

function stop(message) {
  console.error(`멈춤: ${message}`)
  finish(1, `eas 멈춤 — ${message}\n`)
}

const [command, profile] = process.argv.slice(2)
if (command === "qr") {
  // EAS 채널 QR — Expo 소유자 · 조직 구성원만 연다(2026-05-12 Expo Go 정책 · D-074). 누구나 여는 README QR은 `pnpm expo-go:qr`(scripts/deploy/expo-go.mjs)
  // 사람이 휴대폰으로 찍을 QR — 터미널에만 그린다(계정 · 올리기 없음)
  const r = spawnSync("pnpm", ["dlx", "qrcode@1.5.4", "--small", CHANNEL_URL], {
    cwd: ROOT,
    stdio: ["ignore", "inherit", "inherit"], // 표준 입력을 닫음 — qrcode CLI는 터미널이 아닌 입력이 열려 있으면 그 입력을 기다린다
  })
  if (r.status !== 0) stop(`qrcode 종료 ${r.status}`)
  console.log(`EAS 채널(소유자 · 구성원만) — ${CHANNEL_URL}`)
  process.exit(0)
}
if (command !== "update" && command !== "build")
  stop("명령은 update · build <프로필> · qr")
if (command === "build" && !(profile in PROFILES))
  stop(`빌드 프로필은 ${Object.keys(PROFILES).join(" · ")} 중에서`)

// 1. 계정
const who = eas(["whoami"])
const account = (who.stdout ?? "").split("\n")[0]?.trim()
if (who.status !== 0 || account !== EAS.account)
  stop(
    `eas whoami 첫 줄이 ${EAS.account}가 아닙니다(${who.status === 0 ? account : "로그인 안 됨"}) — 사람이 eas login`
  )

// 2. 설정
const problems = easMismatches(await readAppConfig(), readEasJson())
if (problems.length)
  stop(`설정이 targets.mjs와 다릅니다\n${problems.join("\n")}`)

const head = spawnSync("git", ["log", "-1", "--format=%h %s"], {
  encoding: "utf8",
}).stdout.trim()

if (command === "update") {
  // 3. 네이티브 지문(D-115) — 깔린 빌드와 다르면 업데이트가 그 빌드에서 죽고 옛 묶음으로 되돌아간다
  const stale = staleBuilds(readRecord(), nativeFingerprint)
  if (stale.length)
    stop(
      `업데이트를 내지 않습니다 — 네이티브가 빌드와 다름\n${stale.join("\n")}`
    )
  // 4. 업데이트
  const r = eas(
    [
      "update",
      "--channel",
      EAS.channel,
      "--environment",
      "preview",
      "--message",
      head,
      "--input-dir",
      OUT,
      "--clear-cache",
      "--json",
      "--non-interactive",
    ],
    {
      env: { ...process.env, EXPO_PUBLIC_SERVER_URL: SERVER_URL },
      stdio: ["ignore", "pipe", "inherit"],
    }
  )
  if (r.status !== 0) stop(`eas update 종료 ${r.status}`)
  const bundles = readdirSync(join(MOBILE_DIR, OUT), { recursive: true })
    .map((f) => join(MOBILE_DIR, OUT, String(f)))
    .filter((f) => /\.(hbc|js)$/.test(f) && statSync(f).isFile())
  const bodies = bundles.map((f) => readFileSync(f).toString("latin1"))
  if (!bundles.length || !bodies.every((b) => b.includes(SERVER_URL)))
    stop(`올린 번들에 서버 주소 ${SERVER_URL}가 없습니다(${bundles.length}개)`)
  if (bodies.some((b) => LOCAL_ADDRESS.test(b)))
    stop("올린 번들에 이 기계 주소가 있습니다")
  const updates = JSON.parse(r.stdout)
  const group = updates[0]?.group
  const lines = updates.map(
    (u) => `${u.platform} · 런타임 ${u.runtimeVersion} · 업데이트 ${u.id}`
  )
  const page = `https://expo.dev/accounts/${EAS.account}/projects/${(await readAppConfig()).slug}/updates/${group}`
  const summary = `eas update 끝 — 채널 ${EAS.channel} · 묶음 ${group} · ${head}\n${lines.join("\n")}\n대시보드(QR): ${page}\n`
  console.log(summary)
  finish(0, summary)
} else {
  // 3. 빌드(원격 — 기다리지 않음) · 이 작업 트리의 네이티브 지문을 함께 적음(D-115)
  const fingerprint = nativeFingerprint(PROFILES[profile])
  const commit = spawnSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).stdout.trim()
  const r = eas(
    [
      "build",
      "--profile",
      profile,
      "--platform",
      PROFILES[profile],
      "--message",
      head,
      "--no-wait",
      "--json",
      "--non-interactive",
    ],
    { stdio: ["ignore", "pipe", "inherit"] }
  )
  if (r.status !== 0) stop(`eas build 종료 ${r.status}`)
  const builds = JSON.parse(r.stdout)
  const record = readRecord()
  record[profile] = {
    platform: PROFILES[profile],
    buildId: builds[0].id,
    commit,
    fingerprint,
    at: new Date().toISOString(),
  }
  writeRecord(record)
  const lines = builds.map(
    (b) =>
      `${b.platform} · 빌드 ${b.id} · https://expo.dev/accounts/${EAS.account}/projects/${b.project?.slug ?? "virtual-shared-office"}/builds/${b.id}`
  )
  const summary = `eas build 시작 — 프로필 ${profile} · ${head}\n${lines.join("\n")}\n결과: pnpm dlx eas-cli@${EAS.cli} build:view <빌드 ID>\n지문 ${fingerprint.slice(0, 10)} → ${RECORD.slice(RECORD.indexOf("apps/"))}(빌드가 끝나면 커밋)\n`
  console.log(summary)
  finish(0, summary)
}
