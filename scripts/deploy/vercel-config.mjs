// 앱마다 `vercel.json`(레포에 둠 — 사람이 정할 것 2번)이 있어야 할 꼴 한 곳(판정 표 13 DR-4 · DR-9 · DR-10)
// - 정적 결과물만(framework null · 설치 건너뜀 · 함수 · 크론 · 지역 같은 Pro · 서버 기능 없음)
// - 어느 주소로 들어와도 앱이 뜸: rewrites `/(.*)` → `/index.html`(Vercel은 있는 파일을 먼저 내고 그다음 rewrites — 공식 문서 vercel.json rewrites)
// - 모든 응답에 보안 머리글: CSP(앱의 `src/csp.ts` contentSecurityPolicy — 서버 출처 = targets SERVER_URL) · B2B check-headers 다섯
//   (X-Frame-Options · X-Content-Type-Options · Referrer-Policy · Strict-Transport-Security · X-Robots-Tag noindex) · Permissions-Policy
// 쓰는 곳: vercel-config.test.mjs(레포의 vercel.json = 이 꼴) · deploy/vercel.mjs(올리기 전 다시 견줌) · lib/static-vercel.mjs(로컬에서 같은 머리글)
import { readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

import { expoGoRules } from "./expo-go.mjs"
import { DEPLOY, SERVER_URL } from "./targets.mjs"

export const ROOT = resolve(import.meta.dirname, "../..")

/** 보안 머리글(CSP 뺌) — 이름은 Vercel 설정의 대소문자 그대로 */
export const SECURITY_HEADERS = [
  ["X-Frame-Options", "DENY"],
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["Strict-Transport-Security", "max-age=31536000"],
  ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"],
  ["X-Robots-Tag", "noindex"],
]

/** 앱의 CSP 함수(`apps/<앱>/src/csp.ts` — Node 타입 지우기로 바로 불러옴) */
export async function cspOf(app) {
  const file = join(ROOT, DEPLOY[app].dir, DEPLOY[app].csp ?? "src/csp.ts")
  return (await import(pathToFileURL(file).href)).contentSecurityPolicy
}

/** 있어야 할 vercel.json — serverUrl은 CSP connect-src에 넣을 서버(기본 공개 서버) */
export async function expectedConfig(app, serverUrl = SERVER_URL) {
  const csp = await cspOf(app)
  // 모바일: 길 2 — Expo Go가 부르는 `/go`(expo-platform 머리글)를 매니페스트로 돌리고 프로토콜 머리글을 붙임(expo-go.mjs · D-074)
  const go = app === "mobile" ? expoGoRules() : { rewrites: [], headers: [] }
  return {
    $schema: "https://openapi.vercel.sh/vercel.json",
    framework: null,
    installCommand: "",
    rewrites: [...go.rewrites, { source: "/(.*)", destination: "/index.html" }],
    headers: [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp({ serverUrl }) },
          ...SECURITY_HEADERS.map(([key, value]) => ({ key, value })),
        ],
      },
      ...go.headers,
    ],
  }
}

/** 레포의 vercel.json */
export function readConfig(app) {
  return JSON.parse(
    readFileSync(join(ROOT, DEPLOY[app].dir, "vercel.json"), "utf8")
  )
}

/** 서버 출처만 바꾼 설정(로컬 확인용 — CSP connect-src만 다르고 나머지 머리글 · 되돌림은 레포의 vercel.json 그대로) */
export async function withServer(app, config, serverUrl) {
  const csp = await cspOf(app)
  return {
    ...config,
    headers: config.headers.map((h) => ({
      ...h,
      headers: h.headers.map((x) =>
        x.key === "Content-Security-Policy"
          ? { key: x.key, value: csp({ serverUrl }) }
          : x
      ),
    })),
  }
}
