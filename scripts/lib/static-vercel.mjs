// 로컬 정적 서버 — 빌드 폴더를 앱의 vercel.json대로 낸다(판정 표 13 DR-9 · DR-10 · DR-25 로컬 확인)
// Vercel의 정적 배포 차례를 이 데모가 쓰는 만큼만 흉내 낸다(공식 문서 vercel.json rewrites — 「있는 파일이 먼저, 그다음 rewrites」):
//   1. 요청 경로에 파일이 있으면 그 파일(`/`는 index.html) 2. 없으면 rewrites의 destination 3. 모든 응답에 headers
// 이 데모의 vercel.json이 쓰는 꼴(`/(.*)`)만 받는다 — 다른 source가 오면 던진다(흉내가 실제와 갈라지지 않게 · 더 쓰게 되면 여기를 늘림)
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

/** vercel.json → 모든 응답에 붙일 머리글 · 되돌릴 곳(이 데모가 쓰는 꼴만) */
export function compile(config) {
  const headers = []
  for (const rule of config.headers ?? []) {
    if (rule.source !== ALL)
      throw new Error(
        `static-vercel: headers source ${rule.source}는 흉내 내지 않습니다`
      )
    for (const h of rule.headers) headers.push([h.key, h.value])
  }
  let fallback
  for (const r of config.rewrites ?? []) {
    if (r.source !== ALL)
      throw new Error(
        `static-vercel: rewrites source ${r.source}는 흉내 내지 않습니다`
      )
    fallback = r.destination
  }
  return { headers, fallback }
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
    const { headers, fallback } = compile(current())
    const path = decodeURIComponent(
      new URL(req.url ?? "/", "http://x").pathname
    )
    let file = await fileAt(root, path === "/" ? "/index.html" : path)
    if (file === undefined && fallback !== undefined)
      file = await fileAt(root, fallback)
    for (const [k, v] of headers) res.setHeader(k, v)
    if (file === undefined) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" })
      return void res.end("not found")
    }
    const body = await readFile(file)
    res.writeHead(200, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    })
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
