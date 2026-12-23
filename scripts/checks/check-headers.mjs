// 응답 머리글 검사(판정 표 13 DR-9 · DR-10 · 사람이 정할 것 4 · 5번) — 꼴의 출처: B2B web `scripts/check-headers.mjs`(1-14행 무엇을 보는가 · 26-33행 머리글 다섯 · 35-49행 CSP 지시어 · Permissions-Policy)
// 앱마다 문서(`/`) · 안쪽 주소(SPA 되돌림) · 첫 화면이 부르는 스크립트 하나 · 없는 파일 주소의 응답에서 본다:
//   1. CSP가 한 벌 · 지시어 표 CSP_MUST가 모두 · script-src에 'unsafe-inline' · 'unsafe-eval' 없음 · `*` 없음 · connect-src에 서버 출처(https · wss — 로컬은 http · ws)
//   2. 머리글 다섯 — X-Frame-Options DENY · X-Content-Type-Options nosniff · Referrer-Policy · Strict-Transport-Security(max-age 1년 이상) · X-Robots-Tag noindex
//   3. Permissions-Policy — 카메라 · 마이크 · 위치 끔
//   4. 문서 · 안쪽 주소는 200 · HTML · 앱 뿌리(`<div id="root">`)
// 사용:
//   로컬(게이트 `pnpm check:headers` — 빌드 뒤): 빌드 폴더(web dist · admin dist-demo · kiosk dist · hub dist)를 앱의 vercel.json대로 내는 로컬 정적 서버(scripts/lib/static-vercel.mjs)에 대고 본다
//   공개 주소(배포 뒤 한 번 · 사람이 부름): `pnpm public:headers`(= `--public` — 주소는 scripts/deploy/targets.mjs) — 게이트 · CI에 넣지 않는다
//     주소가 다르면 `--web <주소> --admin <주소> --kiosk <주소> --hub <주소> --server <Render 주소>`로 하나씩 덮는다
// 위반 주입: vercel.json에서 머리글 하나를 빼거나 CSP에 'unsafe-eval'을 넣으면 빨강(검증기록 13)
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"

import { APPS, DEPLOY, HUB, SERVER_URL } from "../deploy/targets.mjs"
import { ROOT } from "../deploy/vercel-config.mjs"
import { startStatic } from "../lib/static-vercel.mjs"

const CSP_MUST = {
  "default-src": ["'self'"],
  "script-src": ["'self'"],
  "style-src": ["'self'"],
  "img-src": ["'self'"],
  "font-src": ["'self'"],
  "connect-src": ["'self'"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
}
const EXACT = {
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
}
const PERMISSIONS_MUST = ["camera=()", "microphone=()", "geolocation=()"]
const YEAR = 31_536_000

/** 「a b; c d」 → { a: [b], c: [d] } — 같은 지시어가 두 번이면(두 벌이 「,」로 합쳐짐) __dup */
export function parseCsp(value) {
  const out = {}
  for (const part of value.split(/[;,]/)) {
    const [name, ...vals] = part.trim().split(/\s+/)
    if (!name) continue
    if (out[name]) out.__dup = name
    out[name] = vals
  }
  return out
}

/** 서버 주소 → connect-src에 있어야 할 출처 둘 */
function serverOrigins(serverUrl) {
  const u = new URL(serverUrl)
  const ws = u.protocol === "https:" ? "wss:" : "ws:"
  return [u.origin, `${ws}//${u.host}`]
}

/** 응답 하나의 머리글 — 문제 목록 */
export function lookHeaders(label, headers, serverUrl) {
  const bad = []
  const csp = headers.get("content-security-policy")
  if (csp === null) bad.push(`${label}: Content-Security-Policy 없음`)
  else {
    const d = parseCsp(csp)
    if (d.__dup) bad.push(`${label}: CSP가 두 벌(${d.__dup} 두 번)`)
    for (const [name, wants] of Object.entries(CSP_MUST))
      for (const want of wants)
        if (!(d[name] ?? []).includes(want))
          bad.push(`${label}: CSP ${name}에 ${want} 없음`)
    for (const v of ["'unsafe-inline'", "'unsafe-eval'"])
      if ((d["script-src"] ?? []).includes(v))
        bad.push(`${label}: CSP script-src에 ${v}`)
    if (/(^|\s)\*(\s|;|$)/.test(csp) || /\*\./.test(csp))
      bad.push(`${label}: CSP에 와일드카드`)
    for (const o of serverOrigins(serverUrl))
      if (!(d["connect-src"] ?? []).includes(o))
        bad.push(`${label}: CSP connect-src에 서버 출처 ${o} 없음`)
  }
  for (const [name, want] of Object.entries(EXACT))
    if (headers.get(name) !== want)
      bad.push(`${label}: ${name} = ${headers.get(name)}(기대 ${want})`)
  const hsts = headers.get("strict-transport-security")
  const ages = [...(hsts ?? "").matchAll(/max-age=(\d+)/g)].map((m) =>
    Number(m[1])
  )
  if (ages.length === 0 || ages.some((a) => a < YEAR))
    bad.push(`${label}: Strict-Transport-Security = ${hsts}(max-age 1년 이상)`)
  if (!/\bnoindex\b/.test(headers.get("x-robots-tag") ?? ""))
    bad.push(`${label}: X-Robots-Tag noindex 없음`)
  const pp = (headers.get("permissions-policy") ?? "")
    .split(",")
    .map((s) => s.trim())
  for (const want of PERMISSIONS_MUST)
    if (!pp.includes(want))
      bad.push(`${label}: Permissions-Policy에 ${want} 없음`)
  return bad
}

/** 앱 하나(base 주소) — 문서 · 안쪽 주소 · 스크립트 · 없는 파일 */
export async function checkApp(name, base, serverUrl) {
  const bad = []
  const get = async (path) => {
    const r = await fetch(new URL(path, base), { redirect: "manual" })
    return { r, text: await r.text() }
  }
  const doc = await get("/")
  bad.push(...lookHeaders(`${name} /`, doc.r.headers, serverUrl))
  const isApp = (x) =>
    x.r.status === 200 &&
    (x.r.headers.get("content-type") ?? "").startsWith("text/html") &&
    x.text.includes('<div id="root">')
  if (!isApp(doc))
    bad.push(`${name} /: 200 · HTML · 앱 뿌리가 아님(${doc.r.status})`)
  const deep = await get("/vso-check/deep?x=1")
  bad.push(...lookHeaders(`${name} 안쪽 주소`, deep.r.headers, serverUrl))
  if (!isApp(deep))
    bad.push(`${name} 안쪽 주소: SPA 되돌림이 아님(${deep.r.status})`)
  const script = /<script[^>]*\bsrc="(\/assets\/[^"]+\.js)"/.exec(doc.text)?.[1]
  if (script === undefined) bad.push(`${name}: 문서에 /assets 스크립트가 없음`)
  else {
    const s = await get(script)
    bad.push(...lookHeaders(`${name} ${script}`, s.r.headers, serverUrl))
    if (
      s.r.status !== 200 ||
      !/javascript/.test(s.r.headers.get("content-type") ?? "")
    )
      bad.push(`${name} ${script}: 스크립트로 오지 않음(${s.r.status})`)
  }
  const missing = await get("/assets/vso-check-missing.js")
  bad.push(...lookHeaders(`${name} 없는 파일`, missing.r.headers, serverUrl))
  return bad
}

/** 앱 셋 · 허브 — [{ name, url }] · 문제 목록 */
export async function checkHeaders(targets, serverUrl) {
  const bad = []
  for (const t of targets)
    bad.push(...(await checkApp(t.name, t.url, serverUrl)))
  return bad
}

/** 로컬 빌드 폴더(공개 데모 배포 꼴 — admin은 dist-demo) */
export const LOCAL_DIST = {
  web: join(ROOT, APPS.web.dir, "dist"),
  admin: join(ROOT, APPS.admin.dir, "dist-demo"),
  kiosk: join(ROOT, APPS.kiosk.dir, "dist"),
  hub: join(ROOT, HUB.dir, "dist"),
}

async function main() {
  const { values } = parseArgs({
    options: {
      public: { type: "boolean" },
      web: { type: "string" },
      admin: { type: "string" },
      kiosk: { type: "string" },
      hub: { type: "string" },
      server: { type: "string" },
    },
  })
  // --public: 주소를 scripts/deploy/targets.mjs에서(따로 준 주소가 앞섬)
  if (values.public) {
    for (const name of ["web", "admin", "kiosk", "hub"])
      values[name] ??= DEPLOY[name].url
    values.server ??= SERVER_URL
  }
  let bad
  const started = Date.now()
  if (
    values.web ||
    values.admin ||
    values.kiosk ||
    values.hub ||
    values.server
  ) {
    const missing = ["web", "admin", "kiosk", "hub", "server"].filter(
      (k) => !values[k]
    )
    if (missing.length > 0) {
      console.error(
        `주소가 빠졌습니다: ${missing.join(" · ")} — --web --admin --kiosk --hub --server를 모두 줍니다`
      )
      process.exit(2)
    }
    console.log(
      JSON.stringify({
        event: "public-headers-start",
        at: new Date().toISOString(),
      })
    )
    bad = await checkHeaders(
      ["web", "admin", "kiosk", "hub"].map((name) => ({
        name,
        url: values[name],
      })),
      values.server
    )
  } else {
    const servers = []
    try {
      for (const [name, dir] of Object.entries(LOCAL_DIST)) {
        if (!existsSync(join(dir, "index.html"))) {
          console.error(
            `${name}: 빌드가 없습니다(${dir}) — pnpm build 뒤에 돌립니다`
          )
          process.exit(2)
        }
        const config = JSON.parse(
          readFileSync(join(ROOT, DEPLOY[name].dir, "vercel.json"), "utf8")
        )
        servers.push({ name, ...(await startStatic(dir, config)) })
      }
      bad = await checkHeaders(servers, SERVER_URL)
    } finally {
      for (const s of servers) await s.stop()
    }
  }
  const ms = Date.now() - started
  if (bad.length > 0) {
    for (const b of bad) console.error(`✗ ${b}`)
    console.error(`check-headers: 실패 ${bad.length} · ${ms}ms`)
    process.exit(1)
  }
  console.log(
    `check-headers: 통과 — 앱 셋 · 허브 · 응답마다 CSP · 머리글 다섯 · Permissions-Policy · SPA 되돌림 · ${ms}ms`
  )
}

if (import.meta.main) await main()
