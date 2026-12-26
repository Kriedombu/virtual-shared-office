// 데모 안내 둘러보기(스포트라이트 투어 — 사용자 2026-12-23 「데모 안내 누르면 오버레이가 뜨고 봐야하는 곳은 오버레이가 비어있고 옆에 설명이 뜨면」 · D-077)
// 레퍼런스: Atlassian Spotlight(어둡게 덮고 볼 곳만 밝힘 · 건너뛰기 · 닫기) · Adobe Spectrum Coach mark(단계 수 · 이전 · 다음 이름) ·
//   eBay Tourtip(닫기 단추 · 사람이 닫을 때까지 남음) · 접근성: 단계가 바뀌면 설명 카드 제목으로 초점 · 비모달 대화상자 · Esc로 닫음
// - 화면 사이를 오가므로 셸(Shell)에 하나 — 페이지가 바뀌어도 이어진다. 시작은 페이지 머리 「데모 안내」 단추
// - 들어올 때마다(탭 하나에 한 번) 첫 안내가 저절로 뜬다 · 「오늘 하루 보지 않기」면 그날(한국 날짜)은 뜨지 않음 · 처음 닫을 때 한 번만 「데모 안내」 단추 자리를 짚는다
//   (사용자 2026-12-25 「처음 페이지를 방문하면 데모 안내 팝업이 뜨면 좋을거같아. 오늘 하루 보지 않기 버튼을 추가하고, 닫을때는 데모 안내 버튼의 위치를 안내」 · D-092 ·
//   「데모 안내 버튼 하이라이트하는건 한번이면 될거같아. 팝업 끌때마다 나오네」 · D-094)
// - 첫 안내의 시나리오 줄을 누르면 그 시나리오 첫 단계로 · 본 시나리오는 체크 · 안 본 시나리오는 점(사용자 「번호 클릭으로 원하는 단계로」 · D-094) · 단계 카드의 「단계 목록」은 첫 안내로
// - 준비가 있는 단계는 카드에 「이 단계 준비」(prep.ts — 그 단계 글이 기대하는 앞 상태를 시연용 조명에 만듦 · D-094)
// - 단계는 역할마다(관리자 · 운영자 · 일반 사용자 — guide.ts scenariosFor · D-092)
// - 창 크기가 바뀌어 짚을 곳이 사라지면(좁고 넓은 배치가 바뀌며 기기 카드 팝오버가 닫혀 주소에서 빠짐) 그 단계 화면으로 한 번 다시 간다(D-092)
// - 단계를 옮길 때(이전 · 다음 · 그 화면으로 가기)만 앱 안 이동 — 밝힌 곳 안에서 사람이 옮긴 화면은 끌어오지 않는다
// - 어두운 곳은 누름을 막고(네 조각), 밝힌 곳은 그대로 눌러 볼 수 있다. 짚을 곳이 화면에 없으면 가운데 카드 + 「그 화면으로 가기」
// - 겹침 순서는 HeroUI 오버레이 층 + 1(기기 카드 팝오버 위) — 예시 대화상자(모달)를 여는 동안은 투어를 내린다
// - 밝힌 곳 안에서 연 모달 대화상자(회의실 예약 등)는 밝힌 칸을 그 대화상자로 옮기고, 비모달 팝오버(기기 카드)는 짚은 곳과 함께 감싼다(사용자 「팝업되면 하이라이트 영역을 바꾸는게」 · D-094)
// - 초점: 단계마다 카드(role=dialog · tabIndex -1)로 — 제목에 두면 누를 수 없는 제목에 초점 고리가 보였다(사용자 「데모 안내 헤더에 포커스 잡히는데 왜」 · React Aria useDialog 꼴 · D-094)
// - 움직임(사용자 2026-12-24 「처음 등장할때는 중앙에 바로 · 한 위치에서 다른 위치로 변경된다면 첫 위치에서 다음 위치로」 · driver.js `animate` 꼴):
//   처음 열 때는 제자리에서 나타나고, 단계를 옮기면 앞 단계의 카드 · 밝힌 칸 자리에서 출발해 볼 곳이 멈춘 뒤(팝오버가 열리는 움직임 · 부드러운 스크롤 끝) 한 번 옮긴다.
//   그 뒤 스크롤 · 창 크기 · 펼침은 그림마다 바로 따라간다(옮김 애니메이션 없음)
// - 어두운 막을 눌러도 밝힌 곳의 팝오버가 닫히지 않는다(React Aria 맨 위 층 표지 · React Joyride `disableOverlayClose` 꼴) · 여는 동안 페이지 스크롤을 잠근다
// - 밝힌 곳 안에서 연 목록(Select 등 — 단추의 aria-controls)은 밝힌 칸에 함께 넣는다
// - 색 · 여백은 토큰(app.css `.vso-tour-*`) · 카드는 kriedombu-ui Panel · 단추 — 투어 부품이 없어 요청 장부 K-28
import {
  Button,
  ButtonGroup,
  ButtonLink,
  List,
  ListRow,
  Panel,
  Prose,
  Row,
  Stack,
  StatusIcon,
  useReducedMotion,
} from "kriedombu-ui"
import { ChevronLeft, ChevronRight } from "lucide-react"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react"
import { createPortal } from "react-dom"
import { seoulDate } from "@vso/core"
import { adminUrl, kioskUrl } from "../config.ts"
import { messages } from "../messages.ts"
import { navigate } from "../router.ts"
import { takeTourAsk } from "./tour-ask.ts"
import { AccountContext } from "./account.ts"
import { ExampleDialog, type ExampleText } from "./ExampleDialog.tsx"
import { hasPrep, type Prepare } from "./prep.ts"
import {
  EXAMPLES,
  scenariosFor,
  type Role,
  type ScenarioId,
  type StepId,
} from "./guide.ts"
import {
  TOUR_NARROW_PX,
  TOUR_PARAM,
  askedIndex,
  holeOf,
  placeCard,
  tourSelector,
  tourSteps,
  type Box,
  type TourStep,
} from "./tour.ts"

const s = messages.shell
const g = s.guide
const tt = s.tour
const exampleText: Partial<Record<StepId, ExampleText>> = g.example.steps

/** 역할마다 시나리오 이름 · 줄 글(관리자 글이 바탕 — 운영자 · 일반 사용자는 다른 줄만 덮음) */
function scenarioLabel(role: Role, id: ScenarioId): string {
  return role === "user" ? g.userScenarios[id] : g.scenarios[id]
}
function stepText(role: Role, id: StepId): { text: string; check: string } {
  const over: Partial<Record<StepId, { text: string; check: string }>> =
    role === "user" ? g.userSteps : role === "operator" ? g.operatorSteps : {}
  return over[id] ?? g.steps[id]
}

/** 창 크기가 바뀐 뒤 이만큼 지나도 짚을 곳이 없으면 그 단계 화면으로 한 번 다시 간다 */
const RESIZE_RETRY_MS = 400

/** 짚을 곳이 이 시간 안에 나타나지 않으면 「찾지 못함」 — 화면이 처음 그려지는 시간(로딩 Skeleton) 몫 */
const MISSING_AFTER_MS = 4000

/** 볼 곳이 자리 잡은 뒤 이만큼은 카드 제목의 초점을 지킴 — 단계를 옮기며 연 팝오버가 초점을 가져가는 몫 */
const FOCUS_HOLD_MS = 600

/** 볼 곳이 이만큼 그대로면 멈춘 것 — 팝오버가 열리는 움직임 · 부드러운 스크롤이 끝난 뒤에 옮긴다(누름 감쌈 STEADY_STILL_MS와 같은 값) */
const STILL_MS = 150

/** 멈춤을 재는 동안 rAF와 함께 이 간격으로도 잰다 */
const STILL_POLL_MS = 50

/** 볼 곳을 찾은 뒤 이만큼 지나도 멈추지 않으면(계속 움직이는 화면) 그대로 옮긴다 */
const STILL_GIVE_MS = 1500

/** 한 자리에서 다음 자리로 옮기는 시간 — app.css `--kui-motion-slow-01`과 같음(옮김이 끝나면 그림마다 바로 따라감) */
const MOVE_MS = 300

/** 저장 키 — 값 「hide:<한국 날짜>」면 그날은 저절로 열지 않는다(오늘 하루 보지 않기). 앞 값 "collapsed"(한 번 닫으면 다시 안 뜸)는 읽지 않는다 */
export const DEMO_CARD_KEY = "vso-web-demo-card"

/** 이 탭에서 저절로 띄운 계정(sessionStorage · 값 userId) — 로그인하고 들어간 첫 화면에서 한 번. 화면을 옮기거나 새로 고쳐도 · 같은 계정이 로그인 시간이 끝나 다시 들어와도 다시 뜨지 않고, 다른 계정으로 들어오면 뜬다(D-093) */
const SHOWN_KEY = "vso-web-demo-shown"

/** 「데모 안내」 단추 자리를 짚은 적이 있음(localStorage · 브라우저마다 한 번 — D-094) */
const POINTER_KEY = "vso-web-demo-pointer"

/** 이 탭에서 본 단계(sessionStorage · {userId, ids}) — 첫 안내 줄의 체크 · 점(계정이 바뀌면 처음부터 — D-094) */
const SEEN_KEY = "vso-web-demo-seen"

const hideValue = (now: number) => `hide:${seoulDate(now)}`

function pointerShown(): boolean {
  try {
    return localStorage.getItem(POINTER_KEY) !== null
  } catch {
    return false
  }
}

function markPointer(): void {
  try {
    localStorage.setItem(POINTER_KEY, "shown")
  } catch {
    // 저장이 막힌 브라우저 — 닫을 때마다 짚음
  }
}

function readSeen(userId: string | undefined): ReadonlySet<StepId> {
  if (userId === undefined) return new Set()
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? "null")
    if (
      typeof v === "object" &&
      v !== null &&
      "userId" in v &&
      v.userId === userId &&
      "ids" in v &&
      Array.isArray(v.ids)
    )
      return new Set(v.ids.filter((x): x is StepId => typeof x === "string"))
  } catch {
    // 읽지 못하면 처음부터
  }
  return new Set()
}

function writeSeen(userId: string | undefined, ids: ReadonlySet<StepId>) {
  if (userId === undefined) return
  try {
    sessionStorage.setItem(SEEN_KEY, JSON.stringify({ userId, ids: [...ids] }))
  } catch {
    // 저장이 막힌 브라우저 — 이 화면에 있는 동안만
  }
}

/** 들어올 때 첫 안내를 저절로 띄울지 */
/**
 * 이 탭에서 첫 안내를 띄운 계정들 — 앞 판은 마지막 계정 하나만 적어, 관리자 → 운영자 → 관리자로 돌아오면 다시 떴다(D-094 시험 X-3).
 * 앞 판 값(JSON이 아닌 계정 ID 하나)도 읽음
 */
function shownIds(): readonly string[] {
  const raw = sessionStorage.getItem(SHOWN_KEY)
  if (raw === null) return []
  try {
    const v: unknown = JSON.parse(raw)
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [raw]
  } catch {
    return [raw]
  }
}

export function shouldAutoOpen(userId: string, now = Date.now()): boolean {
  try {
    if (shownIds().includes(userId)) return false
    return localStorage.getItem(DEMO_CARD_KEY) !== hideValue(now)
  } catch {
    return true
  }
}

function markShown(userId: string): void {
  try {
    const ids = shownIds()
    if (!ids.includes(userId))
      sessionStorage.setItem(SHOWN_KEY, JSON.stringify([...ids, userId]))
  } catch {
    // 저장이 막힌 브라우저 — 들어올 때마다 뜸
  }
}

function hideToday(): void {
  try {
    localStorage.setItem(DEMO_CARD_KEY, hideValue(Date.now()))
  } catch {
    // 저장이 막힌 브라우저 — 이 화면에 있는 동안만
  }
}

/** 단계가 끝날 때의 자리 — 다음 단계가 여기서 출발한다 */
type Spot = {
  readonly hole: Box | undefined
  readonly top: number
  readonly left: number
  /** 카드 크기 — 새 단계 카드를 재기 전 첫 그림도 보이게(단계마다 사라졌다 나타나지 않음) */
  readonly width: number
  readonly height: number
}

export type TourApi = {
  /** 처음(첫 안내)부터 */
  readonly start: () => void
  readonly isOpen: boolean
}

export const TourContext = createContext<TourApi | undefined>(undefined)

export function useTour(): TourApi | undefined {
  return useContext(TourContext)
}

/** 웹 안 단계의 가는 곳 */
function hrefOf(step: TourStep): string | undefined {
  return step.kind === "step" && step.step.target.kind === "web"
    ? step.step.target.href
    : undefined
}

/** 받아 둔 `?tour=`(tour-ask.ts — 로그인을 거쳐도 남음)의 단계 — 없거나 모르는 값이면 undefined */
function takeAsked(steps: readonly TourStep[]): number | undefined {
  const value = takeTourAsk()
  return value === undefined ? undefined : askedIndex(steps, value)
}

/** 시나리오 줄의 주소 — 누름은 앱 안에서 받고(Intro), 새 탭으로 열면 그 시나리오부터 */
function scenarioHref(id: ScenarioId): string {
  return `${location.pathname}?${TOUR_PARAM}=${id}`
}

function goTo(href: string | undefined): void {
  if (href === undefined) return
  if (location.pathname + location.search !== href) navigate(href)
}

/** 토큰(px) 읽기 — 밝힌 칸 여백 · 카드와의 사이 · 가장자리 여백 */
function tokenPx(name: string): number {
  const v = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(name)
  )
  return Number.isFinite(v) ? v : 0
}

const visible = (el: Element) => {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0
}

/**
 * 넘침을 자르는 조상(기기 카드 팝오버의 스크롤 몸통 등)으로 자른 상자 — 잘려 안 보이는 곳까지 밝히면 그 밝은 자리 누름이 밑 화면으로 가서
 * 기기 카드가 바깥 누름으로 닫혔다(D-094 시험 P-1 · 1440×700 · 390×844 · 세 엔진). 모두 잘리면 없음
 */
function clippedRect(el: Element): DOMRect | undefined {
  const r = el.getBoundingClientRect()
  let { top, left, right, bottom } = r
  for (
    let a = el.parentElement;
    a !== null && a !== document.body && a !== document.documentElement;
    a = a.parentElement
  ) {
    const s = getComputedStyle(a)
    if (s.overflowX === "visible" && s.overflowY === "visible") continue
    const c = a.getBoundingClientRect()
    if (s.overflowY !== "visible") {
      top = Math.max(top, c.top)
      bottom = Math.min(bottom, c.bottom)
    }
    if (s.overflowX !== "visible") {
      left = Math.max(left, c.left)
      right = Math.min(right, c.right)
    }
  }
  return right > left && bottom > top
    ? new DOMRect(left, top, right - left, bottom - top)
    : undefined
}

/** 몸통 안 짚은 곳 위에 남길 틈 — 스위치의 숨은 input이 글보다 위에 있어 그만큼(keepInView) */
const FOCUS_GAP = 8

/** 이번 그림에서 키가 커진 짚은 곳이 있는 몸통(keepInView) */
const changed = new Set<HTMLElement>()

/** 대화상자 · 팝오버 안에서 짚은 곳을 담은 가장 가까운 스크롤 몸통 */
function scrollBodyOf(el: HTMLElement): HTMLElement | undefined {
  for (
    let a = el.parentElement;
    a !== null && a !== document.body;
    a = a.parentElement
  ) {
    if (a.closest('[role="dialog"]') === null) return undefined
    const oy = getComputedStyle(a).overflowY
    if ((oy === "auto" || oy === "scroll") && a.scrollHeight > a.clientHeight)
      return a
  }
  return undefined
}

/**
 * 짚은 곳이 대화상자 · 팝오버 안 스크롤 몸통 밖으로 넘치면(펼친 장애 주입 칸 · 앞 명령 결과로 길어진 기기 카드) 그 몸통만 내림 — 창 스크롤은
 * 비모달 팝오버를 닫으므로 쓰지 않는다. 처음 볼 때와 키가 커질 때만(사람이 몸통을 스크롤해도 되돌리지 않음 · D-094 시험 P-1).
 * 같은 몸통 안의 짚은 곳을 모두 합친 상자로 재고 위에 몸통 안 여백만큼 틈을 둔다 — 뒤의 것(장애 주입 칸)만 맞추던 첫 판은 앞의 것(조명 스위치)을
 * 몸통 위 가장자리에 붙였고, 스위치를 누르면 React Aria가 숨은 input에 preventScroll 없이 초점을 주어 브라우저가 창까지 스크롤해 기기 카드가 닫혔다.
 * 그림마다 다시 부르므로 즉시 스크롤(부드러운 스크롤을 거듭 부르면 앞 움직임 위에 더해져 흔들림)
 */
function keepInView(
  els: readonly HTMLElement[],
  heights: Map<HTMLElement, number>
): void {
  const groups = new Map<HTMLElement, HTMLElement[]>()
  for (const el of els) {
    const h = el.offsetHeight
    const prev = heights.get(el)
    heights.set(el, h)
    const box = scrollBodyOf(el)
    if (box === undefined) continue
    groups.set(box, [...(groups.get(box) ?? []), el])
    if (prev === undefined || h > prev + 1) changed.add(box)
  }
  for (const [box, list] of groups) {
    if (!changed.delete(box)) continue
    const rs = list.map((el) => el.getBoundingClientRect())
    const top = Math.min(...rs.map((r) => r.top))
    const bottom = Math.max(...rs.map((r) => r.bottom))
    const cr = box.getBoundingClientRect()
    const pad = parseFloat(getComputedStyle(box).paddingTop) || 0
    // 위 한계 — 몸통 안 여백 아래이면서 페이지 scroll-padding-top(kriedombu-ui 머리줄 높이 + 12) 아래. 그 띠 안의 요소에 초점이 가면
    // 브라우저가 「머리줄에 가렸다」며 창을 올려 비모달 팝오버가 닫힌다(390 · 숨은 스위치 input은 글보다 몇 px 위 — FOCUS_GAP)
    const header =
      parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) ||
      0
    const minTop = Math.max(cr.top + pad, header + FOCUS_GAP)
    // 아래가 넘치면 내리되 위가 한계 밖으로 나가지 않을 만큼만 · 위가 이미 한계 밖이면 올림
    const down =
      bottom > cr.bottom
        ? Math.min(bottom - cr.bottom, top - minTop)
        : Math.min(0, top - minTop)
    if (down !== 0) box.scrollBy({ top: down })
  }
}

/** 모달 대화상자의 겉(HeroUI Modal · Drawer — 뒤를 막는 막 안) */
/** 알림 영역 — main.tsx의 <Toaster data-part="toasts" />(앱 표지 · 부품 안쪽 이름 data-slot을 찾지 않음 — kriedombu-ui check 「라」 · D-106) */
const TOASTS = '[data-part="toasts"]'

const MODAL_SHELL =
  '[data-slot="modal-container"],[data-slot="modal-backdrop"],[data-slot="drawer-backdrop"],[aria-modal="true"]'

/**
 * 밝힐 상자 — 짚은 요소들(같은 표지가 여럿이면 보이는 것 모두) + 그 안 단추가 연 목록(aria-controls — Select 목록은 본문 끝 팝오버에 따로 그려짐) +
 * 밝힌 곳에서 연 비모달 팝오버(기기 카드). 모달 대화상자(회의실 예약 등)가 열려 있으면 그 대화상자만 — 뒤 화면은 그동안 누를 수 없다(D-094)
 */
function targetBox(els: readonly HTMLElement[]): Box {
  const inTour = (d: Element) => d.closest('[data-part="tour"]') !== null
  // 알림(toast — HeroUI role=alertdialog)은 팝오버가 아니다 — 밝힌 칸이 알림까지 늘던 것(D-094 후속 R-2)
  const toast = (d: Element) => d.closest(TOASTS) !== null
  const related = (d: Element) =>
    els.some((el) => el.contains(d) || d.contains(el))
  const dialogs = [
    ...document.querySelectorAll<HTMLElement>(
      '[role="dialog"],[role="alertdialog"]'
    ),
  ].filter((d) => visible(d) && !inTour(d) && !toast(d) && !related(d))
  const modal = dialogs.filter((d) => d.closest(MODAL_SHELL) !== null).at(-1)
  const rects: DOMRect[] = []
  // 다 잘려 보이지 않는 것만 짚었으면(스크롤하기 전) 자르지 않은 상자로 — 짚을 곳을 화면 안으로 옮길 자리를 잃지 않게
  const whole: DOMRect[] = []
  const push = (x: Element) => {
    whole.push(x.getBoundingClientRect())
    const r = clippedRect(x)
    if (r !== undefined) rects.push(r)
  }
  const add = (el: Element) => {
    push(el)
    for (const trigger of el.querySelectorAll<HTMLElement>(
      '[aria-expanded="true"][aria-controls]'
    )) {
      const id = trigger.getAttribute("aria-controls")
      const opened = id === null ? null : document.getElementById(id)
      if (opened === null || el.contains(opened)) continue
      if (visible(opened)) push(opened)
    }
  }
  if (modal !== undefined) add(modal)
  else {
    for (const el of els) add(el)
    // 비모달 팝오버(기기 카드) — 어두운 막이 밖을 막으므로 열린 팝오버는 밝힌 곳에서 연 것뿐
    for (const d of dialogs) if (d.closest(MODAL_SHELL) === null) add(d)
  }
  if (rects.length === 0) rects.push(...whole)
  // 머리줄 밑 · 화면 아래로 다 나간 짚은 곳은 빼고 — 화면 밖 수치 칸까지 합쳐 머리줄 · 방 카드까지 밝히던 것(R-3). 모두 밖이면 그대로(옮길 자리를 잃지 않게)
  const band = headerBand()
  const seen = rects.filter((r) => r.bottom > band && r.top < innerHeight)
  if (seen.length > 0 && seen.length < rects.length)
    rects.splice(0, rects.length, ...seen)
  const top = Math.min(...rects.map((r) => r.top))
  const left = Math.min(...rects.map((r) => r.left))
  return {
    top,
    left,
    width: Math.max(...rects.map((r) => r.right)) - left,
    height: Math.max(...rects.map((r) => r.bottom)) - top,
  }
}

/** 보이는 요소 모두(좁은 폭 · 넓은 폭에 같은 표지가 둘이면 보이는 쪽 · 한 단계에 둘을 짚으면 둘 다 — 예: 장애 주입 칸 + 조명 스위치) */
function findTargets(selector: string): readonly HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(selector)].filter(visible)
}

/** 열린 비모달 팝오버(기기 카드 등) 자리 — 안내 층 · 알림 · 모달 겉은 뺌 */
function popoverRects(): readonly DOMRect[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      '[role="dialog"],[role="alertdialog"]'
    ),
  ]
    .filter(
      (d) =>
        visible(d) &&
        d.closest('[data-part="tour"]') === null &&
        d.closest(TOASTS) === null &&
        d.closest(MODAL_SHELL) === null
    )
    .map((d) => d.getBoundingClientRect())
}

/**
 * 짚은 곳에서 연 목록(aria-controls로 이은 목록 상자 — 짚은 곳 밖 맨 위 층에 그려짐).
 * 목록 상자만 — 기기 표시가 aria-controls로 가리키는 기기 카드(대화상자)를 세면 기기 카드를 연 동안 안내 카드가 사라졌다(D-094 후속 R-6)
 */
function openedFrom(els: readonly Element[]): readonly HTMLElement[] {
  const out: HTMLElement[] = []
  for (const el of els)
    for (const trigger of el.querySelectorAll<HTMLElement>(
      '[aria-expanded="true"][aria-controls]'
    )) {
      const id = trigger.getAttribute("aria-controls")
      const opened = id === null ? null : document.getElementById(id)
      const list =
        trigger.getAttribute("aria-haspopup") === "listbox" ||
        opened?.matches('[role="listbox"]') === true ||
        opened?.querySelector('[role="listbox"]') != null
      if (opened !== null && list && !el.contains(opened) && visible(opened))
        out.push(opened)
    }
  return out
}

/** 보이는 첫 요소 */
function findTarget(selector: string): HTMLElement | undefined {
  return findTargets(selector)[0]
}

/** 비모달 팝오버(기기 카드 — 모달 막 밖 · 안내 밖 대화상자) 안의 요소 */
function inNonModalPopover(el: HTMLElement): boolean {
  const d = el.closest('[role="dialog"]')
  return (
    d !== null &&
    d.closest('[data-part="tour"]') === null &&
    d.closest(MODAL_SHELL) === null
  )
}

/**
 * 짚은 곳을 화면 안으로 — 이미 다 보이면 움직이지 않는다(기기 카드 같은 비모달 팝오버는 스크롤하면 닫힘).
 * 좁은 화면은 아래에 붙은 카드 위로(위쪽에), 넓으면 가운데
 */
function reveal(
  els: readonly HTMLElement[],
  cardHeight: number,
  smooth: boolean
): void {
  // 짚은 곳이 비모달 팝오버(기기 카드) 안이면 창을 움직이지 않는다 — 바탕이 스크롤되면 팝오버가 닫혀 짚을 곳이 사라진다
  // (React Aria isNonModal · 높이 585 안팎에서 카드 위로 끌어오려다 매번 닫힘 · D-102). 팝오버는 스스로 화면 안에 자리를 잡고,
  // 안내 카드와 겹치면 카드를 줄이거나 올리며(compact · raise), 팝오버 안에서 넘친 곳은 keepInView가 몸통 안에서 옮긴다
  if (els.some(inNonModalPopover)) return
  const narrow = innerWidth < TOUR_NARROW_PX
  const limit = narrow ? innerHeight - cardHeight : innerHeight
  const behavior = smooth ? "smooth" : "auto"
  const span = (list: readonly HTMLElement[]) => {
    const rects = list.map((e) => e.getBoundingClientRect())
    return {
      top: Math.min(...rects.map((r) => r.top)),
      bottom: Math.max(...rects.map((r) => r.bottom)),
    }
  }
  let one = els[0]
  let edge = 0
  // 한 단계에 여럿을 짚었으면(수치 칸 + 끊긴 줄 · 머리글 + 수치 칸) 묶음이 머리줄 아래 화면 안에 들어가게 — 다 들어가지 않으면 가장 큰 짚은 곳부터 빼고 남은 묶음으로.
  // 마지막 것만 맞추던 앞 판은 앞의 짚은 곳(「마지막 갱신」 · 「끊김」)을 화면 위 · 머리줄 밑으로 밀었다(D-094 후속 R-3)
  if (els.length > 1) {
    const header = headerBand()
    const rest = [...els]
    // 가로로 스크롤되는 상자(좁은 화면의 도면) 안에서 화면 밖에 있는 짚은 곳은 그 상자 안에서 먼저 보이게 — 가장 큰 짚은 곳(상자 전체)은 뺌.
    // 창 스크롤만 하던 앞 판은 390폭에서 예약한 방이 도면 오른쪽 밖에 남았다(D-094 후속)
    outsideX(rest)?.scrollIntoView({ block: "nearest", inline: "center" })
    while (rest.length > 1) {
      const b = span(rest)
      if (b.bottom - b.top <= limit - header) {
        if (b.top >= header && b.bottom <= limit) return
        const gap = narrow ? 0 : (limit - header - (b.bottom - b.top)) / 2
        scrollBy({ top: b.top - header - gap, behavior })
        return
      }
      const areas = rest.map((e) => {
        const r = e.getBoundingClientRect()
        return r.width * r.height
      })
      rest.splice(areas.indexOf(Math.max(...areas)), 1)
    }
    one = rest[0]
    edge = header
  }
  if (one === undefined) return
  const r = one.getBoundingClientRect()
  if (r.top >= edge && r.bottom <= limit) return
  one.scrollIntoView({
    block: narrow ? "start" : "center",
    inline: "nearest",
    behavior,
  })
}

/** 가장 큰 짚은 곳(상자 전체)을 뺀 짚은 곳 가운데 화면 가로 밖에 있는 첫 요소 — 가로로 스크롤되는 상자(좁은 화면의 도면) 안 */
function outsideX(els: readonly HTMLElement[]): HTMLElement | undefined {
  if (els.length < 2) return undefined
  const areaOf = (e: HTMLElement) => {
    const r = e.getBoundingClientRect()
    return r.width * r.height
  }
  const biggest = els.reduce((a, e) => (areaOf(e) > areaOf(a) ? e : a))
  return els.find((e) => {
    if (e === biggest) return false
    const r = e.getBoundingClientRect()
    return r.left < 0 || r.right > innerWidth
  })
}

/** 앱 머리줄 띠 — kriedombu-ui가 html scroll-padding-top(머리줄 + 여백)으로 둔다(K-34) */
function headerBand(): number {
  return (
    parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0
  )
}

const same = (a: Box | undefined, b: Box | undefined) =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    Math.round(a.top) === Math.round(b.top) &&
    Math.round(a.left) === Math.round(b.left) &&
    Math.round(a.width) === Math.round(b.width) &&
    Math.round(a.height) === Math.round(b.height))

export function TourProvider({
  children,
  prepare,
}: {
  readonly children: ReactNode
  /** 단계 준비(prep.ts) — 없으면 「이 단계 준비」를 보이지 않음 */
  readonly prepare?: Prepare
}) {
  const account = useContext(AccountContext)
  const role: Role = account?.role ?? "user"
  const userId = account?.userId
  const steps = useMemo(() => tourSteps(role), [role])
  const [index, setIndex] = useState<number | undefined>(undefined)
  // 이 탭에서 본 단계(계정마다)
  const [seen, setSeen] = useState<ReadonlySet<StepId>>(() => readSeen(userId))
  useEffect(() => setSeen(readSeen(userId)), [userId])
  // 닫은 뒤 「데모 안내」 단추 자리를 짚는 한 장
  const [pointer, setPointer] = useState(false)
  // 지금 단계의 자리(그림마다 Tour가 적음) · 다음 단계가 출발할 자리(단계를 옮길 때 읽음)
  const spot = useRef<Spot | undefined>(undefined)
  const [from, setFrom] = useState<Spot | undefined>(undefined)
  const go = useCallback(
    (i: number) => {
      const step = steps[i]
      if (step === undefined) return
      goTo(hrefOf(step))
      setFrom(spot.current)
      setPointer(false)
      setIndex(i)
      if (step.kind === "step")
        setSeen((prev) => {
          if (prev.has(step.step.id)) return prev
          const next = new Set(prev).add(step.step.id)
          writeSeen(userId, next)
          return next
        })
    },
    [steps, userId]
  )
  // 닫기(나중에 · 그만 보기 · 마치기 · Esc · 오늘 하루 보지 않기) → 처음 한 번만 닫은 카드 자리에서 「데모 안내」 단추 자리로
  const close = useCallback((hide?: boolean) => {
    if (hide === true) hideToday()
    const point = !pointerShown()
    if (point) markPointer()
    setFrom(point ? spot.current : undefined)
    if (!point) spot.current = undefined
    setIndex(undefined)
    setPointer(point)
  }, [])
  const closePointer = useCallback(() => {
    setPointer(false)
    spot.current = undefined
    setFrom(undefined)
  }, [])
  // 로그인하고 들어간 첫 화면에서 한 번(계정마다) — 오늘 하루 보지 않기면 뜨지 않음.
  // 주소에 `?tour=`가 있으면(다른 앱의 「이어 보기」 — D-095) 오늘 하루 보지 않기와 상관없이 그 단계부터
  useEffect(() => {
    if (userId === undefined) return
    const asked = takeAsked(steps)
    if (asked !== undefined) {
      markShown(userId)
      go(asked)
      return
    }
    if (!shouldAutoOpen(userId)) return
    markShown(userId)
    go(0)
    // 계정이 바뀔 때만(go는 역할을 따라 바뀜 — 같은 계정이면 다시 띄우지 않음)
  }, [userId])
  const onSpot = useCallback((s: Spot) => {
    spot.current = s
  }, [])
  const open = index !== undefined || pointer
  // 여는 동안 페이지 스크롤을 잠금(어두운 막 위 휠 · 터치로 화면이 밀려 팝오버가 닫히지 않게) — 짚은 곳 보이기(scrollIntoView)는 그대로 됨.
  // 사라진 스크롤 막대 폭만큼 오른쪽 안 여백을 줘 내용이 옆으로 밀리지 않게(React Aria usePreventScroll의 padding 꼴).
  // scrollbar-gutter: stable은 쓰지 않음 — 남긴 막대 자리를 fixed 막이 덮지 못해 그 띠가 밝게 남고 누름도 막지 못함(CI 리눅스 크롬 · 검증기록 09 §7-9)
  useEffect(() => {
    if (!open) return
    const root = document.documentElement
    const bar = innerWidth - root.clientWidth
    const before = root.style.paddingRight
    root.dataset.tourOpen = ""
    if (bar > 0) root.style.paddingRight = `${bar}px`
    return () => {
      delete root.dataset.tourOpen
      root.style.paddingRight = before
    }
  }, [open])
  const api = useMemo<TourApi>(
    () => ({ start: () => go(0), isOpen: index !== undefined }),
    [go, index]
  )
  return (
    <TourContext.Provider value={api}>
      {children}
      {index !== undefined && steps[index] !== undefined && (
        <Tour
          key={index}
          step={steps[index]}
          index={index}
          last={index === steps.length - 1}
          from={from}
          onSpot={onSpot}
          onGo={go}
          onClose={close}
          role={role}
          steps={steps}
          seen={seen}
          prepare={prepare}
        />
      )}
      {index === undefined && pointer && (
        <Tour
          key="pointer"
          step={{ kind: "pointer" }}
          index={-1}
          last
          from={from}
          onSpot={onSpot}
          onGo={go}
          onClose={closePointer}
          role={role}
          steps={steps}
          seen={seen}
          prepare={undefined}
        />
      )}
    </TourContext.Provider>
  )
}

function Tour({
  step,
  index,
  last,
  from,
  onSpot,
  onGo,
  onClose,
  role,
  steps,
  seen,
  prepare,
}: {
  readonly step: TourStep
  readonly index: number
  readonly last: boolean
  /** 앞 단계가 끝난 자리 — 없으면 처음 엶(제자리에서 나타남) */
  readonly from: Spot | undefined
  readonly onSpot: (s: Spot) => void
  readonly onGo: (i: number) => void
  /** hide = 오늘 하루 보지 않기 */
  readonly onClose: (hide?: boolean) => void
  readonly role: Role
  readonly steps: readonly TourStep[]
  readonly seen: ReadonlySet<StepId>
  readonly prepare: Prepare | undefined
}) {
  const reduced = useReducedMotion()
  const selector = tourSelector(step)
  const href = hrefOf(step)
  const cardRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  // 초점은 카드로(제목에 두면 누를 수 없는 제목에 초점 고리 — D-094) · 제목 ref는 Panel 제목(이름 읽기)
  const focusCard = useCallback(
    () => cardRef.current?.focus({ preventScroll: true }),
    []
  )
  const shadeRef = useRef<HTMLDivElement>(null)
  // 볼 곳이 멈추기 전에는 앞 단계 자리에 둠 · 멈추면 한 번 옮기고(moving) 그 뒤로는 그림마다 따라감
  const [hole, setHole] = useState<Box | undefined>(from?.hole)
  const [still, setStill] = useState(false)
  const [moved, setMoved] = useState(false)
  const [size, setSize] = useState({
    width: from?.width ?? 0,
    height: from?.height ?? 0,
  })
  const [view, setView] = useState({ width: innerWidth, height: innerHeight })
  // 볼 곳 없음 — 「away」는 밝힌 곳 안 링크로 다른 화면에 간 것(오류가 아님 — 돌아가면 다시 밝힘 · D-104) · 「lost」는 이 화면에서 못 찾음
  const [missing, setMissing] = useState<false | "away" | "lost">(false)
  // 짚은 곳에서 목록 상자를 열었는지 — 좁은 화면의 붙인 카드가 목록을 덮으면 고를 수 없다(D-094 후속 N-3)
  const [listOpen, setListOpen] = useState(false)
  // 짚은 곳에서 연 비모달 팝오버(기기 카드)가 원래 크기 카드 자리와 겹치는지 — 좁은 화면에서 카드를 단추 줄만으로 줄임(R-9)
  const [compact, setCompact] = useState(false)
  // 줄인 카드도 아래에서 팝오버와 겹치면 머리줄 띠 아래로 올림 — 아래로 열린 기기 카드 맨 아래 「닫기」가 깔리던 것(R-10)
  const [raise, setRaise] = useState(false)
  const compactRef = useRef(false)
  compactRef.current = compact
  const [example, setExample] = useState(false)

  // 짚을 곳 · 카드 크기를 그림마다 잼(스크롤 · 크기 바뀜 · 늦게 그려지는 화면 · 열리고 닫히는 카드를 한 고리로)
  useEffect(() => {
    let frame = 0
    let revealed = 0
    let fullTop = 0
    let fullBottom = 0
    // 짚은 곳이 가로 상자 밖으로 밀려나면 단계마다 한 번 다시 옮김 — 사람이 도면을 옮긴 뒤에는 되돌리지 않게 한 번만
    let shiftedX = false
    const heights = new Map<HTMLElement, number>()
    const started = performance.now()
    let foundAt: number | undefined
    let lostAt: number | undefined
    let prevHole: Box | undefined
    // 창 크기가 바뀐 때 — 그 뒤 짚을 곳이 없으면 그 단계 화면으로 한 번 다시 간다
    let lastW = innerWidth
    let lastH = innerHeight
    let resizedAt: number | undefined
    // 멈춤 재기 — 볼 곳 상자가 STILL_MS 그대로일 때까지는 밝힌 칸 · 카드를 앞 자리에 둔다
    let settled = selector === undefined
    let raw: Box | undefined
    let rawSince = started
    // 짚을 곳이 없는 단계(웹 밖 · 첫 안내)는 바로 멈춘 것 — 앞 단계의 밝힌 칸을 거두고 가운데로
    if (settled) {
      setHole(undefined)
      setStill(true)
    }
    // 초점 지키기 — 단계를 옮기며 화면이 바뀌어 초점이 body로 빠지면, 볼 곳이 자리 잡을 때까지는 카드 제목으로 되돌림.
    // 다른 요소(기기 카드 팝오버)가 가져간 초점은 빼앗지 않음 — 비모달 팝오버는 초점이 밖으로 나가면 닫힌다(React Aria · firefox에서 재현).
    // 사람이 누르거나 키를 치면 바로 그만(밝힌 곳을 눌러 해 보는 동안 초점을 뺏지 않음)
    let holdFocus = true
    const release = () => {
      holdFocus = false
    }
    addEventListener("pointerdown", release, true)
    addEventListener("keydown", release, true)
    const measure = () => {
      const vw = innerWidth
      const vh = innerHeight
      if (vw !== lastW || vh !== lastH) {
        lastW = vw
        lastH = vh
        resizedAt = performance.now()
      }
      setView((v) =>
        v.width === vw && v.height === vh ? v : { width: vw, height: vh }
      )
      const card = cardRef.current
      if (card !== null) {
        const w = card.offsetWidth
        const h = card.offsetHeight
        setSize((sz) =>
          sz.width === w && sz.height === h ? sz : { width: w, height: h }
        )
      }
      if (selector !== undefined) {
        // 단계 화면(href 경로)이 아닌 곳에서는 같은 표지가 있어도 볼 곳이 없음 — 모든 화면에 있는 페이지 머리를 짚는 단계(live-refresh)가
        // 다른 화면의 머리를 밝히고 「그 화면으로 돌아가기」가 나오지 않았다(D-104 · 웹 52 시험이 잡음)
        const offPage =
          href !== undefined &&
          new URL(href, location.href).pathname !== location.pathname
        const targetsHere = () => (offPage ? [] : findTargets(selector))
        const el = offPage ? undefined : findTarget(selector)
        const lists = openedFrom(targetsHere()).length > 0
        setListOpen((v) => (v === lists ? v : lists))
        // 원래 크기 카드 자리는 줄이지 않았을 때 잰 것 — 줄인 카드로 재면 겹침이 사라져 줄었다 늘었다 한다
        const cardEl = cardRef.current
        if (cardEl !== null && !compactRef.current) {
          const r = cardEl.getBoundingClientRect()
          fullTop = r.top
          fullBottom = r.bottom
        }
        const under =
          vw < TOUR_NARROW_PX &&
          fullBottom > fullTop &&
          popoverRects().some((r) => r.bottom > fullTop && r.top < fullBottom)
        setCompact((v) => (v === under ? v : under))
        let up = false
        if (cardEl !== null && compactRef.current) {
          const h = cardEl.offsetHeight
          const margin = tokenPx("--kui-gut")
          const lowTop = vh - h - margin
          const highTop = headerBand()
          const pops = popoverRects()
          up =
            pops.some((r) => r.bottom > lowTop && r.top < vh - margin) &&
            !pops.some((r) => r.bottom > highTop && r.top < highTop + h)
        }
        setRaise((v) => (v === up ? v : up))
        // 짚을 곳 수가 바뀌면(「끊김」 줄이 뒤늦게 생김 · 기기가 돌아와 사라짐) 다시 한 번 화면 안으로(R-4)
        const all = targetsHere()
        // 화면을 옮긴 뒤 도면이 표시 겹침을 재고 넓어지면(약 25ms 뒤) 예약한 방이 가로 밖으로 밀려나는데 짚은 곳 수는 그대로라 다시 옮기지 않았다(D-094 후속 R-8)
        const outX = !shiftedX && outsideX(all) !== undefined
        if (el !== undefined && (all.length !== revealed || outX)) {
          if (outX) shiftedX = true
          revealed = all.length
          foundAt = performance.now()
          reveal(all, cardRef.current?.offsetHeight ?? 0, !reduced)
        }
        // 대화상자 · 팝오버 안 스크롤 몸통에서 넘친 짚은 곳(펼친 칸)을 몸통 안으로
        keepInView(targetsHere(), heights)
        // 볼 곳이 잠깐 사라져도(「다음」을 누르는 순간 기기 카드 팝오버가 바깥 누름으로 닫힘) 찾지 못함 판정 전까지는 밝힌 칸 · 카드 자리를 그대로 —
        // 누르는 사이 카드가 옮겨 가면 포인터를 뗀 곳이 단추 밖이라 누름이 취소된다(firefox에서 재현)
        const now = performance.now()
        if (
          el === undefined &&
          resizedAt !== undefined &&
          now - resizedAt > RESIZE_RETRY_MS
        ) {
          resizedAt = undefined
          goTo(href)
        } else if (el !== undefined) resizedAt = undefined
        if (el !== undefined) lostAt = undefined
        else if (lostAt === undefined) lostAt = now
        // 밝힌 곳 안 링크로 다른 화면에 갔으면(규칙 이름 → 규칙 수정) 기다리지 않고 칸을 거둠 — 4초 동안 앞 칸이 새 화면 위에 떠 있었다
        // (사용자 2026-12-26 「항목 누르면 하이라이트가 또 이상해」 · D-099). 같은 화면에서 잠깐 사라진 것(팝오버 닫힘)은 그대로 기다림
        const away = () =>
          href !== undefined &&
          new URL(href, location.href).pathname !== location.pathname
        const lost =
          el === undefined &&
          (away() || now - (lostAt ?? started) > MISSING_AFTER_MS)
        const next =
          el === undefined
            ? lost
              ? undefined
              : prevHole
            : holeOf(targetBox(targetsHere()), tokenPx("--kui-space-2"), {
                width: vw,
                height: vh,
              })
        if (!settled) {
          if (!same(raw, next)) {
            raw = next
            rawSince = now
          }
          if (
            lost ||
            (el !== undefined &&
              foundAt !== undefined &&
              (now - rawSince >= STILL_MS || now - foundAt >= STILL_GIVE_MS))
          ) {
            settled = true
            setStill(true)
          }
        }
        if (settled && !same(prevHole, next)) {
          prevHole = next
          setHole(next)
        }
        setMissing(
          el === undefined &&
            (lost || prevHole === undefined) &&
            (away() || now - started > MISSING_AFTER_MS)
            ? away()
              ? "away"
              : "lost"
            : false
        )
      }
      // 볼 곳이 다른 대화상자(기기 카드 팝오버) 안이면 초점은 그쪽에 둠 — 비모달 팝오버는 초점이 밖으로 나가면 닫힌다(React Aria)
      if (
        holdFocus &&
        selector !== undefined &&
        findTarget(selector)?.closest('[role="dialog"]') != null
      )
        holdFocus = false
      if (holdFocus) {
        if (
          document.activeElement === null ||
          document.activeElement === document.body
        )
          focusCard()
        const settledAt = selector === undefined ? started : foundAt
        if (
          settledAt !== undefined &&
          performance.now() - settledAt > FOCUS_HOLD_MS
        )
          holdFocus = false
      }
    }
    const tick = () => {
      measure()
      frame = requestAnimationFrame(tick)
    }
    // 멈춤을 재는 동안은 타이머로도 잼 — rAF는 바뀐 그림이 없으면(헤드리스 브라우저 · 백그라운드 탭 · 절전) 돌지 않거나 느려져
    // 앞 단계 자리에서 오래 머문다(부하 아래 360 command-on에서 앞 단계 칸이 남음 · 검증기록 09 §7-9)
    const poll = setInterval(() => {
      measure()
      if (settled) clearInterval(poll)
    }, STILL_POLL_MS)
    tick()
    return () => {
      cancelAnimationFrame(frame)
      clearInterval(poll)
      removeEventListener("pointerdown", release, true)
      removeEventListener("keydown", release, true)
    }
  }, [selector, reduced, href, focusCard])

  // 앞 자리에서 출발했으면 멈춘 뒤 한 번 옮김(MOVE_MS 동안만 transition) — 처음 엶은 옮기지 않음
  // (옮김 표지는 앞 자리에서 출발한 단계에 처음부터 — 멈춘 그림에서 자리가 바뀔 때 이미 transition이 걸려 있어야 함)
  useEffect(() => {
    if (!still || from === undefined) return
    const t = setTimeout(() => setMoved(true), MOVE_MS + 50)
    return () => clearTimeout(t)
  }, [still, from])
  const moving = from !== undefined && !moved && !reduced

  // 어두운 막 위 휠 · 터치 이동 · 누름은 아무것도 하지 않음(페이지 스크롤 잠금과 함께 — 수동 아닌 듣개라야 막힘)
  useEffect(() => {
    const root = shadeRef.current
    if (root === null) return
    const stop = (e: Event) => {
      if (
        e.target instanceof Element &&
        e.target.closest('[data-part="tour-shade"]') !== null
      )
        e.preventDefault()
    }
    // 어두운 막에서 시작한 누름은 페이지로 보내지 않음 — kriedombu-ui 비모달 Popover(CloseOnOutsidePress)는 document 캡처 pointerdown으로 닫고
    // React Aria 맨 위 층 표지(data-react-aria-top-layer)를 보지 않는다(요청 장부 K-32). window 캡처가 document 캡처보다 먼저 돈다
    const hold = (e: Event) => {
      if (
        e.target instanceof Element &&
        root.contains(e.target) &&
        e.target.closest('[data-part="tour-shade"]') !== null
      )
        e.stopPropagation()
    }
    root.addEventListener("wheel", stop, { passive: false })
    root.addEventListener("touchmove", stop, { passive: false })
    addEventListener("pointerdown", hold, true)
    return () => {
      root.removeEventListener("wheel", stop)
      root.removeEventListener("touchmove", stop)
      removeEventListener("pointerdown", hold, true)
    }
  })

  // 단계가 바뀌면 설명 카드로 초점(낭독기가 카드 이름 = 단계 제목을 읽음)
  useEffect(() => {
    if (!example) focusCard()
  }, [example, focusCard])

  const placed = placeCard({
    hole,
    card: size,
    view,
    gap: tokenPx("--kui-k"),
    margin: tokenPx("--kui-gut"),
  })
  // 볼 곳이 멈추기 전에는 앞 단계 자리 그대로(카드 · 밝힌 칸이 팝오버가 열리는 움직임을 따라 흔들리지 않게)
  const settledPlace =
    !still && from !== undefined
      ? { ...placed, top: from.top, left: from.left }
      : placed
  const place =
    compact && raise ? { ...settledPlace, top: headerBand() } : settledPlace
  // 그리기 전 첫 그림(카드 크기를 모름) · 처음 열 때 볼 곳이 멈추기 전은 감춤 — 엉뚱한 자리에서 튀어 오지 않게
  const measured = size.width > 0 && (still || from !== undefined)
  // 붙인 카드가 화면보다 긴 볼 곳(좁은 화면의 수치 카드 여섯)을 덮으면 밝힌 칸을 카드에 가리지 않는 쪽까지만
  const shown =
    place.side === "dock" && !listOpen
      ? clipHole(
          hole,
          place,
          size,
          tokenPx("--kui-k"),
          selector === undefined ? [] : controlsIn(findTargets(selector)),
          selector === undefined ? [] : columnsIn(findTargets(selector))
        )
      : hole
  // 이 단계의 자리를 적어 둠 — 다음 단계가 여기서 출발
  const spotTop = place.top
  const spotLeft = place.left
  useEffect(() => {
    if (measured)
      onSpot({
        hole,
        top: spotTop,
        left: spotLeft,
        width: size.width,
        height: size.height,
      })
  }, [measured, hole, spotTop, spotLeft, size.width, size.height, onSpot])

  if (example && step.kind === "step") {
    const ex = EXAMPLES[step.step.id]
    const text = exampleText[step.step.id]
    if (ex !== undefined && text !== undefined)
      return (
        <ExampleDialog
          example={ex}
          text={text}
          onClose={() => setExample(false)}
        />
      )
  }

  return createPortal(
    // data-react-aria-top-layer: 어두운 막 · 카드를 누른 것을 팝오버(React Aria)가 「바깥 누름」으로 보지 않음 — 밝힌 곳의 기기 카드가 닫히지 않게
    <div
      ref={shadeRef}
      className="vso-tour"
      data-part="tour"
      data-react-aria-top-layer=""
      // 카드 · 막을 눌러도 밝힌 곳의 비모달 팝오버(기기 카드)가 닫히지 않게 — kriedombu-ui Popover의 바깥 누름은 [data-trigger] 안을 건너뜀(overlay/Popover.js).
      // 카드의 「이 단계 준비」 · 「단계 목록」을 누르면 기기 카드가 닫히고 밝힌 칸이 남던 것(사용자 「5단계에서 회의실 조명 팝업이 갑자기 닫혔어」 · D-094). 패키지 고침은 요청 장부 K-32
      data-trigger=""
      data-tour-step={step.kind === "step" ? step.step.id : step.kind}
      data-side={place.side}
      // 붙인 카드는 짚은 곳에서 연 목록이 열린 동안 비켜남(감춤 — 목록을 고르면 닫히고 카드가 돌아옴 · N-3)
      data-yield={listOpen && place.side === "dock" ? "true" : undefined}
      data-moving={moving ? "true" : undefined}
      data-still={still ? "true" : "false"}
      data-missing={missing ? "true" : undefined}
    >
      <Shade hole={shown} view={view} />
      <div
        ref={cardRef}
        className="vso-tour-card"
        role="dialog"
        aria-modal="false"
        aria-label={cardName(step, role)}
        tabIndex={-1}
        data-part="tour-card"
        data-measured={measured ? "true" : "false"}
        style={{ top: place.top, left: place.left }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return
          e.stopPropagation()
          onClose()
        }}
      >
        {step.kind === "intro" ? (
          <Intro
            titleRef={titleRef}
            role={role}
            rows={scenarioRows(role, steps, seen)}
            onPick={onGo}
            onStart={() => onGo(index + 1)}
            onClose={() => onClose()}
            onHideToday={() => onClose(true)}
          />
        ) : step.kind === "pointer" ? (
          <PointerCard titleRef={titleRef} onClose={() => onClose()} />
        ) : (
          <StepCard
            step={step}
            role={role}
            titleRef={titleRef}
            missing={missing}
            last={last}
            onPrev={() => onGo(index - 1)}
            onNext={() => (last ? onClose() : onGo(index + 1))}
            onRetry={() => {
              goTo(hrefOf(step))
              // 누른 단추가 사라지므로(찾음) 초점을 카드로 — body로 빠지면 Esc가 카드에 닿지 않음
              focusCard()
            }}
            onList={() => onGo(0)}
            prepare={
              prepare !== undefined && hasPrep(step.step.id)
                ? () => prepare(step.step.id)
                : undefined
            }
            onExample={() => setExample(true)}
            onClose={() => onClose()}
            compact={compact}
          />
        )}
      </div>
    </div>,
    document.body
  )
}

/**
 * 붙인 카드와 겹치는 밝힌 칸을 카드 밖 네 쪽(위 · 아래 · 왼쪽 · 오른쪽) 가운데 남는 넓이가 가장 큰 쪽으로 자름 — 남는 곳이 없으면 그대로.
 * 앞 판은 위아래로만 잘라, 옆으로 조금 겹친 카드에도 짚은 단추 윗부분이 잘렸다(D-094 시험 K1 · A1)
 */
function clipHole(
  hole: Box | undefined,
  place: { readonly top: number; readonly left: number },
  card: { readonly width: number; readonly height: number },
  gap: number,
  controls: readonly DOMRect[],
  columns: readonly DOMRect[]
): Box | undefined {
  if (hole === undefined) return undefined
  const cardTop = place.top
  const cardBottom = place.top + card.height
  const cardLeft = place.left
  const cardRight = place.left + card.width
  const bottom = hole.top + hole.height
  const right = hole.left + hole.width
  if (
    bottom <= cardTop ||
    hole.top >= cardBottom ||
    right <= cardLeft ||
    hole.left >= cardRight
  )
    return hole
  const above = cardTop - gap - hole.top
  const below = bottom - (cardBottom + gap)
  const before = cardLeft - gap - hole.left
  const after = right - (cardRight + gap)
  const options: Box[] = [
    ...(above > 0 ? [{ ...hole, height: above }] : []),
    ...(below > 0 ? [{ ...hole, top: cardBottom + gap, height: below }] : []),
    ...(before > 0 ? [{ ...hole, width: before }] : []),
    ...(after > 0 ? [{ ...hole, left: cardRight + gap, width: after }] : []),
  ]
  // 남는 쪽 안에 든 누를 것(단추 · 링크 · 스위치)이 많은 쪽 — 같으면 넓은 쪽. 넓이만 보던 앞 판은 0.26% 차이로 왼쪽을 남겨
  // 일반 사용자 「도면 제어」에서 예약한 방(회의실 B) 쪽을 잘랐다(D-094 후속 R-5)
  const holds = (o: Box, r: DOMRect) => {
    const x = r.left + r.width / 2
    const y = r.top + r.height / 2
    return (
      x >= o.left &&
      x <= o.left + o.width &&
      y >= o.top &&
      y <= o.top + o.height
    )
  }
  // 표 · 시간표는 줄은 잘라도 열은 자르지 않는다 — 밝힌 칸 안의 열 머리를 모두 남기는 쪽 가운데서만 고름.
  // 누를 것만 세면 줄마다 링크가 있는 제어 기록 표에서 왼쪽을 남겨 「결과」 열이 잘렸다(D-094 후속 R-7)
  const heads = columns.filter((r) => holds(hole, r))
  const whole = options.filter((o) => heads.every((r) => holds(o, r)))
  const pool = whole.length > 0 ? whole : options
  const scored = pool.map((o) => ({
    o,
    n: controls.filter((r) => holds(o, r)).length,
  }))
  return (
    scored.reduce<{ o: Box; n: number } | undefined>(
      (best, c) =>
        best === undefined ||
        c.n > best.n ||
        (c.n === best.n &&
          c.o.width * c.o.height > best.o.width * best.o.height)
          ? c
          : best,
      undefined
    )?.o ?? hole
  )
}

/** 짚은 곳 안의 표 열 머리 자리 — 붙인 카드가 밝힌 칸을 자를 때 열을 자르지 않게 */
function columnsIn(els: readonly Element[]): readonly DOMRect[] {
  return els.flatMap((el) =>
    [...el.querySelectorAll('th, [role="columnheader"]')]
      .map((c) => c.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
  )
}

/** 짚은 곳 안의 누를 것 자리 — 붙인 카드가 밝힌 칸을 자를 때 남길 쪽을 고르는 데 씀 */
function controlsIn(els: readonly Element[]): readonly DOMRect[] {
  return els.flatMap((el) =>
    [
      ...el.querySelectorAll(
        'button, a[href], input, select, textarea, [role="button"], [role="switch"], [role="link"], [role="tab"]'
      ),
    ]
      .map((c) => c.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
  )
}

/** 어두운 막을 눌러도 초점이 옮겨 가지 않음(밝힌 곳의 팝오버는 초점이 밖으로 나가면 닫힘) */
const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault()

/** 어둡게 덮는 네 조각(밝힌 칸 둘레) + 밝힌 칸 테두리 — 짚을 곳이 없으면 한 장 */
function Shade({
  hole,
  view,
}: {
  readonly hole: Box | undefined
  readonly view: { readonly width: number; readonly height: number }
}) {
  if (hole === undefined)
    return (
      <div
        className="vso-tour-shade"
        data-part="tour-shade"
        onMouseDown={keepFocus}
        style={{ inset: 0 }}
      />
    )
  const bottom = hole.top + hole.height
  const right = hole.left + hole.width
  return (
    <>
      <div
        className="vso-tour-shade"
        data-part="tour-shade"
        onMouseDown={keepFocus}
        style={{ top: 0, left: 0, width: view.width, height: hole.top }}
      />
      <div
        className="vso-tour-shade"
        data-part="tour-shade"
        onMouseDown={keepFocus}
        style={{
          top: bottom,
          left: 0,
          width: view.width,
          height: view.height - bottom,
        }}
      />
      <div
        className="vso-tour-shade"
        data-part="tour-shade"
        onMouseDown={keepFocus}
        style={{
          top: hole.top,
          left: 0,
          width: hole.left,
          height: hole.height,
        }}
      />
      <div
        className="vso-tour-shade"
        data-part="tour-shade"
        onMouseDown={keepFocus}
        style={{
          top: hole.top,
          left: right,
          width: view.width - right,
          height: hole.height,
        }}
      />
      <div
        className="vso-tour-ring"
        data-part="tour-hole"
        style={{
          top: hole.top,
          left: hole.left,
          width: hole.width,
          height: hole.height,
        }}
      />
    </>
  )
}

/** 카드 이름(낭독기가 초점을 받을 때 읽음) — 단계 제목 */
function cardName(step: TourStep, role: Role): string {
  if (step.kind === "intro") return s.sharedDemo.title
  if (step.kind === "pointer") return tt.pointerTitle
  return stepText(role, step.step.id).text
}

type ScenarioRow = {
  readonly id: ScenarioId
  readonly label: string
  /** 그 시나리오 첫 단계의 차례(steps 안) */
  readonly index: number
  /** 그 시나리오 단계를 모두 봄 */
  readonly done: boolean
  /** 그 시나리오 단계 수 */
  readonly count: number
}

/** 첫 안내의 시나리오 줄 — 누르면 첫 단계로 · 단계를 모두 봤으면 체크 */
function scenarioRows(
  role: Role,
  steps: readonly TourStep[],
  seen: ReadonlySet<StepId>
): readonly ScenarioRow[] {
  return scenariosFor(role).map((sc) => ({
    id: sc.id,
    label: scenarioLabel(role, sc.id),
    index: steps.findIndex((st) => st.kind === "step" && st.scenario === sc.id),
    done: sc.steps.every((st) => seen.has(st.id)),
    count: sc.steps.length,
  }))
}

function CloseButton({ onClose }: { readonly onClose: () => void }) {
  return (
    <Button variant="ghost" onPress={onClose} data-part="tour-close">
      {tt.close}
    </Button>
  )
}

/** 닫은 뒤 한 장 — 「데모 안내」 단추 자리(밝힘 · 그대로 눌러 다시 엶) */
function PointerCard({
  titleRef,
  onClose,
}: {
  readonly titleRef: Ref<HTMLHeadingElement>
  readonly onClose: () => void
}) {
  return (
    <Panel title={tt.pointerTitle} headingLevel={2} titleRef={titleRef}>
      <Stack gap="tight">
        <Prose>
          <p>{tt.pointerText}</p>
        </Prose>
        <ButtonGroup align="end">
          <Button
            variant="primary"
            onPress={onClose}
            data-part="tour-pointer-ok"
          >
            {tt.pointerOk}
          </Button>
        </ButtonGroup>
      </Stack>
    </Panel>
  )
}

function Intro({
  titleRef,
  rows,
  onPick,
  onStart,
  onClose,
  onHideToday,
}: {
  readonly titleRef: Ref<HTMLHeadingElement>
  readonly role: Role
  readonly rows: readonly ScenarioRow[]
  readonly onPick: (index: number) => void
  readonly onStart: () => void
  readonly onClose: () => void
  readonly onHideToday: () => void
}) {
  return (
    <Panel
      title={s.sharedDemo.title}
      headingLevel={2}
      titleRef={titleRef}
      description={tt.introLead}
    >
      <Stack gap="tight">
        <Prose>
          <p>{s.sharedDemo.text}</p>
        </Prose>
        {/* 시나리오 줄 — 줄 전체가 그 시나리오 첫 단계로 가는 링크 · 이름 뒤 화살표(사용자 2026-12-25 「단계를 클릭할 수 있다는게 직관적이지 않아 … 버튼 길이도 제각각」 · D-095).
            패키지 List(패널 안 flush) · ListRow(href — 행 전체 링크) · 이름 앞은 본 것 체크 · 안 본 것 점. 앱 안 누름은 여기서 받아 주소 이동 없이 그 단계로 */}
        <div
          data-part="tour-scenarios"
          onClickCapture={(e) => {
            if (
              e.button !== 0 ||
              e.metaKey ||
              e.ctrlKey ||
              e.shiftKey ||
              e.altKey
            )
              return
            const li = (e.target as Element).closest("[data-scenario]")
            const r = rows.find(
              (x) => x.id === li?.getAttribute("data-scenario")
            )
            if (r === undefined) return
            e.preventDefault()
            e.stopPropagation()
            onPick(r.index)
          }}
        >
          <Prose>
            <p>{tt.pickHint}</p>
          </Prose>
          <List label={tt.pickLabel} variant="flush" isOrdered>
            {rows.map((r) => (
              <ListRow
                key={r.id}
                href={scenarioHref(r.id)}
                badge={
                  r.done ? (
                    <StatusIcon kind="success" size={16} />
                  ) : (
                    <span className="vso-tour-disc" aria-hidden="true" />
                  )
                }
                title={
                  <>
                    {r.label}{" "}
                    <ChevronRight
                      className="vso-tour-chevron"
                      size={16}
                      aria-hidden="true"
                    />
                  </>
                }
                description={`${tt.stepCount(r.count)} · ${r.done ? tt.seen : tt.unseen}`}
                data-part="tour-scenario"
                data-scenario={r.id}
                data-done={r.done ? "true" : "false"}
              />
            ))}
          </List>
        </div>
        <Prose>
          <p>{g.reset}</p>
        </Prose>
        {/* 「오늘 하루 보지 않기」는 한쪽 끝에 떼어 두고(국내 팝업 관례 — 닫기와 반대 끝) 나중에 · 둘러보기 시작은 끝에 한 묶음(패키지 다이얼로그 바닥 — 취소 먼저 · primary 끝) · D-093 */}
        <Row justify="between" align="center" data-part="tour-intro-actions">
          <Button
            variant="ghost"
            onPress={onHideToday}
            data-part="tour-hide-today"
          >
            {tt.hideToday}
          </Button>
          <ButtonGroup align="end">
            <Button variant="outline" onPress={onClose} data-part="tour-close">
              {tt.skip}
            </Button>
            <Button variant="primary" onPress={onStart} data-part="tour-start">
              {tt.start}
            </Button>
          </ButtonGroup>
        </Row>
      </Stack>
    </Panel>
  )
}

function StepCard({
  step,
  role,
  titleRef,
  missing,
  last,
  onPrev,
  onNext,
  onRetry,
  onList,
  prepare,
  onExample,
  onClose,
  compact,
}: {
  readonly step: Extract<TourStep, { kind: "step" }>
  readonly role: Role
  readonly titleRef: Ref<HTMLHeadingElement>
  readonly missing: false | "away" | "lost"
  readonly last: boolean
  readonly onPrev: () => void
  readonly onNext: () => void
  readonly onRetry: () => void
  readonly onList: () => void
  /** 이 단계 준비(prep.ts) — 없으면 단추 없음 */
  readonly prepare: (() => Promise<void>) | undefined
  readonly onExample: () => void
  readonly onClose: () => void
  /** 짚은 곳에서 연 팝오버가 붙인 카드 자리와 겹침 — 단추 줄만(R-9) */
  readonly compact: boolean
}) {
  const text = stepText(role, step.step.id)
  const id = step.step.id
  const [prep, setPrep] = useState<"idle" | "busy" | "done" | "failed">("idle")
  const runPrep = () => {
    if (prepare === undefined) return
    setPrep("busy")
    prepare().then(
      () => setPrep("done"),
      () => setPrep("failed")
    )
  }
  const prepText = hasPrep(id) ? tt.prep.what[id] : undefined
  const target = step.step.target
  // 다음 앱 — 같은 역할로 바로 들어가 그 앱 둘러보기 첫 단계부터(키오스크는 체험 단말 — D-095)
  const external =
    target.kind === "admin"
      ? {
          href: `${adminUrl}/?demo=${role === "user" ? "admin" : role}&${TOUR_PARAM}=1`,
          label: tt.openAdmin,
        }
      : target.kind === "kiosk"
        ? {
            href: `${kioskUrl}/?demo=trial&${TOUR_PARAM}=1`,
            label: tt.openKiosk,
          }
        : undefined
  const hasExample =
    EXAMPLES[step.step.id] !== undefined &&
    exampleText[step.step.id] !== undefined
  // 짚은 곳에서 연 팝오버(기기 카드)가 붙인 카드 자리와 겹치면 단추 줄만 — 줄인 만큼 밝힌 칸이 내려와 팝오버 안 스위치를 누를 수 있다.
  // 감추면 「다음」 · 「그만 보기」를 누를 수 없어(R-6) 단추 줄은 남긴다(D-094 후속 R-9)
  const moves = (
    <ButtonGroup align="end">
      <CloseButton onClose={onClose} />
      <Button variant="outline" onPress={onPrev} data-part="tour-prev">
        {tt.prev}
      </Button>
      {/* 이어 보기가 있는 단계는 그 단추가 주된 일 — 다음 · 마치기는 테두리(채운 단추 하나) */}
      <Button
        variant={external === undefined ? "primary" : "outline"}
        onPress={onNext}
        data-part="tour-next"
      >
        {last ? tt.done : tt.next}
      </Button>
    </ButtonGroup>
  )
  if (compact) return <Panel aria-label={text.text}>{moves}</Panel>
  // 「시나리오 목록」은 이 단계의 할 일(준비 · 예시 · 이어 보기)과 떼어 패널 머리 자리 — 좁은 카드(480 미만)에서는 시나리오 이름 · 단계 번호 바로 아래 줄(D-095).
  // 아래 단추 줄 끝에 두면 넓은 화면에서도 카드 폭(400)을 넘어 두 줄로 접혔다
  const listButton = (
    <Button
      variant="ghost"
      onPress={onList}
      startIcon={<ChevronLeft size={16} aria-hidden="true" />}
      data-part="tour-list"
    >
      {tt.list}
    </Button>
  )
  const footer = moves
  return (
    <Panel
      title={text.text}
      headingLevel={2}
      titleRef={titleRef}
      description={`${scenarioLabel(role, step.scenario)} · ${tt.count(step.n, step.total)}`}
      actions={listButton}
    >
      <Stack gap="tight">
        <Prose>
          <p>{text.check}</p>
          {missing && (
            <p data-part="tour-missing" data-why={missing}>
              {missing === "away" ? tt.away : tt.missing}
            </p>
          )}
          {prepare !== undefined && prepText !== undefined && (
            <p data-part="tour-prep-what">{prepText}</p>
          )}
          <p role="status" data-part="tour-prep-status">
            {prep === "done"
              ? tt.prep.done
              : prep === "failed"
                ? tt.prep.failed
                : ""}
          </p>
        </Prose>
        {external !== undefined && (
          <ButtonLink
            href={external.href}
            target="_blank"
            variant="primary"
            data-part="tour-external"
          >
            {external.label}
          </ButtonLink>
        )}
        {(prepare !== undefined || missing || hasExample) && (
          <ButtonGroup align="start">
            {prepare !== undefined && (
              <Button
                variant="outline"
                onPress={runPrep}
                isPending={prep === "busy"}
                data-part="tour-prep"
              >
                {tt.prep.label}
              </Button>
            )}
            {missing && (
              <Button
                variant="outline"
                onPress={onRetry}
                data-part="tour-retry"
              >
                {missing === "away" ? tt.goBack : tt.goThere}
              </Button>
            )}
            {hasExample && (
              <Button
                variant="outline"
                onPress={onExample}
                data-part="guide-example-open"
              >
                {g.example.open}
              </Button>
            )}
          </ButtonGroup>
        )}
        {footer}
      </Stack>
    </Panel>
  )
}
