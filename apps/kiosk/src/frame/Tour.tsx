// 키오스크 데모 안내 둘러보기(스포트라이트 투어 — 사용자 2026-12-25 「키오스크 데모 안내는 이전처럼 사이드바네. 입주자 웹처럼 팝업형식으로 단계별이 좋지 않을까?」 · D-094)
// 관리자 웹 shell/Tour.tsx를 옮김(앱끼리 가져다 쓰지 않는다 · 투어 부품은 요청 장부 K-28) — 다른 점:
// - 앱 안 이동이 없다(단말 화면 하나) · 역할이 없다 — 단계는 단말 화면마다(문 앞 현황판 · 층 입구 안내 — guide.ts)
// - 저절로 여는 때는 들어간 첫 화면 한 번뿐(등록 · 체험 시작 직후 · 입주자 웹 안내의 「키오스크 열기」 ?tour=1 — guide-request.ts · D-093)이라 「오늘 하루 보지 않기」는 두지 않는다
// - 입주자 웹에서 해 볼 줄은 카드에 새 탭 링크(입주자 웹 회의실 예약)
// 같은 꼴: 어두운 막 네 조각 · 밝힌 칸 · 옆 카드 · 앞 자리에서 옮김 · 카드로 초점 · Esc · 「데모 안내」 단추 짚기는 처음 닫을 때 한 번 · 시나리오 줄(본 것 체크 · 안 본 것 점) ·
//   밝힌 곳에서 연 모달 대화상자(지금 예약 · 체크인 등)는 밝힌 칸을 그 대화상자로 · 비모달 팝오버는 함께 감쌈
import {
  Button,
  ButtonGroup,
  ButtonLink,
  List,
  ListRow,
  Panel,
  Prose,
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
import { desktopDocUrl, hubUrl, mobileUrl, webUrl } from "../config.ts"
import { takeGuide } from "../guide-request.ts"
import { storesInDesktop } from "../terminal.ts"
import { messages } from "../messages.ts"
import {
  scenariosFor,
  type ScenarioId,
  type Screen,
  type StepId,
} from "./guide.ts"
import {
  TOUR_NARROW_PX,
  holeOf,
  placeCard,
  tourSelector,
  tourSteps,
  type Box,
  type TourStep,
} from "./tour.ts"

const g = messages.guide
const tt = messages.tour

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

// 짚기 한 번 · 본 단계는 메모리에만(페이지가 떠 있는 동안) — 키오스크 저장소에는 갱신 자격 하나만 둔다(KI-23 · docs/키오스크-자격.md)
let pointerDone = false
const seenByScreen = new Map<Screen, ReadonlySet<StepId>>()

function pointerShown(): boolean {
  return pointerDone
}

function markPointer(): void {
  pointerDone = true
}

function readSeen(screen: Screen): ReadonlySet<StepId> {
  return seenByScreen.get(screen) ?? new Set()
}

function writeSeen(screen: Screen, ids: ReadonlySet<StepId>) {
  seenByScreen.set(screen, ids)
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
const MODAL_SHELL =
  '[data-slot="modal-container"],[data-slot="modal-backdrop"],[data-slot="drawer-backdrop"],[aria-modal="true"]'

/**
 * 밝힐 상자 — 짚은 요소 + 그 안 단추가 연 목록(aria-controls — Select 목록은 본문 끝 팝오버에 따로 그려짐) + 밝힌 곳에서 연 비모달 팝오버.
 * 모달 대화상자(등록 코드 발급 · 초기화 확인 등)가 열려 있으면 그 대화상자만 — 뒤 화면은 그동안 누를 수 없다(D-094)
 */
function targetBox(els: readonly HTMLElement[]): Box {
  const inTour = (d: Element) => d.closest('[data-part="tour"]') !== null
  // 알림(toast — HeroUI role=alertdialog)은 팝오버가 아니다 — 밝힌 칸이 알림까지 늘던 것(D-094 후속 R-2)
  const toast = (d: Element) =>
    d.closest('[data-slot="toast"],[data-slot="toast-region"]') !== null
  const dialogs = [
    ...document.querySelectorAll<HTMLElement>(
      '[role="dialog"],[role="alertdialog"]'
    ),
  ].filter(
    (d) =>
      visible(d) &&
      !inTour(d) &&
      !toast(d) &&
      !els.some((el) => el.contains(d) || d.contains(el))
  )
  const modal = dialogs.filter((d) => d.closest(MODAL_SHELL) !== null).at(-1)
  const rects: DOMRect[] = []
  // 다 잘려 보이지 않는 것만 짚었으면(스크롤하기 전) 자르지 않은 상자로 — 짚을 곳을 화면 안으로 옮길 자리를 잃지 않게
  const whole: DOMRect[] = []
  const push = (x: Element) => {
    whole.push(x.getBoundingClientRect())
    const r = clippedRect(x)
    if (r !== undefined) rects.push(r)
  }
  const add = (box: Element) => {
    push(box)
    for (const trigger of box.querySelectorAll<HTMLElement>(
      '[aria-expanded="true"][aria-controls]'
    )) {
      const id = trigger.getAttribute("aria-controls")
      const opened = id === null ? null : document.getElementById(id)
      if (opened === null || box.contains(opened)) continue
      if (visible(opened)) push(opened)
    }
  }
  if (modal !== undefined) add(modal)
  else {
    for (const el of els) add(el)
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

/** 보이는 요소 모두(한 단계에 여럿을 짚으면 함께 — 예: 상태 띠 + 방 이름) */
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
        d.closest('[data-slot="toast"],[data-slot="toast-region"]') === null &&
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
  screen,
  children,
}: {
  /** 단말 화면 — 화면마다 줄이 다름(guide.ts) */
  readonly screen: Screen
  readonly children: ReactNode
}) {
  const role = screen
  // 데스크톱 앱(Electron) 안이면 다른 앱으로 잇는 마지막 시나리오를 뺀다(D-095)
  const steps = useMemo(() => tourSteps(role, storesInDesktop()), [role])
  const [index, setIndex] = useState<number | undefined>(undefined)
  // 이 탭에서 본 단계(화면 종류마다)
  const [seen, setSeen] = useState<ReadonlySet<StepId>>(() => readSeen(screen))
  useEffect(() => setSeen(readSeen(screen)), [screen])
  // 닫은 뒤 「데모 안내」 단추 자리를 짚는 한 장
  const [pointer, setPointer] = useState(false)
  // 지금 단계의 자리(그림마다 Tour가 적음) · 다음 단계가 출발할 자리(단계를 옮길 때 읽음)
  const spot = useRef<Spot | undefined>(undefined)
  const [from, setFrom] = useState<Spot | undefined>(undefined)
  const go = useCallback(
    (i: number) => {
      const step = steps[i]
      if (step === undefined) return
      setFrom(spot.current)
      setPointer(false)
      setIndex(i)
      if (step.kind === "step")
        setSeen((prev) => {
          if (prev.has(step.step.id)) return prev
          const next = new Set(prev).add(step.step.id)
          writeSeen(screen, next)
          return next
        })
    },
    [steps, screen]
  )
  // 닫기(나중에 · 그만 보기 · 마치기 · Esc) → 처음 한 번만 닫은 카드 자리에서 「데모 안내」 단추 자리로(D-094)
  const close = useCallback(() => {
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
  // 들어간 첫 화면(등록 · 체험 시작 직후 · 입주자 웹 안내에서 옴)이면 한 번 저절로 엶(guide-request.ts · D-093)
  useEffect(() => {
    const at = takeGuide()
    if (at !== undefined) go(Math.min(at, steps.length - 1))
    // 처음 그릴 때 한 번(요청은 가져가며 지워짐)
  }, [])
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
          role={role}
          from={from}
          onSpot={onSpot}
          onGo={go}
          onClose={close}
          steps={steps}
          seen={seen}
        />
      )}
      {index === undefined && pointer && (
        <Tour
          key="pointer"
          step={{ kind: "pointer" }}
          index={-1}
          last
          role={role}
          from={from}
          onSpot={onSpot}
          onGo={go}
          onClose={closePointer}
          steps={steps}
          seen={seen}
        />
      )}
    </TourContext.Provider>
  )
}

function Tour({
  step,
  index,
  last,
  role,
  from,
  onSpot,
  onGo,
  onClose,
  steps,
  seen,
}: {
  readonly step: TourStep
  readonly index: number
  readonly last: boolean
  readonly role: Screen
  /** 앞 단계가 끝난 자리 — 없으면 처음 엶(제자리에서 나타남) */
  readonly from: Spot | undefined
  readonly onSpot: (s: Spot) => void
  readonly onGo: (i: number) => void
  readonly onClose: () => void
  readonly steps: readonly TourStep[]
  readonly seen: ReadonlySet<StepId>
}) {
  const reduced = useReducedMotion()
  const selector = tourSelector(step)
  const cardRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  // 초점은 카드로(제목에 두면 누를 수 없는 제목에 초점 고리 — D-094)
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
  const [missing, setMissing] = useState(false)
  // 짚은 곳에서 목록 상자를 열었는지 — 좁은 화면의 붙인 카드가 목록을 덮으면 고를 수 없다(D-094 후속 N-3)
  const [listOpen, setListOpen] = useState(false)
  // 짚은 곳에서 연 비모달 팝오버(기기 카드)가 원래 크기 카드 자리와 겹치는지 — 좁은 화면에서 카드를 단추 줄만으로 줄임(R-9)
  const [compact, setCompact] = useState(false)
  // 줄인 카드도 아래에서 팝오버와 겹치면 머리줄 띠 아래로 올림 — 아래로 열린 기기 카드 맨 아래 「닫기」가 깔리던 것(R-10)
  const [raise, setRaise] = useState(false)
  const compactRef = useRef(false)
  compactRef.current = compact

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
        const el = findTarget(selector)
        const lists = openedFrom(findTargets(selector)).length > 0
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
        const all = findTargets(selector)
        // 화면을 옮긴 뒤 도면이 표시 겹침을 재고 넓어지면(약 25ms 뒤) 예약한 방이 가로 밖으로 밀려나는데 짚은 곳 수는 그대로라 다시 옮기지 않았다(D-094 후속 R-8)
        const outX = !shiftedX && outsideX(all) !== undefined
        if (el !== undefined && (all.length !== revealed || outX)) {
          if (outX) shiftedX = true
          revealed = all.length
          foundAt = performance.now()
          reveal(all, cardRef.current?.offsetHeight ?? 0, !reduced)
        }
        // 대화상자 · 팝오버 안 스크롤 몸통에서 넘친 짚은 곳(펼친 칸)을 몸통 안으로
        keepInView(findTargets(selector), heights)
        // 볼 곳이 잠깐 사라져도(「다음」을 누르는 순간 기기 카드 팝오버가 바깥 누름으로 닫힘) 찾지 못함 판정 전까지는 밝힌 칸 · 카드 자리를 그대로 —
        // 누르는 사이 카드가 옮겨 가면 포인터를 뗀 곳이 단추 밖이라 누름이 취소된다(firefox에서 재현)
        const now = performance.now()
        if (el !== undefined) lostAt = undefined
        else if (lostAt === undefined) lostAt = now
        const lost =
          el === undefined && now - (lostAt ?? started) > MISSING_AFTER_MS
        const next =
          el === undefined
            ? lost
              ? undefined
              : prevHole
            : holeOf(
                targetBox(findTargets(selector)),
                tokenPx("--kui-space-2"),
                {
                  width: vw,
                  height: vh,
                }
              )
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
            now - started > MISSING_AFTER_MS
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
  }, [selector, reduced, focusCard])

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
    focusCard()
  }, [focusCard])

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

  return createPortal(
    // data-react-aria-top-layer: 어두운 막 · 카드를 누른 것을 팝오버(React Aria)가 「바깥 누름」으로 보지 않음 — 밝힌 곳의 기기 카드가 닫히지 않게
    <div
      ref={shadeRef}
      className="vso-tour"
      data-part="tour"
      data-react-aria-top-layer=""
      // 카드 · 막을 눌러도 밝힌 곳의 비모달 팝오버가 닫히지 않게 — kriedombu-ui Popover의 바깥 누름은 [data-trigger] 안을 건너뜀(overlay/Popover.js · 사용자 웹과 같음 · D-094 · 요청 장부 K-32)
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
        aria-label={cardName(step)}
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
            rows={scenarioRows(role, steps, seen)}
            onPick={onGo}
            onStart={() => onGo(index + 1)}
            onClose={() => onClose()}
          />
        ) : step.kind === "pointer" ? (
          <PointerCard titleRef={titleRef} onClose={() => onClose()} />
        ) : (
          <StepCard
            step={step}
            titleRef={titleRef}
            missing={missing}
            last={last}
            onPrev={() => onGo(index - 1)}
            onNext={() => (last ? onClose() : onGo(index + 1))}
            onList={() => onGo(0)}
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

function stepText(id: StepId) {
  return g.steps[id]
}

/** 카드 이름(낭독기가 초점을 받을 때 읽음) — 단계 제목 */
function cardName(step: TourStep): string {
  if (step.kind === "intro") return g.title
  if (step.kind === "pointer") return tt.pointerTitle
  return stepText(step.step.id).text
}

type ScenarioRow = {
  readonly id: ScenarioId
  readonly label: string
  readonly index: number
  readonly done: boolean
  readonly count: number
}

/** 첫 안내의 시나리오 줄 — 누르면 첫 단계로 · 단계를 모두 봤으면 체크 */
function scenarioRows(
  role: Screen,
  steps: readonly TourStep[],
  seen: ReadonlySet<StepId>
): readonly ScenarioRow[] {
  return scenariosFor(role, storesInDesktop()).map((sc) => ({
    id: sc.id,
    label: g.scenarios[sc.id],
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
}: {
  readonly titleRef: Ref<HTMLHeadingElement>
  readonly rows: readonly ScenarioRow[]
  readonly onPick: (index: number) => void
  readonly onStart: () => void
  readonly onClose: () => void
}) {
  return (
    <Panel
      title={g.title}
      headingLevel={2}
      titleRef={titleRef}
      description={tt.introLead}
    >
      <Stack gap="tight">
        <Prose>
          <p>{g.text}</p>
        </Prose>
        {/* 시나리오 줄 — 줄 전체를 누름 · 이름 뒤 화살표(입주자 웹과 같은 꼴 · D-095). 키오스크는 주소 이동이 없어 누름을 여기서 받아 그 단계로(href는 링크 꼴을 위한 자리 표시) */}
        <div
          data-part="tour-scenarios"
          onClickCapture={(e) => {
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
                href={`#${r.id}`}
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
        {/* 나중에 · 둘러보기 시작은 끝에 한 묶음(패키지 다이얼로그 바닥 — 취소 먼저 · primary 끝) · D-093 */}
        <ButtonGroup align="end" data-part="tour-intro-actions">
          <Button variant="outline" onPress={onClose} data-part="tour-close">
            {tt.skip}
          </Button>
          <Button variant="primary" onPress={onStart} data-part="tour-start">
            {tt.start}
          </Button>
        </ButtonGroup>
      </Stack>
    </Panel>
  )
}

function StepCard({
  step,
  titleRef,
  missing,
  last,
  onPrev,
  onNext,
  onList,
  onClose,
  compact,
}: {
  readonly step: Extract<TourStep, { kind: "step" }>
  readonly titleRef: Ref<HTMLHeadingElement>
  readonly missing: boolean
  readonly last: boolean
  readonly onPrev: () => void
  readonly onNext: () => void
  readonly onList: () => void
  readonly onClose: () => void
  /** 짚은 곳에서 연 팝오버가 붙인 카드 자리와 겹침 — 단추 줄만(R-9) */
  readonly compact: boolean
}) {
  const text = stepText(step.step.id)
  const webPath = step.step.webPath
  const next = step.step.next
  // 다른 앱 링크(새 탭) — 입주자 웹 예약은 관리자로 바로 들어가 예약 단계부터(D-095).
  // 마지막 고르기는 셋(휴대폰 화면 — 관리자로 첫 단계부터 · 모바일 앱 — 허브 모바일 칸 · 데스크톱 — 문서 빠른 시작 · D-096).
  // 데스크톱 앱(Electron) 안에서는 새 탭이 열리지 않아 두지 않는다
  const inDesktop = storesInDesktop()
  const choices =
    !inDesktop && next === "choose"
      ? [
          {
            id: "mobile-web",
            href: `${mobileUrl}/?demo=admin&tour=1`,
            label: tt.openMobileWeb,
          },
          {
            id: "mobile-app",
            href: `${hubUrl}/#mobile`,
            label: tt.openMobileApp,
          },
          { id: "desktop", href: desktopDocUrl, label: tt.openDesktop },
        ]
      : []
  const external =
    !inDesktop && webPath !== undefined
      ? { href: `${webUrl}${webPath}?demo=admin&tour=flow`, label: tt.openWeb }
      : undefined
  // 고르기가 주된 일인 단계는 첫 길(휴대폰 화면)을 채우고 다음 · 마치기는 테두리(채운 단추 하나)
  const lead = choices.length > 0
  // 짚은 곳에서 연 팝오버(기기 카드)가 붙인 카드 자리와 겹치면 단추 줄만 — 줄인 만큼 밝힌 칸이 내려와 팝오버 안 스위치를 누를 수 있다.
  // 감추면 「다음」 · 「그만 보기」를 누를 수 없어(R-6) 단추 줄은 남긴다(D-094 후속 R-9)
  const moves = (
    <ButtonGroup align="end">
      <CloseButton onClose={onClose} />
      <Button variant="outline" onPress={onPrev} data-part="tour-prev">
        {tt.prev}
      </Button>
      <Button
        variant={lead ? "outline" : "primary"}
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
      description={`${g.scenarios[step.scenario]} · ${tt.count(step.n, step.total)}`}
      actions={listButton}
    >
      <Stack gap="tight">
        <Prose>
          <p>{text.check}</p>
          {missing && <p data-part="tour-missing">{tt.missing}</p>}
        </Prose>
        {external !== undefined && (
          <ButtonLink
            href={external.href}
            target="_blank"
            variant="outline"
            data-part="tour-external"
          >
            {external.label}
          </ButtonLink>
        )}
        {choices.length > 0 && (
          <div
            role="group"
            aria-label={tt.chooseLabel}
            data-part="tour-choices"
          >
            <Stack gap="tight">
              {choices.map((c, i) => (
                <ButtonLink
                  key={c.id}
                  href={c.href}
                  target="_blank"
                  variant={i === 0 ? "primary" : "outline"}
                  fullWidth
                  data-part="tour-external"
                  data-choice={c.id}
                >
                  {c.label}
                </ButtonLink>
              ))}
            </Stack>
          </div>
        )}
        {footer}
      </Stack>
    </Panel>
  )
}
