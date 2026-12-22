// 길 2 — Expo 계정 없이 누구나 Expo Go로 여는 자체 호스팅 업데이트(D-074 · 판정 표 16 검증기록 §8)
// 까닭: 2026-05-12부터 Expo Go는 EAS Update를 그 프로젝트 소유자 · 조직 구성원에게만 연다(Expo changelog
//   expo-go-loading-changes-may-2026). 자체 호스팅 업데이트(Expo Updates 프로토콜 expo-updates-1 · Hermes 바이트코드가 아닌
//   일반 JS 번들)는 계속 연다 → 모바일 웹과 같은 Vercel 프로젝트의 `/go` 아래에 매니페스트 · 번들 · 자산을 올린다
//   (꼴의 출처: 공개 사례 fuel-factor PR #11 — 루트 대신 `/go`로 옮겨 웹 내보내기와 겹치지 않게 함)
// 매니페스트 주소: <모바일 주소>/go — Expo Go가 https로 `/go`를 `expo-platform` 머리글과 함께 부르면
//   vercel.json rewrites가 `/go/<플랫폼>.json`으로 돌리고 headers가 프로토콜 머리글을 붙인다
// 번들 주소(launchAsset): <공개 서버>/go/<모바일 주소 호스트>/_expo/…(D-075) — iOS Expo Go(개발용 React Native 빌드)는 번들 주소의
//   호스트로 개발 연결 `wss://…/message`를 열고 실패하면 다시 붙는다(Expo Go `EXReactAppManager.mm` bundleUrl · `EXVersionManagerObjC.mm`
//   hostDidStart). 번들 주소가 Vercel이면 그 되풀이가 Vercel DDoS 방어에 걸려 같은 IP를 검문했다(검증기록 16 §10) → 번들만 공개 서버를 거치게 하고
//   공개 서버가 Vercel로 302 · `/message`를 받아 둔다(apps/simulator/src/expo-go.ts). 자산은 Vercel 주소 그대로
// 여는 주소(QR): exps://<공개 서버 호스트>/go/<모바일 주소 호스트> — 매니페스트도 공개 서버가 Vercel `/go`로 302
// 실행: `pnpm expo-go:qr`(README QR 그림 · 터미널 QR) — 올리기는 `pnpm deploy:mobile`이 웹 내보내기와 함께 한다(scripts/deploy/vercel.mjs)
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, join, resolve } from "node:path"

import { MOBILE, SERVER_URL } from "./targets.mjs"

export const EXPO_GO_PATH = "/go"
/** 매니페스트 · 번들 · 자산의 절대 주소 머리(Expo Go는 상대 주소를 풀지 않는다) */
export const EXPO_GO_BASE = `${MOBILE.url}${EXPO_GO_PATH}`
/** 번들 주소의 머리 — 공개 서버가 `${EXPO_GO_BASE}`로 302하고 개발 연결을 받아 둔다(D-075) */
export const EXPO_GO_LAUNCH_BASE = `${SERVER_URL}${EXPO_GO_PATH}/${new URL(MOBILE.url).host}`
/** 누구나 여는 주소(QR에 넣는 값) — 공개 서버를 거쳐 모바일 `/go`로(D-075) */
export const EXPO_GO_LINK = EXPO_GO_LAUNCH_BASE.replace(/^https:/, "exps:")
export const PLATFORMS = /** @type {const} */ (["ios", "android"])
const QR_FILE = "docs/screenshots/mobile-expo-go-qr.png"

const PROTOCOL_HEADERS = [
  { key: "Content-Type", value: "application/json" },
  { key: "expo-protocol-version", value: "1" },
  { key: "expo-sfv-version", value: "0" },
  { key: "Cache-Control", value: "no-cache" },
]

/** 모바일 vercel.json에 더할 규칙 — rewrites는 SPA 되돌림보다 앞(먼저 맞는 것이 이김) */
export function expoGoRules() {
  return {
    rewrites: PLATFORMS.map((p) => ({
      source: EXPO_GO_PATH,
      has: [{ type: "header", key: "expo-platform", value: p }],
      destination: `${EXPO_GO_PATH}/${p}.json`,
    })),
    headers: [
      {
        source: EXPO_GO_PATH,
        has: [{ type: "header", key: "expo-platform" }],
        headers: PROTOCOL_HEADERS,
      },
    ],
  }
}

const TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  ttf: "font/ttf",
  otf: "font/otf",
  json: "application/json",
}
const sha256 = (b) => createHash("sha256").update(b).digest("base64url")
const md5 = (b) => createHash("md5").update(b).digest("hex")

/** `expo config --type public` → 매니페스트 extra.expoClient(EAS 소유 · 업데이트 주소 · 런타임 줄을 뺌 — 사례 꼴) */
export function clientConfig(config) {
  const c = structuredClone(config)
  delete c.updates
  delete c.owner
  delete c.runtimeVersion
  if (c.extra) delete c.extra.eas
  return c
}

/** 내용에서 나온 UUID — 같은 번들이면 같은 id(다시 올려도 Expo Go가 새 업데이트로 받지 않음) · 바뀌면 다른 id */
export function contentId(parts) {
  const h = createHash("sha256").update(parts.join("\n")).digest("hex")
  const v = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${v}${h.slice(17, 20)}-${h.slice(20, 32)}`
}

/**
 * 한 플랫폼의 매니페스트(Expo Updates 프로토콜 expo-updates-1)
 * @param {{ config: any, files: { bundle: string, assets: { path: string, ext: string }[] }, read: (rel: string) => Buffer, base: string, launchBase?: string, createdAt: string }} input
 * base = 자산 주소 머리 · launchBase = 번들 주소 머리(없으면 base)
 */
export function manifestFor({
  config,
  files,
  read,
  base,
  launchBase = base,
  createdAt,
}) {
  const bundle = read(files.bundle)
  const seen = new Set()
  const assets = []
  for (const { path, ext } of files.assets) {
    if (seen.has(path)) continue
    seen.add(path)
    const data = read(path)
    assets.push({
      hash: sha256(data),
      key: basename(path),
      contentType: TYPES[ext] ?? "application/octet-stream",
      fileExtension: `.${ext}`,
      url: `${base}/${path}`,
    })
  }
  const launchAsset = {
    hash: sha256(bundle),
    key: md5(bundle),
    contentType: "application/javascript",
    url: `${launchBase}/${files.bundle}`,
  }
  return {
    // 주소도 넣는다 — 주소만 바뀐 매니페스트를 Expo Go가 같은 업데이트로 보고 받아 둔 옛 매니페스트(옛 번들 주소)로 띄우지 않게
    id: contentId([
      launchAsset.hash,
      launchAsset.url,
      ...assets.flatMap((a) => [a.hash, a.url]),
    ]),
    createdAt,
    runtimeVersion: `exposdk:${String(config.sdkVersion).split(".")[0]}.0.0`,
    launchAsset,
    assets,
    metadata: {},
    extra: {
      expoClient: clientConfig(config),
      scopeKey: `@anonymous/${config.slug}-expo-go`,
    },
  }
}

/**
 * `expo export --platform ios --platform android --no-bytecode` 결과(exportDir)를 웹 결과 폴더(outDir)의 `/go` 아래로 옮기고
 * 플랫폼마다 매니페스트를 쓴다 — 돌려주는 값: 플랫폼마다 자산 수
 */
export function writeExpoGo(exportDir, outDir, config, createdAt) {
  const meta = JSON.parse(
    readFileSync(join(exportDir, "metadata.json"), "utf8")
  )
  const target = join(outDir, EXPO_GO_PATH.slice(1))
  mkdirSync(target, { recursive: true })
  cpSync(join(exportDir, "_expo"), join(target, "_expo"), { recursive: true })
  cpSync(join(exportDir, "assets"), join(target, "assets"), { recursive: true })
  const counts = {}
  for (const p of PLATFORMS) {
    const manifest = manifestFor({
      config,
      files: meta.fileMetadata[p],
      read: (rel) => readFileSync(join(exportDir, rel)),
      base: EXPO_GO_BASE,
      launchBase: EXPO_GO_LAUNCH_BASE,
      createdAt,
    })
    writeFileSync(join(target, `${p}.json`), JSON.stringify(manifest))
    counts[p] = manifest.assets.length
  }
  return counts
}

if (import.meta.main) {
  const [command] = process.argv.slice(2)
  if (command !== "qr") {
    console.error("멈춤: 명령은 qr")
    process.exit(1)
  }
  // vercel-config.mjs가 이 파일을 가져다 쓰므로 거기서 ROOT를 받지 않는다(순환 가져오기 — 최상위 await가 끝나지 않음)
  const ROOT = resolve(import.meta.dirname, "../..")
  const r = spawnSync(
    "pnpm",
    [
      "dlx",
      "qrcode@1.5.4",
      "-o",
      QR_FILE,
      "-w",
      "360",
      "-q",
      "2",
      EXPO_GO_LINK,
    ],
    { cwd: ROOT, stdio: ["ignore", "inherit", "inherit"] } // 표준 입력을 닫음 — qrcode CLI는 터미널이 아닌 입력이 열려 있으면 그 입력을 기다린다
  )
  if (r.status !== 0) process.exit(r.status ?? 1)
  spawnSync("pnpm", ["dlx", "qrcode@1.5.4", "--small", EXPO_GO_LINK], {
    cwd: ROOT,
    stdio: ["ignore", "inherit", "inherit"],
  })
  if (process.platform === "darwin")
    spawnSync("open", [QR_FILE], { cwd: ROOT, stdio: "ignore" })
  console.log(`QR ${QR_FILE} — ${EXPO_GO_LINK}`)
}
