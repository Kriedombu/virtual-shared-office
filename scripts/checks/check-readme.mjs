// README 차례 검사(판정 표 13 DR-28 · DR-30 · DR-41 · 사람이 정할 것 9번 — D-029 권고대로 · gate:fast)
// 시안 C 꼴 — README 한 파일 · 대주제 펼침 + 소주제 접기(`<details>`):
//   1. 대주제 — README의 `## ` 제목이 SECTIONS와 같은 글 · 같은 차례 · 같은 개수
//   2. 첫 화면 — 앞 OPEN개 대주제는 펼쳐 둔 것(그 안에 접은 것이 있어도 되지만 그 대주제의 몸글이 있어야 함)이고,
//      「보는 곳 — 웹 · 앱」에는 웹 주소와 같은 표에 모바일(휴대폰 브라우저 · Expo Go QR · Android 설치 파일) · 데스크톱 앱이 있음(VIEW_MUST)
//   3. 소주제 — SUBTOPICS의 대주제마다 `<summary>` 이름이 모두 그 대주제 안에 이 차례로 있음(사이에 다른 소주제가 끼어도 됨)
//   4. 접기 꼴 — `<details>` · `</details>` 수가 같고, `<summary>…</summary>` 줄 뒤는 빈 줄(GitHub가 안의 표 · 목록을 그리게)
//   5. 대표 화면 그림 · 레포 안 링크(`./…` · `docs/…` · `<img src>` 꼴)가 가리키는 파일이 있음
//   6. 아직 채우지 못한 자리(배포 뒤 · 녹화 뒤)는 PENDING 표시 한 줄로만 — 어느 절에 몇 개인지 알림(실패 아님)
// 위반 주입: 대주제 두 제목의 차례를 바꾸거나 소주제 하나를 지우면 빨강(검증기록 13)
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

const ROOT = join(import.meta.dirname, "../..")

export const SECTIONS = [
  "무엇을 만들었나",
  "보는 곳 — 웹 · 앱",
  "3분 보는 길",
  "핵심 시나리오 3개",
  "설계",
  "검증",
  "운영과 한계",
  "모바일 · 데스크톱 자세히",
  "공고 대조",
]

/** 펼쳐 둔 첫 화면 대주제 수(SECTIONS 앞에서부터) */
export const OPEN = 4

/** 「보는 곳 — 웹 · 앱」 한 표에 있어야 하는 것 — 웹 · 모바일 · 데스크톱이 같은 높이에 */
export const VIEW_MUST = [
  "https://virtual-shared-office-web.vercel.app",
  "https://virtual-shared-office-mobile.vercel.app",
  "docs/screenshots/mobile-expo-go-qr.png",
  ".apk",
  "pnpm desktop:kiosk",
]

/** 대주제마다 접은 소주제(`<summary>` 이름) — 제목 글은 플랜 487행 글 그대로인 것을 포함(D-055) */
export const SUBTOPICS = {
  "무엇을 만들었나": ["대표 화면 넷"],
  "보는 곳 — 웹 · 앱": ["로컬에서 띄우기"],
  "3분 보는 길": ["2-3분 시연 영상"],
  설계: [
    "맡은 범위와 스택",
    "구조와 주요 결정",
    "연결 모드 둘의 차이와 넘어가는 조건",
    "관제 대시보드의 기준 값",
  ],
  검증: [
    "AI 결과물 검증 사례",
    "검증 기록 · 요구사항-검증 추적표 · 요구사항 변경 사례",
    "성능 기록(기기 1,000대)",
    "공개 레포 가드 — 언제 무엇을 보는가",
    "게이트",
    "재현 환경",
  ],
  "운영과 한계": [
    "서버가 잠들거나 다시 뜰 때 처음으로 돌아가는 것",
    "공개 서버가 잠들고 깨어나는 것",
    "무료 서버가 잠들면 예약 자동화가 돌지 않습니다",
    "함께 쓰는 공개 데모 — 누가 쓰고 어떻게 되돌리는가",
    "기기 보고 순번의 한계",
    "체험 단말 입구는 데모용입니다",
    "하지 않는 것",
  ],
  "모바일 · 데스크톱 자세히": [
    "모바일 보는 길 넷 — 확인한 기기 · 결과",
    "길 1 — 브라우저로 열기",
    "길 2 — Expo Go로 열기",
    "길 3 — Android 설치 파일",
    "길 4 — iOS 시뮬레이터 빌드",
    "모바일 앱(apps/mobile) — 화면 · 연결 · 판 기록",
    "이상 알림 — 일으켜 보는 법 · 앱이 내는 로컬 알림",
    "데스크톱 키오스크 앱(apps/desktop) — 지원 운영체제 · Electron 판과 그 대가",
    "데스크톱 — 운영체제가 지켜 주지 못하는 것 · 설치 · 메인 프로세스 다시 띄우기",
  ],
  "공고 대조": [
    "① 공고 업무 · 자격요건 · 우대에 직접 대응",
    "② 회사 제품을 이해하려고 더한 확장(회사 공개 기사 근거)",
    "③ 스스로 더한 실험",
  ],
}

/** 아직 채우지 못한 자리의 표시(한 줄) */
export const PENDING = "(채울 자리 — 첫 배포 · 녹화 뒤)"

const SUMMARY = /^<summary>(.*)<\/summary>\s*$/

/** 코드 울타리 밖 줄 — [줄 번호, 줄] */
function outsideFences(text) {
  const out = []
  let fence = false
  text.split("\n").forEach((line, i) => {
    if (/^\s*```/.test(line)) fence = !fence
    else if (!fence) out.push([i, line])
  })
  return out
}

/** `## ` 제목(코드 울타리 안은 뺌) */
export function headings(text) {
  return outsideFences(text)
    .filter(([, l]) => l.startsWith("## "))
    .map(([, l]) => l.slice(3).trim())
}

/** 대주제마다의 줄 묶음 — 제목 → 그 아래 다음 `## ` 앞까지의 줄 */
export function sections(text) {
  const map = new Map()
  let current = null
  let fence = false
  for (const line of text.split("\n")) {
    if (/^\s*```/.test(line)) fence = !fence
    if (!fence && line.startsWith("## ")) {
      current = line.slice(3).trim()
      map.set(current, [])
    } else if (current !== null) map.get(current).push(line)
  }
  return map
}

/** 레포 안을 가리키는 링크 · 그림 주소(마크다운 꼴 · `<img src>`) */
export function localLinks(text) {
  const md = [...text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1])
  const img = [...text.matchAll(/<img\s[^>]*src="([^"]+)"/g)].map((m) => m[1])
  return [...md, ...img]
    .map((u) => u ?? "")
    .filter((u) => !/^[a-z]+:/i.test(u) && !u.startsWith("#"))
    .map((u) => decodeURIComponent(u.split("#")[0] ?? "").replace(/^\.\//, ""))
}

/** 접어 두지 않은 줄 — `<details>` 안의 몸글을 빼고 `<summary>` 줄은 한 줄로 셈(처음 펼쳐 보이는 길이) */
export function visibleLines(text) {
  const out = []
  let depth = 0
  for (const line of text.split("\n")) {
    const t = line.trim()
    if (t === "<details>") depth++
    else if (t === "</details>") depth = Math.max(0, depth - 1)
    else if (depth === 0) out.push(line)
    else if (depth === 1 && SUMMARY.test(t)) out.push(line)
  }
  return out
}

/** 어긋난 것 목록 — exists(레포 기준 경로)로 파일을 봄 */
export function checkReadme(text, exists) {
  const bad = []
  const hs = headings(text)
  SECTIONS.forEach((want, i) => {
    if (hs[i] !== want)
      bad.push(
        `${i + 1}번째 대주제가 「${want}」가 아닙니다(받은 것: 「${hs[i] ?? "없음"}」)`
      )
  })
  if (hs.length > SECTIONS.length)
    bad.push(
      `대주제가 ${SECTIONS.length}개보다 많습니다: ${hs
        .slice(SECTIONS.length)
        .map((h) => `「${h}」`)
        .join(" · ")}`
    )

  const secs = sections(text)
  for (const name of SECTIONS.slice(0, OPEN)) {
    const lines = secs.get(name) ?? []
    const open = visibleLines(lines.join("\n")).filter(
      (l) => l.trim() !== "" && !SUMMARY.test(l.trim())
    )
    if (secs.has(name) && open.length === 0)
      bad.push(`첫 화면 대주제 「${name}」에 펼쳐 둔 몸글이 없습니다`)
  }
  const view = visibleLines((secs.get(SECTIONS[1]) ?? []).join("\n")).join("\n")
  for (const must of VIEW_MUST)
    if (secs.has(SECTIONS[1]) && !view.includes(must))
      bad.push(`「${SECTIONS[1]}」 펼친 부분에 「${must}」가 없습니다`)

  for (const [name, wants] of Object.entries(SUBTOPICS)) {
    const got = (secs.get(name) ?? [])
      .map((l) => l.trim().match(SUMMARY)?.[1]?.trim())
      .filter(Boolean)
    let at = -1
    for (const want of wants) {
      const i = got.indexOf(want)
      if (i === -1) bad.push(`「${name}」에 소주제 「${want}」가 없습니다`)
      else if (i <= at)
        bad.push(`「${name}」의 소주제 「${want}」가 차례에서 벗어났습니다`)
      else at = i
    }
  }

  const lines = outsideFences(text)
  const opens = lines.filter(([, l]) => l.trim() === "<details>").length
  const closes = lines.filter(([, l]) => l.trim() === "</details>").length
  if (opens !== closes)
    bad.push(`<details> ${opens}개와 </details> ${closes}개가 맞지 않습니다`)
  const all = text.split("\n")
  for (const [i, l] of lines)
    if (SUMMARY.test(l.trim()) && (all[i + 1] ?? "").trim() !== "")
      bad.push(
        `${i + 1}행 <summary> 뒤가 빈 줄이 아닙니다(접은 안의 표 · 목록이 그려지지 않음)`
      )

  for (const path of new Set(localLinks(text)))
    if (!exists(path)) bad.push(`링크한 파일이 없습니다: ${path}`)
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
  const text = readFileSync(join(ROOT, "README.md"), "utf8")
  const bad = checkReadme(text, (p) => existsSync(join(ROOT, p)))
  if (bad.length > 0) {
    for (const b of bad) console.error(`✗ ${b}`)
    console.error(`check-readme: 실패 ${bad.length}`)
    process.exit(1)
  }
  const pending = pendingSections(text)
  for (const [h, n] of pending)
    console.log(`채울 자리 — 「${h}」 ${n}곳 ${PENDING}`)
  const subs = Object.values(SUBTOPICS).flat().length
  const seen = visibleLines(text)
  const filled = seen.filter((l) => l.trim() !== "").length
  console.log(
    `check-readme: 통과 — 대주제 ${SECTIONS.length}(펼침 ${OPEN}) · 소주제 ${subs} · 펼쳐 보이는 줄 ${seen.length}(빈 줄 뺌 ${filled})/${text.split("\n").length} · 레포 안 링크 있음`
  )
}

if (import.meta.main) main()
