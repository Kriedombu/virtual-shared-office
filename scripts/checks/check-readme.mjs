// README 차례 검사(판정 표 13 DR-28 · DR-30 · DR-41 · 사람이 정할 것 9번 — D-029 권고대로 · gate:fast)
// 플랜 3장 13번(486 · 487행)의 차례를 지킨다:
//   1. 첫 화면 아홉 — README의 처음 아홉 개 `## ` 제목이 FIRST_SCREEN과 같은 글 · 같은 차례
//   2. 그 아래 — BELOW의 제목이 모두 있고 이 차례이며, 아홉보다 뒤에 있음(사이에 다른 절이 끼어도 됨)
//   3. 대표 화면 그림 · 레포 안 링크(`./…` · `docs/…` 꼴)가 가리키는 파일이 있음
//   4. 아직 채우지 못한 자리(배포 뒤 · 녹화 뒤)는 PENDING 표시 한 줄로만 — 어느 절에 몇 개인지 알림(실패 아님)
// 위반 주입: 첫 화면 두 제목의 차례를 바꾸거나 아래 제목 하나를 지우면 빨강(검증기록 13)
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

const ROOT = join(import.meta.dirname, "../..")

export const FIRST_SCREEN = [
  "한 줄 설명",
  "대표 화면",
  "공개 주소",
  "2-3분 시연 영상",
  "데모 계정과 실행 방법",
  "핵심 시나리오 3개",
  "맡은 범위와 스택",
  "구조와 주요 결정",
  "AI 결과물 검증 사례",
]

export const BELOW = [
  "지원 공고 항목 대조표",
  "구조와 의존 규칙",
  "결정 기록",
  "검증 기록",
  "요구사항-검증 추적표",
  "요구사항 변경 사례",
  "연결 모드 둘의 차이와 넘어가는 조건",
  "서버가 잠들거나 다시 뜰 때 처음으로 돌아가는 것",
  "무료 서버가 잠들면 예약 자동화가 돌지 않습니다",
  "함께 쓰는 공개 데모 — 누가 쓰고 어떻게 되돌리는가",
  "기기 보고 순번의 한계",
  "체험 단말 입구는 데모용입니다",
  "재현 환경",
]

/** 아직 채우지 못한 자리의 표시(한 줄) */
export const PENDING = "(채울 자리 — 첫 배포 · 녹화 뒤)"

/** `## ` 제목(코드 울타리 안은 뺌) */
export function headings(text) {
  const out = []
  let fence = false
  for (const line of text.split("\n")) {
    if (/^\s*```/.test(line)) fence = !fence
    else if (!fence && line.startsWith("## ")) out.push(line.slice(3).trim())
  }
  return out
}

/** 레포 안을 가리키는 링크 · 그림 주소 */
export function localLinks(text) {
  return [...text.matchAll(/!?\[[^\]]*\]\(([^)\s]+)\)/g)]
    .map((m) => m[1] ?? "")
    .filter((u) => !/^[a-z]+:/i.test(u) && !u.startsWith("#"))
    .map((u) => decodeURIComponent(u.split("#")[0] ?? "").replace(/^\.\//, ""))
}

/** 어긋난 것 목록 — exists(레포 기준 경로)로 파일을 봄 */
export function checkReadme(text, exists) {
  const bad = []
  const hs = headings(text)
  FIRST_SCREEN.forEach((want, i) => {
    if (hs[i] !== want)
      bad.push(
        `첫 화면 ${i + 1}번째 제목이 「${want}」가 아닙니다(받은 것: 「${hs[i] ?? "없음"}」)`
      )
  })
  let at = FIRST_SCREEN.length - 1
  for (const want of BELOW) {
    const i = hs.indexOf(want)
    if (i === -1) bad.push(`아래 제목 「${want}」가 없습니다`)
    else if (i <= at)
      bad.push(`아래 제목 「${want}」가 차례에서 벗어났습니다(${i + 1}번째)`)
    else at = i
  }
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
  console.log(
    `check-readme: 통과 — 첫 화면 ${FIRST_SCREEN.length} · 아래 ${BELOW.length} · 레포 안 링크 있음`
  )
}

if (import.meta.main) main()
