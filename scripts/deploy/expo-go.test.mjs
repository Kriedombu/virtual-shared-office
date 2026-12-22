// 길 2 — 누구나 Expo Go로 여는 자체 호스팅 업데이트(D-074)의 꼴(node --test · 루트 `pnpm test`)
// 1. 매니페스트: 절대 주소 · 해시(sha256 base64url · 번들 key md5) · 런타임 exposdk:<SDK>.0.0 · EAS 소유 줄을 뺌 · 내용이 같으면 같은 id
// 2. 모바일 vercel.json: `/go` + expo-platform 머리글 → 플랫폼 매니페스트 · 프로토콜 머리글 · SPA 되돌림보다 앞
// 3. 로컬 흉내(static-vercel)가 같은 규칙으로 답함 — 머리글이 없으면 웹 앱(index.html)
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { test } from "node:test"

import {
  EXPO_GO_BASE,
  EXPO_GO_LAUNCH_BASE,
  EXPO_GO_LINK,
  clientConfig,
  contentId,
  expoGoRules,
  manifestFor,
  writeExpoGo,
} from "./expo-go.mjs"
import { MOBILE, SERVER_URL } from "./targets.mjs"
import { readConfig } from "./vercel-config.mjs"
import { startStatic } from "../lib/static-vercel.mjs"

const ROOT = resolve(import.meta.dirname, "../..")

const config = {
  name: "앱",
  slug: "demo-slug",
  sdkVersion: "58.0.0",
  owner: "someone",
  runtimeVersion: "exposdk:58.0.0",
  updates: { url: "https://u.expo.dev/x" },
  extra: { eas: { projectId: "x" }, other: 1 },
}
const files = {
  bundle: "_expo/static/js/android/index-a.js",
  assets: [
    { path: "assets/aaa", ext: "png" },
    { path: "assets/aaa", ext: "png" },
    { path: "assets/bbb", ext: "ttf" },
  ],
}
const body = {
  "_expo/static/js/android/index-a.js": "var a=1",
  "assets/aaa": "A",
  "assets/bbb": "B",
}
const read = (rel) => Buffer.from(body[rel])
const make = (over = {}) =>
  manifestFor({
    config,
    files,
    read: over.read ?? read,
    base: EXPO_GO_BASE,
    launchBase: over.launchBase ?? EXPO_GO_LAUNCH_BASE,
    createdAt: "2026-12-23T00:00:00.000Z",
  })

test("주소: 매니페스트는 모바일 공개 주소의 /go · 여는 주소는 공개 서버 exps://…/go/<모바일 호스트>(D-075)", () => {
  assert.equal(EXPO_GO_BASE, `${MOBILE.url}/go`)
  assert.equal(
    EXPO_GO_LINK,
    `exps://${new URL(SERVER_URL).host}/go/${new URL(MOBILE.url).host}`
  )
  // 공개 서버는 허용 출처의 호스트로만 돌려보낸다 — 모바일 주소가 render.yaml ALLOWED_ORIGINS에 있어야 한다
  const yaml = readFileSync(join(ROOT, "render.yaml"), "utf8")
  const lines = yaml.split("\n")
  const line = lines.findIndex((l) => l.includes("key: ALLOWED_ORIGINS"))
  assert.ok(line >= 0)
  const origins = (lines[line + 1] ?? "")
    .replace(/^\s*value:\s*/, "")
    .split(",")
  assert.ok(origins.includes(MOBILE.url), origins.join(" "))
})

test("매니페스트: 절대 주소 · 해시 · 런타임 · 자산 중복 뺌 · 번들만 공개 서버를 거침(D-075)", () => {
  const m = make()
  assert.equal(m.runtimeVersion, "exposdk:58.0.0")
  // iOS Expo Go는 번들 주소의 호스트로 개발 연결을 연다 — 번들이 Vercel이면 그 되풀이가 Vercel 검문을 부른다
  assert.equal(
    EXPO_GO_LAUNCH_BASE,
    `${SERVER_URL}/go/${new URL(MOBILE.url).host}`
  )
  assert.equal(m.launchAsset.url, `${EXPO_GO_LAUNCH_BASE}/${files.bundle}`)
  assert.ok(!m.launchAsset.url.startsWith(MOBILE.url))
  assert.equal(
    m.launchAsset.hash,
    createHash("sha256").update("var a=1").digest("base64url")
  )
  assert.equal(
    m.launchAsset.key,
    createHash("md5").update("var a=1").digest("hex")
  )
  assert.equal(m.launchAsset.contentType, "application/javascript")
  assert.deepEqual(
    m.assets.map((a) => [a.key, a.contentType, a.fileExtension, a.url]),
    [
      ["aaa", "image/png", ".png", `${EXPO_GO_BASE}/assets/aaa`],
      ["bbb", "font/ttf", ".ttf", `${EXPO_GO_BASE}/assets/bbb`],
    ]
  )
  for (const u of [m.launchAsset.url, ...m.assets.map((a) => a.url)])
    assert.match(u, /^https:\/\//)
})

test("매니페스트: EAS 소유 · 업데이트 주소 · 런타임 줄을 expoClient에서 뺌(원본은 그대로)", () => {
  const m = make()
  assert.equal(m.extra.expoClient.owner, undefined)
  assert.equal(m.extra.expoClient.updates, undefined)
  assert.equal(m.extra.expoClient.runtimeVersion, undefined)
  assert.deepEqual(m.extra.expoClient.extra, { other: 1 })
  assert.equal(m.extra.scopeKey, "@anonymous/demo-slug-expo-go")
  assert.equal(config.owner, "someone")
  assert.deepEqual(clientConfig({ slug: "s" }), { slug: "s" })
})

test("id: UUID 꼴 · 내용이 같으면 같고 번들 · 주소가 바뀌면 다름", () => {
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  assert.match(make().id, uuid)
  assert.equal(make().id, make().id)
  const changed = make({
    read: (rel) => Buffer.from(rel === files.bundle ? "var a=2" : body[rel]),
  })
  assert.notEqual(changed.id, make().id)
  // 번들 주소만 바뀌어도 다른 id — 받아 둔 옛 매니페스트로 띄우지 않게(D-075)
  assert.notEqual(make({ launchBase: EXPO_GO_BASE }).id, make().id)
  assert.match(contentId(["x"]), uuid)
})

test("writeExpoGo: 실제로 쓰는 매니페스트의 번들은 공개 서버 · 자산은 Vercel(D-075)", () => {
  const exp = mkdtempSync(join(tmpdir(), "expo-go-export-"))
  const out = mkdtempSync(join(tmpdir(), "expo-go-out-"))
  for (const [rel, text] of Object.entries(body)) {
    mkdirSync(join(exp, rel, ".."), { recursive: true })
    writeFileSync(join(exp, rel), text)
  }
  writeFileSync(
    join(exp, "metadata.json"),
    JSON.stringify({ fileMetadata: { ios: files, android: files } })
  )
  writeExpoGo(exp, out, config, "2026-12-23T00:00:00.000Z")
  for (const p of ["ios", "android"]) {
    const m = JSON.parse(readFileSync(join(out, "go", `${p}.json`), "utf8"))
    assert.equal(m.launchAsset.url, `${EXPO_GO_LAUNCH_BASE}/${files.bundle}`)
    for (const a of m.assets) assert.ok(a.url.startsWith(`${EXPO_GO_BASE}/`))
  }
})

test("모바일 vercel.json: /go 규칙이 SPA 되돌림보다 앞 · 다른 앱에는 없음", () => {
  const c = readConfig("mobile")
  const { rewrites, headers } = expoGoRules()
  assert.deepEqual(c.rewrites.slice(0, rewrites.length), rewrites)
  assert.equal(c.rewrites.at(-1).source, "/(.*)")
  for (const h of headers)
    assert.ok(c.headers.some((x) => x.source === h.source && x.has))
  for (const app of ["web", "admin", "kiosk"])
    assert.ok(!JSON.stringify(readConfig(app)).includes("expo-platform"), app)
})

test("로컬 흉내: expo-platform 머리글이면 플랫폼 매니페스트 · 프로토콜 머리글 · 없으면 웹 앱", async () => {
  const dir = mkdtempSync(join(tmpdir(), "expo-go-"))
  mkdirSync(join(dir, "go"))
  writeFileSync(join(dir, "index.html"), "<!doctype html>web")
  writeFileSync(join(dir, "go", "ios.json"), '{"p":"ios"}')
  writeFileSync(join(dir, "go", "android.json"), '{"p":"android"}')
  const server = await startStatic(dir, readConfig("mobile"))
  try {
    for (const p of ["ios", "android"]) {
      const r = await fetch(`${server.url}/go`, {
        headers: { "expo-platform": p },
      })
      assert.equal(r.status, 200)
      assert.deepEqual(await r.json(), { p })
      assert.equal(r.headers.get("expo-protocol-version"), "1")
      assert.equal(r.headers.get("expo-sfv-version"), "0")
      assert.equal(r.headers.get("content-type"), "application/json")
    }
    const web = await fetch(`${server.url}/go`)
    assert.equal(await web.text(), "<!doctype html>web")
    assert.equal(web.headers.get("expo-protocol-version"), null)
  } finally {
    await server.stop()
  }
})
