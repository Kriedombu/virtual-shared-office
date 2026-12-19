// 판정 표 11 KI-22 — 공개 웹 번들(apps/kiosk/dist · 소스 맵 포함)에 오래 쓰는 단말 비밀 값의 꼴이 없는지(사람이 정할 것 10번 권고 · D-029)
// 꼴은 simulator `src/tokens.ts`가 만드는 그대로다:
//   갱신 자격  randomBytes(32).toString("base64url") → 따옴표 안 base64url 43자(대문자 · 소문자 · 숫자가 함께)
//   등록 코드  헷갈리는 글자(0 · O · 1 · I)를 뺀 대문자 · 숫자 8자 → 따옴표 안 8자(글자 · 숫자가 함께 — 낱말 상수와 가름)
//   단말 토큰  base64url JSON 몸 + "." + 서명 43자(`eyJ`로 시작)
//   서명 열쇠 · 해시  16진 64자(sha256 · 32바이트 열쇠를 hex로 옮긴 꼴)
// 돌 때마다 먼저 실행 때 이어 붙여 만든 합성 값(레포에 적지 않음 — 레포 CLAUDE.md 공개 레포 가드)으로 꼴마다 찾는지 스스로 본다 — 꼴이 낡으면 빨강.
// 사용: node scripts/checks/check-kiosk-secrets.mjs [번들 폴더...] (없으면 apps/kiosk/dist) · 0 = 없음 · 1 = 찾음 · 빌드 없음 · 스스로 보기 실패
import { randomBytes } from "node:crypto"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { extname, join } from "node:path"

const TEXT = new Set([".js", ".mjs", ".css", ".html", ".json", ".map", ".txt"])
const Q = "[\"'`]"
// 닫는 따옴표 앞 역빗금 — 소스 맵 sourcesContent(JSON 글)에서는 따옴표가 \" 로 적힌다
const E = "\\\\?[\"'`]"
const mixed = (s, ...classes) => classes.every((c) => c.test(s))

export const PATTERNS = [
  {
    name: "갱신 자격(base64url 43자)",
    re: new RegExp(`${Q}([A-Za-z0-9_-]{43})${E}`, "g"),
    keep: (s) => mixed(s, /[A-Z]/, /[a-z]/, /[0-9]/),
  },
  {
    name: "등록 코드(대문자 · 숫자 8자)",
    re: new RegExp(`${Q}([A-HJ-NP-Z2-9]{8})${E}`, "g"),
    keep: (s) => mixed(s, /[A-Z]/, /[0-9]/),
  },
  {
    name: "단말 토큰(서명 붙은 base64url JSON)",
    re: /(eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/g,
    keep: () => true,
  },
  {
    name: "서명 열쇠 · 해시(16진 64자)",
    re: new RegExp(`${Q}([0-9a-f]{64})${E}`, "g"),
    keep: () => true,
  },
]

/** 글 하나에서 꼴마다 찾은 것(값은 앞 4자만 — 로그에 원문을 남기지 않음) */
export function findSecrets(text) {
  const hits = []
  for (const p of PATTERNS) {
    for (const m of text.matchAll(p.re)) {
      if (p.keep(m[1])) hits.push({ pattern: p.name, head: m[1].slice(0, 4) })
    }
  }
  return hits
}

/** 합성 값 — 실행 때마다 무작위로 이어 붙여 만든다 */
function synthetic() {
  // 글자 · 숫자가 함께 들게 첫 자리는 글자 · 둘째 자리는 숫자 · 나머지 여섯은 simulator 알파벳에서
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ"
  const digits = "23456789"
  const all = letters + digits
  const r = randomBytes(8)
  const code =
    letters[r[0] % letters.length] +
    digits[r[1] % digits.length] +
    [...r.subarray(2)].map((b) => all[b % all.length]).join("")
  let refresh
  do refresh = randomBytes(32).toString("base64url")
  while (!mixed(refresh, /[A-Z]/, /[a-z]/, /[0-9]/) || refresh.length !== 43)
  const body = Buffer.from(
    JSON.stringify({ typ: "terminal", sub: "t", exp: 1 })
  ).toString("base64url")
  const token = `${body}.${randomBytes(32).toString("base64url")}`
  const key = randomBytes(32).toString("hex")
  return [
    ["갱신 자격(base64url 43자)", `const r = "${refresh}"`],
    // 소스 맵 꼴(JSON 안 \")
    [
      "갱신 자격(base64url 43자)",
      JSON.stringify({ sourcesContent: [`const r = "${refresh}"`] }),
    ],
    ["등록 코드(대문자 · 숫자 8자)", `fill('${code}')`],
    [
      "등록 코드(대문자 · 숫자 8자)",
      JSON.stringify({ sourcesContent: [`fill("${code}")`] }),
    ],
    ["단말 토큰(서명 붙은 base64url JSON)", `{"t":"Bearer ${token}"}`],
    ["서명 열쇠 · 해시(16진 64자)", `k=\`${key}\``],
  ]
}

function selfCheck() {
  const missed = synthetic().filter(
    ([name, line]) => !findSecrets(line).some((h) => h.pattern === name)
  )
  for (const [name] of missed)
    console.log(`스스로 보기 실패 — ${name} 꼴을 찾지 못함`)
  return missed.length === 0
}

function files(dir) {
  const out = []
  ;(function walk(d) {
    for (const f of readdirSync(d)) {
      const p = join(d, f)
      if (statSync(p).isDirectory()) walk(p)
      else if (TEXT.has(extname(p))) out.push(p)
    }
  })(dir)
  return out
}

function main() {
  const dirs = process.argv.slice(2).length
    ? process.argv.slice(2)
    : ["apps/kiosk/dist"]
  let bad = selfCheck() ? 0 : 1
  for (const dir of dirs) {
    if (!existsSync(join(dir, "index.html"))) {
      console.log(
        `${dir}: 빌드 결과 없음 — pnpm --filter @vso/kiosk build 뒤에 돕니다`
      )
      bad = 1
      continue
    }
    const list = files(dir)
    let found = 0
    for (const f of list) {
      for (const h of findSecrets(readFileSync(f, "utf8"))) {
        found++
        console.log(`${f}: ${h.pattern} 꼴 — ${h.head}…`)
      }
    }
    if (found) bad = 1
    console.log(
      `${dir}: 파일 ${list.length}개 · 단말 비밀 꼴 ${found}개${found ? "" : " — 없음"}`
    )
  }
  process.exit(bad)
}

main()
