// README 차례 검사(판정 표 13 DR-28 · DR-30 · DR-41 · 사람이 정할 것 9번 — D-029 권고대로 · gate:fast)
// README 시안 A — README 한 장 + 주제별 파일 여섯(맨 위 링크 줄이 탭 노릇):
//   1. README 제목 — README의 `## ` 제목이 README_HEADINGS와 같은 글 · 같은 차례 · 더하지도 빼지도 않음(README를 짧게 지킴)
//   2. 주제 파일 — TOPICS의 파일마다 맡은 `## ` 제목이 모두 있고 이 차례(사이에 다른 절이 끼어도 됨)
//   3. 링크 줄 — README는 첫 `## ` 앞에 주제 파일 여섯을 모두 잇고, 주제 파일은 첫 `## ` 앞에 README와 주제 파일 여섯을 모두 잇음
//   4. 레포 안 링크 · 그림(`./…` · `docs/…` · `../…` · `<img src>`)이 가리키는 파일이 있고, `.md#앵커`면 그 파일에 그 제목이 있음(GitHub 앵커 꼴)
//   5. README의 EAS 빌드 산출물 주소(`https://expo.dev/artifacts/eas/…`)가 모두 docs/모바일.md에도 있음 — scripts/design-mobile.mjs가 그 파일에서 읽음
//   6. 아직 채우지 못한 자리(배포 뒤 · 녹화 뒤)는 PENDING 표시 한 줄로만 — 어느 파일 · 절에 몇 개인지 알림(실패 아님)
// 위반 주입: README 두 제목의 차례를 바꾸거나 주제 파일의 제목 하나를 지우면 빨강(검증기록 13)
import { existsSync, readFileSync } from "node:fs"
import { join, posix } from "node:path"

const ROOT = join(import.meta.dirname, "../..")

export const README = "README.md"

export const README_HEADINGS = [
  "무엇을 만들었나",
  "보는 곳 — 웹 · 앱",
  "3분 보는 길",
  "핵심 시나리오 3개",
  "대표 화면",
  "맡은 범위와 스택",
  "더 보기",
]

/** 주제 파일(레포 기준 경로) → 그 파일이 맡은 `## ` 제목(이 차례) */
export const TOPICS = {
  "docs/설계.md": [
    "구조와 주요 결정",
    "구조와 의존 규칙",
    "연결 모드 둘의 차이와 넘어가는 조건",
    "기기 보고 순번의 한계",
    "결정 기록",
  ],
  "docs/검증.md": [
    "AI 결과물 검증 사례",
    "검증 기록",
    "요구사항-검증 추적표",
    "요구사항 변경 사례",
    "성능 기록(기기 1,000대)",
    "게이트",
  ],
  "docs/운영.md": [
    "공개 서버가 잠들고 깨어나는 것",
    "서버가 잠들거나 다시 뜰 때 처음으로 돌아가는 것",
    "무료 서버가 잠들면 예약 자동화가 돌지 않습니다",
    "함께 쓰는 공개 데모 — 누가 쓰고 어떻게 되돌리는가",
    "체험 단말 입구는 데모용입니다",
    "재현 환경",
    "관제 대시보드의 기준 값",
    "공개 레포 가드 — 언제 무엇을 보는가",
    "하지 않는 것",
  ],
  "docs/모바일.md": [
    "모바일 보는 길 넷",
    "모바일 앱(apps/mobile)",
    "모바일 판 기록 — 문서의 판과 실제로 깔린 판",
  ],
  "docs/데스크톱.md": [
    "여는 법",
    "지원 운영체제 — macOS · Windows · Linux",
    "Electron 판과 그 대가",
    "운영체제 수준에서 보장하지 못하는 것",
    "설치 — 서명 · 공증 없음",
    "메인 프로세스 다시 띄우기",
  ],
  "docs/공고-대조.md": [
    "① 공고 업무 · 자격요건 · 우대에 직접 대응",
    "② 회사 제품을 이해하려고 더한 확장(회사 공개 기사 근거)",
    "③ 스스로 더한 실험",
  ],
}

/** EAS 빌드 산출물 주소를 읽는 파일(scripts/design-mobile.mjs) */
export const BUILD_LINKS_FILE = "docs/모바일.md"

/** 아직 채우지 못한 자리의 표시(한 줄) */
export const PENDING = "(채울 자리 — 첫 배포 · 녹화 뒤)"

/** 코드 울타리 밖의 줄 */
function prose(text) {
  const out = []
  let fence = false
  for (const line of text.split("\n")) {
    if (/^\s*```/.test(line)) fence = !fence
    else if (!fence) out.push(line)
  }
  return out
}

/** `## ` 제목(코드 울타리 안은 뺌) */
export function headings(text) {
  return prose(text)
    .filter((l) => l.startsWith("## "))
    .map((l) => l.slice(3).trim())
}

/** GitHub 제목 앵커 꼴(github-slugger와 같은 규칙 — 소문자 · 글자 · 숫자 · 공백 · `-` · `_`만 남기고 공백은 `-`) */
export function slug(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .replace(/ /g, "-")
}

/** 쪽 안 모든 제목(`#`-`######`)의 앵커 — 같은 앵커가 또 나오면 `-1` · `-2`를 붙임(GitHub와 같음) */
export function anchors(text) {
  const seen = new Map()
  const out = new Set()
  for (const line of prose(text)) {
    const m = /^#{1,6} (.+)$/.exec(line)
    if (!m) continue
    const base = slug(m[1] ?? "")
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    out.add(n === 0 ? base : `${base}-${n}`)
  }
  return out
}

/** 레포 안을 가리키는 링크 · 그림 주소(앵커 붙은 채) — 바깥 주소는 뺌 */
export function localLinks(text) {
  const md = [...text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1])
  const img = [...text.matchAll(/<img\s[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1])
  return [...md, ...img]
    .map((u) => u ?? "")
    .filter((u) => u !== "" && !/^[a-z]+:/i.test(u))
}

/** `from` 파일 안의 링크 → [레포 기준 경로, 앵커] */
export function resolve(from, link) {
  const [raw = "", hash] = link.split("#")
  const anchor = hash === undefined ? "" : decodeURIComponent(hash)
  if (raw === "") return [from, anchor]
  const path = posix.normalize(
    posix.join(posix.dirname(from), decodeURIComponent(raw))
  )
  return [path, anchor]
}

/** 첫 `## ` 앞의 링크 줄이 잇는 파일들(레포 기준 경로) */
function navTargets(from, text) {
  const head = text.split(/^## /m)[0] ?? ""
  return new Set(localLinks(head).map((l) => resolve(from, l)[0]))
}

/** 차례 어긋남 — 있어야 할 제목이 없거나 차례에서 벗어남 */
function inOrder(file, hs, wants) {
  const bad = []
  let at = -1
  for (const want of wants) {
    const i = hs.indexOf(want)
    if (i === -1) bad.push(`${file}: 제목 「${want}」가 없습니다`)
    else if (i <= at)
      bad.push(
        `${file}: 제목 「${want}」가 차례에서 벗어났습니다(${i + 1}번째)`
      )
    else at = i
  }
  return bad
}

/**
 * 어긋난 것 목록
 * read(레포 기준 경로) → 글 또는 undefined · exists(레포 기준 경로) → 파일이 있는가
 */
export function checkReadme(read, exists) {
  const bad = []
  const topicFiles = Object.keys(TOPICS)
  const readme = read(README) ?? ""

  const hs = headings(readme)
  README_HEADINGS.forEach((want, i) => {
    if (hs[i] !== want)
      bad.push(
        `README ${i + 1}번째 제목이 「${want}」가 아닙니다(받은 것: 「${hs[i] ?? "없음"}」)`
      )
  })
  for (const extra of hs.slice(README_HEADINGS.length))
    bad.push(
      `README에 정하지 않은 제목이 있습니다: 「${extra}」(주제 파일로 옮김)`
    )

  const readmeNav = navTargets(README, readme)
  for (const t of topicFiles)
    if (!readmeNav.has(t)) bad.push(`README 맨 위 링크 줄에 ${t}가 없습니다`)

  for (const file of topicFiles) {
    const text = read(file)
    if (text === undefined) {
      bad.push(`주제 파일이 없습니다: ${file}`)
      continue
    }
    bad.push(...inOrder(file, headings(text), TOPICS[file]))
    const nav = navTargets(file, text)
    for (const t of [README, ...topicFiles])
      if (!nav.has(t)) bad.push(`${file}: 맨 위 링크 줄에 ${t}가 없습니다`)
  }

  for (const file of [README, ...topicFiles]) {
    const text = read(file)
    if (text === undefined) continue
    for (const link of new Set(localLinks(text))) {
      const [path, anchor] = resolve(file, link)
      if (!exists(path)) {
        bad.push(`${file}: 링크한 파일이 없습니다: ${path}`)
        continue
      }
      if (anchor === "" || !path.endsWith(".md")) continue
      const target = read(path)
      if (target !== undefined && !anchors(target).has(anchor))
        bad.push(`${file}: ${path}에 앵커 #${anchor} 제목이 없습니다`)
    }
  }

  const builds = read(BUILD_LINKS_FILE) ?? ""
  for (const url of readme.match(
    /https:\/\/expo\.dev\/artifacts\/eas\/[\w-]+\.[\w.]+/g
  ) ?? [])
    if (!builds.includes(url))
      bad.push(`README의 빌드 주소가 ${BUILD_LINKS_FILE}에 없습니다: ${url}`)

  return bad
}

/** 표시가 남은 절 — [제목, 개수] */
export function pendingSections(text) {
  const counts = new Map()
  let current = ""
  for (const line of text.split("\n")) {
    if (line.startsWith("## ")) current = line.slice(3).trim()
    if (line.includes(PENDING))
      counts.set(current, (counts.get(current) ?? 0) + 1)
  }
  return [...counts]
}

function main() {
  const read = (p) => {
    const at = join(ROOT, p)
    return existsSync(at) ? readFileSync(at, "utf8") : undefined
  }
  const bad = checkReadme(read, (p) => existsSync(join(ROOT, p)))
  if (bad.length > 0) {
    for (const b of bad) console.error(`✗ ${b}`)
    console.error(`check-readme: 실패 ${bad.length}`)
    process.exit(1)
  }
  for (const file of [README, ...Object.keys(TOPICS)])
    for (const [h, n] of pendingSections(read(file) ?? ""))
      console.log(`채울 자리 — ${file} 「${h}」 ${n}곳 ${PENDING}`)
  console.log(
    `check-readme: 통과 — README 제목 ${README_HEADINGS.length} · 주제 파일 ${Object.keys(TOPICS).length} · 링크 줄 · 레포 안 링크와 앵커 있음`
  )
}

if (import.meta.main) main()
