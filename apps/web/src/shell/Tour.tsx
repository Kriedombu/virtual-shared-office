// 데모 안내 둘러보기(스포트라이트 투어 — 사용자 2026-12-23 「데모 안내 누르면 오버레이가 뜨고 봐야하는 곳은 오버레이가 비어있고 옆에 설명이 뜨면」 · D-077)
// 레퍼런스: Atlassian Spotlight(어둡게 덮고 볼 곳만 밝힘 · 건너뛰기 · 닫기) · Adobe Spectrum Coach mark(단계 수 · 이전 · 다음 이름) ·
//   eBay Tourtip(닫기 단추 · 사람이 닫을 때까지 남음) · 접근성: 단계가 바뀌면 설명 카드 제목으로 초점 · 비모달 대화상자 · Esc로 닫음
// - 화면 사이를 오가므로 셸(Shell)에 하나 — 페이지가 바뀌어도 이어진다. 시작은 페이지 머리 「데모 안내」 단추 · W-1 첫 방문에 저절로 한 번
// - 단계를 옮길 때(이전 · 다음 · 그 화면으로 가기)만 앱 안 이동 — 밝힌 곳 안에서 사람이 옮긴 화면은 끌어오지 않는다
// - 어두운 곳은 누름을 막고(네 조각), 밝힌 곳은 그대로 눌러 볼 수 있다. 짚을 곳이 화면에 없으면 가운데 카드 + 「그 화면으로 가기」
// - 겹침 순서는 HeroUI 오버레이 층 + 1(기기 카드 팝오버 위) — 예시 대화상자(모달)를 여는 동안은 투어를 내린다
// - 색 · 여백은 토큰(app.css `.vso-tour-*`) · 카드는 kriedombu-ui Panel · 단추 — 투어 부품이 없어 요청 장부 K-28
import {
  BulletList,
  Button,
  ButtonGroup,
  Panel,
  Prose,
  Stack,
  TextLink,
  useReducedMotion,
} from "kriedombu-ui"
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
import { adminUrl, kioskUrl } from "../config.ts"
import { messages } from "../messages.ts"
import { navigate } from "../router.ts"
import { AccountContext } from "./account.ts"
import { ExampleDialog, type ExampleText } from "./ExampleDialog.tsx"
import { EXAMPLES, SCENARIOS, canTry, type StepId } from "./guide.ts"
import {
  TOUR_NARROW_PX,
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

/** 짚을 곳이 이 시간 안에 나타나지 않으면 「찾지 못함」 — 화면이 처음 그려지는 시간(로딩 Skeleton) 몫 */
const MISSING_AFTER_MS = 4000

/** 볼 곳이 자리 잡은 뒤 이만큼은 카드 제목의 초점을 지킴 — 단계를 옮기며 연 팝오버가 초점을 가져가는 몫 */
const FOCUS_HOLD_MS = 600

/** 저장 키 — 값 "collapsed"면 W-1 첫 방문에도 저절로 열지 않는다(앞 Drawer · 카드의 키 · 값 그대로 — 이미 닫아 본 브라우저는 다시 열리지 않음) */
export const DEMO_CARD_KEY = "vso-web-demo-card"

export function readClosed(): boolean {
  try {
    return localStorage.getItem(DEMO_CARD_KEY) === "collapsed"
  } catch {
    return false
  }
}

function writeClosed(): void {
  try {
    localStorage.setItem(DEMO_CARD_KEY, "collapsed")
  } catch {
    // 저장이 막힌 브라우저 — 이 화면에 있는 동안만 닫힘
  }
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

/** 보이는 첫 요소(좁은 폭 · 넓은 폭에 같은 표지가 둘일 때) */
function findTarget(selector: string): HTMLElement | undefined {
  for (const el of document.querySelectorAll<HTMLElement>(selector)) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return undefined
}

/**
 * 짚은 곳을 화면 안으로 — 이미 다 보이면 움직이지 않는다(기기 카드 같은 비모달 팝오버는 스크롤하면 닫힘).
 * 좁은 화면은 아래에 붙은 카드 위로(위쪽에), 넓으면 가운데
 */
function reveal(el: HTMLElement, cardHeight: number, smooth: boolean): void {
  const narrow = innerWidth < TOUR_NARROW_PX
  const r = el.getBoundingClientRect()
  const bottom = narrow ? innerHeight - cardHeight : innerHeight
  if (r.top >= 0 && r.bottom <= bottom) return
  el.scrollIntoView({
    block: narrow ? "start" : "center",
    inline: "nearest",
    behavior: smooth ? "smooth" : "auto",
  })
}

const same = (a: Box | undefined, b: Box | undefined) =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    Math.round(a.top) === Math.round(b.top) &&
    Math.round(a.left) === Math.round(b.left) &&
    Math.round(a.width) === Math.round(b.width) &&
    Math.round(a.height) === Math.round(b.height))

export function TourProvider({ children }: { readonly children: ReactNode }) {
  const steps = useMemo(() => tourSteps(), [])
  const [index, setIndex] = useState<number | undefined>(undefined)
  const go = useCallback(
    (i: number) => {
      const step = steps[i]
      if (step === undefined) return
      goTo(hrefOf(step))
      setIndex(i)
    },
    [steps]
  )
  const close = useCallback(() => {
    setIndex(undefined)
    writeClosed()
  }, [])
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
          onGo={go}
          onClose={close}
        />
      )}
    </TourContext.Provider>
  )
}

function Tour({
  step,
  index,
  last,
  onGo,
  onClose,
}: {
  readonly step: TourStep
  readonly index: number
  readonly last: boolean
  readonly onGo: (i: number) => void
  readonly onClose: () => void
}) {
  const reduced = useReducedMotion()
  const selector = tourSelector(step)
  const cardRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [hole, setHole] = useState<Box | undefined>(undefined)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [view, setView] = useState({ width: innerWidth, height: innerHeight })
  const [missing, setMissing] = useState(false)
  const [example, setExample] = useState(false)

  // 짚을 곳 · 카드 크기를 그림마다 잼(스크롤 · 크기 바뀜 · 늦게 그려지는 화면 · 열리고 닫히는 카드를 한 고리로)
  useEffect(() => {
    let frame = 0
    let revealed = false
    const started = performance.now()
    let foundAt: number | undefined
    let lostAt: number | undefined
    let prevHole: Box | undefined
    // 초점 지키기 — 단계를 옮기며 화면이 바뀌어 초점이 body로 빠지면, 볼 곳이 자리 잡을 때까지는 카드 제목으로 되돌림.
    // 다른 요소(기기 카드 팝오버)가 가져간 초점은 빼앗지 않음 — 비모달 팝오버는 초점이 밖으로 나가면 닫힌다(React Aria · firefox에서 재현).
    // 사람이 누르거나 키를 치면 바로 그만(밝힌 곳을 눌러 해 보는 동안 초점을 뺏지 않음)
    let holdFocus = true
    const release = () => {
      holdFocus = false
    }
    addEventListener("pointerdown", release, true)
    addEventListener("keydown", release, true)
    const tick = () => {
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
        if (el !== undefined && !revealed) {
          revealed = true
          foundAt = performance.now()
          reveal(el, cardRef.current?.offsetHeight ?? 0, !reduced)
        }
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
            : holeOf(el.getBoundingClientRect(), tokenPx("--kui-space-2"), {
                width: vw,
                height: vh,
              })
        if (!same(prevHole, next)) {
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
        const title = titleRef.current
        if (
          title !== null &&
          (document.activeElement === null ||
            document.activeElement === document.body)
        )
          title.focus({ preventScroll: true })
        const settledAt = selector === undefined ? started : foundAt
        if (
          settledAt !== undefined &&
          performance.now() - settledAt > FOCUS_HOLD_MS
        )
          holdFocus = false
      }
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener("pointerdown", release, true)
      removeEventListener("keydown", release, true)
    }
  }, [selector, reduced])

  // 단계가 바뀌면 설명 카드 제목으로 초점(낭독기가 새 단계를 읽음)
  useEffect(() => {
    if (!example) titleRef.current?.focus({ preventScroll: true })
  }, [example])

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

  const place = placeCard({
    hole,
    card: size,
    view,
    gap: tokenPx("--kui-k"),
    margin: tokenPx("--kui-gut"),
  })
  // 그리기 전 첫 그림(카드 크기를 모름)은 감춤 — 왼쪽 위에서 튀어 오지 않게
  const measured = size.width > 0
  // 붙인 카드가 화면보다 긴 볼 곳(좁은 화면의 수치 카드 여섯)을 덮으면 밝힌 칸을 카드에 가리지 않는 쪽까지만
  const shown =
    place.side === "dock"
      ? clipHole(hole, place, size, tokenPx("--kui-k"))
      : hole

  return createPortal(
    <div
      className="vso-tour"
      data-part="tour"
      data-tour-step={step.kind === "intro" ? "intro" : step.step.id}
      data-side={place.side}
      data-missing={missing ? "true" : undefined}
    >
      <Shade hole={shown} view={view} />
      <div
        ref={cardRef}
        className="vso-tour-card"
        role="dialog"
        aria-modal="false"
        aria-label={s.sharedDemo.title}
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
            onStart={() => onGo(index + 1)}
            onClose={onClose}
          />
        ) : (
          <StepCard
            step={step}
            titleRef={titleRef}
            missing={missing}
            last={last}
            onPrev={() => onGo(index - 1)}
            onNext={() => (last ? onClose() : onGo(index + 1))}
            onRetry={() => {
              goTo(hrefOf(step))
              // 누른 단추가 사라지므로(찾음) 초점을 카드 제목으로 — body로 빠지면 Esc가 카드에 닿지 않음
              titleRef.current?.focus({ preventScroll: true })
            }}
            onExample={() => setExample(true)}
            onClose={onClose}
          />
        )}
      </div>
    </div>,
    document.body
  )
}

/** 붙인 카드(위 · 아래)와 겹치는 밝힌 칸을 카드 반대쪽으로 자름 — 남는 곳이 없으면 그대로 */
function clipHole(
  hole: Box | undefined,
  place: { readonly top: number },
  card: { readonly height: number },
  gap: number
): Box | undefined {
  if (hole === undefined) return undefined
  const cardTop = place.top
  const cardBottom = place.top + card.height
  const bottom = hole.top + hole.height
  if (bottom <= cardTop || hole.top >= cardBottom) return hole
  // 카드가 아래 — 위쪽만 남김 · 카드가 위 — 아래쪽만 남김
  const above = cardTop - gap - hole.top
  const below = bottom - (cardBottom + gap)
  if (above >= below && above > 0) return { ...hole, height: above }
  if (below > 0) return { ...hole, top: cardBottom + gap, height: below }
  return hole
}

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
        style={{ top: 0, left: 0, width: view.width, height: hole.top }}
      />
      <div
        className="vso-tour-shade"
        data-part="tour-shade"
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

function CloseButton({ onClose }: { readonly onClose: () => void }) {
  return (
    <Button variant="ghost" onPress={onClose} data-part="tour-close">
      {tt.close}
    </Button>
  )
}

function Intro({
  titleRef,
  onStart,
  onClose,
}: {
  readonly titleRef: Ref<HTMLHeadingElement>
  readonly onStart: () => void
  readonly onClose: () => void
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
        <BulletList items={SCENARIOS.map((sc) => g.scenarios[sc.id])} />
        <Prose>
          <p>{g.reset}</p>
        </Prose>
        <ButtonGroup align="end">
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
  onRetry,
  onExample,
  onClose,
}: {
  readonly step: Extract<TourStep, { kind: "step" }>
  readonly titleRef: Ref<HTMLHeadingElement>
  readonly missing: boolean
  readonly last: boolean
  readonly onPrev: () => void
  readonly onNext: () => void
  readonly onRetry: () => void
  readonly onExample: () => void
  readonly onClose: () => void
}) {
  const account = useContext(AccountContext)
  const text = g.steps[step.step.id]
  const target = step.step.target
  const external =
    target.kind === "admin"
      ? { href: adminUrl, label: tt.openAdmin }
      : target.kind === "kiosk"
        ? { href: kioskUrl, label: tt.openKiosk }
        : undefined
  const hasExample =
    EXAMPLES[step.step.id] !== undefined &&
    exampleText[step.step.id] !== undefined
  const blocked = account !== undefined && !canTry(step.step, account.role)
  return (
    <Panel
      title={text.text}
      headingLevel={2}
      titleRef={titleRef}
      description={`${g.scenarios[step.scenario]} · ${tt.count(step.n, step.total)}`}
    >
      <Stack gap="tight">
        <Prose>
          <p>{text.check}</p>
          {blocked && <p data-part="tour-needs-admin">{g.needsAdmin}</p>}
          {missing && <p data-part="tour-missing">{tt.missing}</p>}
        </Prose>
        {external !== undefined && (
          <TextLink
            href={external.href}
            isExternal
            isStandalone
            data-part="tour-external"
          >
            {external.label}
          </TextLink>
        )}
        {(missing || hasExample) && (
          <ButtonGroup align="start">
            {missing && (
              <Button
                variant="outline"
                onPress={onRetry}
                data-part="tour-retry"
              >
                {tt.goThere}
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
        <ButtonGroup align="end">
          <CloseButton onClose={onClose} />
          <Button variant="outline" onPress={onPrev} data-part="tour-prev">
            {tt.prev}
          </Button>
          <Button variant="primary" onPress={onNext} data-part="tour-next">
            {last ? tt.done : tt.next}
          </Button>
        </ButtonGroup>
      </Stack>
    </Panel>
  )
}
