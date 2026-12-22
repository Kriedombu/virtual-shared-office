// 로컬 정적 서버 — 빌드 폴더를 앱의 vercel.json대로 낸다(판정 표 13 DR-9 · DR-10 · DR-25 로컬 확인)
// Vercel의 정적 배포 차례를 이 데모가 쓰는 만큼만 흉내 낸다(공식 문서 vercel.json rewrites — 「있는 파일이 먼저, 그다음 rewrites」):
//   1. 요청 경로에 파일이 있으면 그 파일(`/`는 index.html) 2. 없으면 rewrites의 destination 3. 모든 응답에 headers
// 이 데모의 vercel.json이 쓰는 꼴만 받는다 — `/(.*)` 또는 정확한 경로 + 요청 머리글 조건(`has` type header — 모바일 `/go` · D-074).
// 다른 꼴이 오면 던진다(흉내가 실제와 갈라지지 않게 · 더 쓰게 되면 여기를 늘림)
// 백그라운드 실행 없음 — 부른 스크립트가 끝에서 stop()으로 닫는다
import { readFile, stat } from "node:fs/promises"
import { createServer } from "node:http"
import { extname, normalize, resolve, sep } from "node:path"

const ALL = "/(.*)"
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".map": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".txt": "text/plain; charset=utf-8",
}

/** source 하나 → 경로 견주기(`/(.*)` 모두 · 그 밖은 정확한 경로 — 패턴 글자가 있으면 던짐) */
function pathMatcher(source, kind) {
  if (source === ALL) return () => true
  if (!/^\/[\w./-]*$/.test(source))
    throw new Error(
      `static-vercel: ${kind} source ${source}는 흉내 내지 않습니다`
    )
  return (path) => path === source
}

/** has → 요청 머리글 견주기(type header만 · value가 있으면 같아야 함) */
function hasMatcher(has, kind) {
  for (const h of has ?? [])
    if (h.type !== "header")
      throw new Error(
        `static-vercel: ${kind} has type ${h.type}는 흉내 내지 않습니다`
      )
  return (reqHeaders) =>
    (has ?? []).every((h) => {
      const v = reqHeaders[h.key.toLowerCase()]
      return h.value === undefined ? v !== undefined : v === h.value
    })
}

/** vercel.json → 요청마다 붙일 머리글 · 되돌릴 곳(이 데모가 쓰는 꼴만 — 먼저 맞는 rewrite가 이김) */
export function compile(config) {
  const headerRules = (config.headers ?? []).map((rule) => ({
    path: pathMatcher(rule.source, "headers"),
    has: hasMatcher(rule.has, "headers"),
    headers: rule.headers.map((h) => [h.key, h.value]),
  }))
  const rewriteRules = (config.rewrites ?? []).map((r) => ({
    path: pathMatcher(r.source, "rewrites"),
    has: hasMatcher(r.has, "rewrites"),
    destination: r.destination,
  }))
  return {
    headersFor: (path, reqHeaders = {}) =>
      headerRules
        .filter((r) => r.path(path) && r.has(reqHeaders))
        .flatMap((r) => r.headers),
    rewriteFor: (path, reqHeaders = {}) =>
      rewriteRules.find((r) => r.path(path) && r.has(reqHeaders))?.destination,
  }
}

async function fileAt(root, path) {
  const p = resolve(root, "." + normalize(path))
  if (p !== root && !p.startsWith(root + sep)) return undefined
  try {
    return (await stat(p)).isFile() ? p : undefined
  } catch {
    return undefined
  }
}

/**
 * dir(빌드 폴더 — 뜬 뒤에 채워져도 됨)를 config대로 낸다 · port 0이면 빈 포트.
 * config는 값 또는 값을 돌려주는 함수(주소를 먼저 받아 서버 허용 출처에 넣고 CSP는 뒤에 정할 때 — scripts/smoke.mjs 로컬)
 */
export async function startStatic(dir, config, { port = 0 } = {}) {
  const root = resolve(dir)
  const current = typeof config === "function" ? config : () => config
  if (typeof config !== "function") compile(config)
  const server = createServer(async (req, res) => {
    const { headersFor, rewriteFor } = compile(current())
    const path = decodeURIComponent(
      new URL(req.url ?? "/", "http://x").pathname
    )
    let file = await fileAt(root, path === "/" ? "/index.html" : path)
    const destination =
      file === undefined ? rewriteFor(path, req.headers) : undefined
    if (destination !== undefined) file = await fileAt(root, destination)
    const extra = headersFor(path, req.headers)
    for (const [k, v] of extra) res.setHeader(k, v)
    if (file === undefined) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" })
      return void res.end("not found")
    }
    const body = await readFile(file)
    // vercel.json headers의 Content-Type이 있으면 그 값(Vercel과 같음 — 사용자 머리글이 앞섬)
    if (!extra.some(([k]) => k.toLowerCase() === "content-type"))
      res.setHeader(
        "content-type",
        TYPES[extname(file)] ?? "application/octet-stream"
      )
    res.writeHead(200)
    res.end(req.method === "HEAD" ? undefined : body)
  })
  await new Promise((done) => server.listen(port, "127.0.0.1", done))
  const address = server.address()
  return {
    url: `http://127.0.0.1:${address.port}`,
    stop: () =>
      new Promise((done) => {
        server.closeAllConnections()
        server.close(() => done())
      }),
  }
}
