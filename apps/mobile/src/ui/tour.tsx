// 데모 안내 둘러보기(D-081 — 웹 D-077의 모바일 판 · 계산은 model/tour.ts)
// - TourProvider(로그인 뒤 뿌리 — App.tsx SignedIn)가 단계 · 짚을 곳 · 탭 이동 · 스크롤을 쥔다. 막(TourLayer)은 탭 화면 위에 절대 위치로
// - 짚을 곳은 화면이 TourTarget(id)으로 감싼다 — 보이는 탭(useIsFocused)의 것만 등록(숨긴 탭의 같은 표지와 섞이지 않게)
// - 막은 네 조각으로 깔아 짚은 곳만 비운다 — 비운 곳은 그 아래 화면이 그대로 누름을 받는다(스위치를 직접 눌러 볼 수 있음)
// - 카드는 비모달 대화상자: 단계마다 제목에 초점(낭독기 · 웹 키보드) · 「이전」 「다음」 「마치기」 「그만 보기」 · Android 뒤로 · 웹 Esc로 닫음
// - 시트(RN Modal)는 이 막보다 위에 뜬다 — 「기기 자세히」 단계에서 카드를 눌러 연 시트는 닫으면 둘러보기로 돌아옴
// - 들어올 때(앱을 연 뒤 한 번) 첫 안내가 저절로 뜬다 · 「오늘 하루 보지 않기」면 그날(한국 날짜)은 뜨지 않음(AsyncStorage) ·
//   닫으면 위 줄 「데모 안내」 단추 자리를 한 장 짚는다 · 단계는 역할마다(사용자 2026-12-25 · D-092)
// - 창 크기가 바뀌어도(웹 내보내기를 PC 브라우저에서 늘리고 줄임) 지금 화면 크기 · 카드 높이로 다시 잰다 — 앞 판은 단계를 열 때의 크기를 붙들고
//   밝힐 칸을 그 크기로 잘라, 넓힌 화면 오른쪽으로 옮겨 간 짚을 곳이 잘려 사라졌다(D-092)
// - 「데모 안내」 단추 짚기는 처음 닫을 때 한 번 · 첫 안내의 탭 줄을 누르면 그 탭 첫 단계로(본 탭은 ✓ · 안 본 탭은 •) · 단계 카드 「단계 목록」 ·
//   웹 내보내기에서 제목 초점 고리를 감춤(누를 수 없는 제목 — 낭독기는 그대로 읽음) — 웹 둘러보기와 같은 고침(D-094)
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useIsFocused } from "@react-navigation/native"
import { seoulDate } from "@vso/core"
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from "react"
import {
  AccessibilityInfo,
  BackHandler,
  findNodeHandle,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { takeTourAsk } from "../demo-link.ts"
import { messages } from "../messages.ts"
import { tabBarBottom } from "../model/tab-bar.ts"
import {
  clipHole,
  hideValue,
  holeOf,
  placeCard,
  sameBox,
  scrollDelta,
  tourSteps,
  unionBox,
  type Box,
  type TourRole,
  type TourStep,
  type TourStepId,
  type TourTab,
} from "../model/tour.ts"
import { corner, gap, ink, size, TOUR_CARD_W } from "../theme.ts"
import { StatusGlyph } from "./icons.tsx"
import { Btn, Txt } from "./parts.tsx"

const t = messages.tour

/** 화면 요소 손잡이(measureInWindow · 초점) */
type Host = ComponentRef<typeof View>

/** 짚을 곳을 다시 재는 간격 — 스크롤 · 화면 변화(진행 글 · 시트)를 따라감 */
const TICK_MS = 200
/** 짚을 곳을 이만큼 못 찾으면 카드만 가운데(「찾지 못했습니다」) */
const MISSING_AFTER_MS = 1_500
/** 탭을 옮긴 뒤 · 스크롤한 뒤 화면이 그려지기를 기다림 */
const SETTLE_MS = 120
/**
 * 짚을 곳이 아직 자리를 잡는 동안(탭을 처음 열어 스크롤 담당이 늦게 등록됨 · 데이터가 와서 단추가 아래로 밀림) 다시 스크롤하는 횟수와 시간.
 * 앞 판은 첫 잼에서 한 번만 스크롤해, 예약 탭을 처음 열 때 스크롤 담당이 없으면 단추가 화면 밖에 남아 칸이 비었다(D-099)
 */
const SCROLL_TRIES = 3
const SCROLL_FOR_MS = 3_000

/** 「오늘 하루 보지 않기」 저장 키(값 hide:<한국 날짜>) */
const HIDE_KEY = "vso-mobile-demo-card"

/** 「데모 안내」 단추 자리를 짚은 적이 있음 — 처음 닫을 때 한 번(D-094) */
const POINTER_KEY = "vso-mobile-demo-pointer"
let pointerDone = false

/** 이 앱에서 본 단계(계정마다 · 앱을 연 동안 — 첫 안내 탭 줄의 ✓ · D-094) */
const seenFor = new Map<string, ReadonlySet<TourStepId>>()

/** 앱을 연 뒤 저절로 띄운 계정 — 로그인하고 들어간 첫 화면에서 계정마다 한 번. 같은 계정이 로그인 시간이 끝나 다시 들어와도(MB-21) 다시 뜨지 않고, 다른 계정으로 들어오면 뜬다(D-093) */
const shownFor = new Set<string>()

/** 역할마다 다른 줄 글(관리자 글이 바탕) */
function stepText(
  role: TourRole,
  id: TourStepId
): { readonly title: string; readonly body: string } {
  const over: Partial<
    Record<TourStepId, { readonly title: string; readonly body: string }>
  > = t.roleSteps[role]
  return over[id] ?? t.steps[id]
}

type Scroller = { readonly toTop: () => void; readonly by: (d: number) => void }

type TourCtx = {
  readonly active: boolean
  readonly start: () => void
  /** 같은 id를 여럿이 등록하면 모두를 덮는 칸을 밝힘(칩 줄 + 목록 첫 줄 — D-099) */
  readonly registerTarget: (
    id: TourStepId,
    ref: RefObject<Host | null>
  ) => () => void
  readonly registerScroll: (tab: TourTab, s: Scroller) => () => void
  readonly registerOpener: (ref: RefObject<Host | null>) => () => void
}

const TourContext = createContext<TourCtx | null>(null)

export const useTour = (): TourCtx | null => useContext(TourContext)

/** 짚을 곳 표지 — 보이는 탭에서만 등록 */
export function TourTarget({
  id,
  children,
  style,
}: {
  readonly id: TourStepId | undefined
  readonly children: ReactNode
  /** 감싼 칸 꼴 — 여럿을 감쌀 때 부모의 사이(gap)를 이어 줌 */
  readonly style?: StyleProp<ViewStyle>
}) {
  const tour = useTour()
  const focused = useIsFocused()
  const ref = useRef<Host>(null)
  useEffect(
    () =>
      tour !== null && focused && id !== undefined
        ? tour.registerTarget(id, ref)
        : undefined,
    [tour, focused, id]
  )
  return (
    <View
      ref={ref}
      collapsable={false}
      style={style}
      testID={id && `tour-target-${id}`}
    >
      {children}
    </View>
  )
}

/**
 * 탭 화면의 스크롤을 둘러보기에 넘김 — 돌려받은 onScroll을 ScrollView · FlatList에 붙인다.
 * scrollTo는 화면이 준다(ScrollView.scrollTo · FlatList.scrollToOffset)
 */
export function useTourScroll(
  tab: TourTab,
  scrollTo: (y: number) => void
): {
  readonly onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void
  readonly scrollEventThrottle: number
} {
  const tour = useTour()
  const offset = useRef(0)
  const to = useRef(scrollTo)
  to.current = scrollTo
  useEffect(
    () =>
      tour?.registerScroll(tab, {
        toTop: () => {
          offset.current = 0
          to.current(0)
        },
        by: (d) => {
          offset.current = Math.max(0, offset.current + d)
          to.current(offset.current)
        },
      }),
    [tour, tab]
  )
  return {
    onScroll: (e) => {
      offset.current = e.nativeEvent.contentOffset.y
    },
    scrollEventThrottle: 16,
  }
}

/** 위 줄의 「데모 안내」 단추 — 닫으면 초점을 여기로 되돌린다 */
export function TourOpen() {
  const tour = useTour()
  const focused = useIsFocused()
  const ref = useRef<Host>(null)
  useEffect(
    () => (tour !== null && focused ? tour.registerOpener(ref) : undefined),
    [tour, focused]
  )
  if (tour === null) return null
  return (
    <Btn
      ref={ref}
      label={t.open}
      variant="outline"
      onPress={tour.start}
      testID="tour-open"
    />
  )
}

/** 낭독기 · 웹 키보드 초점을 옮김 */
function focusOn(ref: RefObject<Host | null>) {
  const node = ref.current
  if (node === null) return
  if (Platform.OS === "web") {
    ;(node as unknown as { focus?: () => void }).focus?.()
    return
  }
  const handle = findNodeHandle(node)
  if (typeof handle === "number")
    AccessibilityInfo.setAccessibilityFocus(handle)
}

export function TourProvider({
  navigate,
  role,
  userId,
  children,
}: {
  readonly navigate: (tab: TourTab) => void
  /** 지금 역할 — 역할마다 차례 · 글이 다름(D-092) */
  readonly role: TourRole
  /** 지금 계정 — 계정마다 들어간 첫 화면에서 한 번 저절로(D-093) */
  readonly userId: string
  readonly children: ReactNode
}) {
  const steps = useMemo(() => tourSteps(role), [role])
  const [index, setIndexRaw] = useState<number | null>(null)
  const [seen, setSeen] = useState<ReadonlySet<TourStepId>>(
    () => seenFor.get(userId) ?? new Set()
  )
  useEffect(() => setSeen(seenFor.get(userId) ?? new Set()), [userId])
  // 단계를 옮길 때 본 단계를 적음(첫 안내 탭 줄의 ✓)
  const setIndex = useCallback(
    (i: number | null) => {
      setIndexRaw(i)
      const st = i === null ? undefined : steps[i]
      if (st?.kind !== "step") return
      setSeen((prev) => {
        if (prev.has(st.id)) return prev
        const next = new Set(prev).add(st.id)
        seenFor.set(userId, next)
        return next
      })
    },
    [steps, userId]
  )
  // 짚기 한 번 — 앞서 짚었는지 읽어 둠
  useEffect(() => {
    void AsyncStorage.getItem(POINTER_KEY)
      .catch(() => null)
      .then((v) => {
        if (v !== null) pointerDone = true
      })
  }, [])
  // 닫은 뒤 「데모 안내」 단추 자리를 짚는 한 장
  const [pointer, setPointer] = useState(false)
  const targets = useRef(new Map<TourStepId, Set<RefObject<Host | null>>>())
  const scrollers = useRef(new Map<TourTab, Scroller>())
  const opener = useRef<RefObject<Host | null> | null>(null)
  const nav = useRef(navigate)
  nav.current = navigate

  const ctx = useMemo<TourCtx>(
    () => ({
      active: index !== null || pointer,
      start: () => {
        setPointer(false)
        setIndex(0)
      },

      registerTarget: (id, ref) => {
        const set = targets.current.get(id) ?? new Set()
        set.add(ref)
        targets.current.set(id, set)
        return () => {
          set.delete(ref)
          if (set.size === 0 && targets.current.get(id) === set)
            targets.current.delete(id)
        }
      },
      registerScroll: (tab, s) => {
        scrollers.current.set(tab, s)
        return () => {
          if (scrollers.current.get(tab) === s) scrollers.current.delete(tab)
        }
      },
      registerOpener: (ref) => {
        opener.current = ref
        return () => {
          if (opener.current === ref) opener.current = null
        }
      },
    }),
    [index, pointer, setIndex]
  )

  // 로그인하고 들어간 첫 화면에서 한 번(계정마다) — 오늘 하루 보지 않기면 뜨지 않음
  useEffect(() => {
    if (shownFor.has(userId)) return
    // 다른 앱의 「모바일 앱에서 이어 보기」(?tour=1 — D-095) — 오늘 하루 보지 않기와 상관없이 첫 단계부터
    if (takeTourAsk()) {
      shownFor.add(userId)
      setIndex(steps.length > 1 ? 1 : 0)
      return
    }
    let alive = true
    AsyncStorage.getItem(HIDE_KEY)
      .catch(() => null)
      .then((v) => {
        // 남기는 것은 읽은 뒤 — 개발용 StrictMode가 효과를 두 번 돌려 첫 번이 정리돼도 둘째 번이 엶
        if (!alive) return
        shownFor.add(userId)
        if (v !== hideValue(seoulDate(Date.now()))) setIndex(0)
      })
    return () => {
      alive = false
    }
  }, [userId])

  // 닫기(나중에 · 그만 보기 · 마치기 · 뒤로 · Esc · 오늘 하루 보지 않기) → 「데모 안내」 단추 자리 한 장
  const close = useCallback(
    (hide?: boolean) => {
      if (hide === true)
        void AsyncStorage.setItem(
          HIDE_KEY,
          hideValue(seoulDate(Date.now()))
        ).catch(() => {})
      setIndex(null)
      // 짚기는 처음 닫을 때 한 번(D-094). 짚기가 없는 닫기도 초점을 「데모 안내」 단추로 돌린다(MB-71) —
      // D-094가 짚기를 한 번으로 줄인 뒤 둘째 닫기부터 초점이 사라졌다(D-099 모바일 웹 검사)
      if (pointerDone) {
        const back = opener.current
        if (back !== null) setTimeout(() => focusOn(back), SETTLE_MS)
        return
      }
      pointerDone = true
      void AsyncStorage.setItem(POINTER_KEY, "shown").catch(() => {})
      setPointer(true)
    },
    [setIndex]
  )
  const closePointer = useCallback(() => {
    setPointer(false)
    const back = opener.current
    if (back !== null) setTimeout(() => focusOn(back), SETTLE_MS)
  }, [])

  return (
    <TourContext.Provider value={ctx}>
      {children}
      {index !== null && (
        <TourLayer
          key={index}
          steps={steps}
          index={index}
          role={role}
          seen={seen}
          onIndex={setIndex}
          onClose={close}
          targets={targets.current}
          scrollers={scrollers.current}
          opener={opener}
          navigate={(tab) => nav.current(tab)}
        />
      )}
      {index === null && pointer && (
        <TourLayer
          key="pointer"
          steps={POINTER}
          index={0}
          role={role}
          seen={seen}
          onIndex={() => {}}
          onClose={closePointer}
          targets={targets.current}
          scrollers={scrollers.current}
          opener={opener}
          navigate={(tab) => nav.current(tab)}
        />
      )}
    </TourContext.Provider>
  )
}

type Layout = { readonly top: number; readonly left: number }

/** 닫은 뒤 한 장 */
const POINTER: readonly TourStep[] = [{ kind: "pointer" }]

function TourLayer({
  steps,
  index,
  role,
  seen,
  onIndex,
  onClose,
  targets,
  scrollers,
  opener,
  navigate,
}: {
  readonly steps: readonly TourStep[]
  readonly index: number
  readonly role: TourRole
  readonly seen: ReadonlySet<TourStepId>
  readonly onIndex: (i: number) => void
  /** hide = 오늘 하루 보지 않기 */
  readonly onClose: (hide?: boolean) => void
  readonly targets: ReadonlyMap<TourStepId, ReadonlySet<RefObject<Host | null>>>
  readonly scrollers: ReadonlyMap<TourTab, Scroller>
  /** 위 줄 「데모 안내」 단추(pointer가 짚음) */
  readonly opener: RefObject<RefObject<Host | null> | null>
  readonly navigate: (tab: TourTab) => void
}) {
  const step = steps[index] ?? steps[0]
  const insets = useSafeAreaInsets()
  const root = useRef<Host>(null)
  const origin = useRef<Layout>({ top: 0, left: 0 })
  const title = useRef<Host>(null)
  const [view, setView] = useState({ width: 0, height: 0 })
  const [cardHeight, setCardHeight] = useState(0)
  const [hole, setHole] = useState<Box | undefined>(undefined)
  const [missing, setMissing] = useState(false)
  const [settled, setSettled] = useState(step?.kind === "intro")

  // 아래 탭 막대 높이(App.tsx Tabs와 같은 셈) — 카드가 그 위에서 멈춤
  const safeBottom =
    gap["space-8"] +
    gap["space-2"] +
    StyleSheet.hairlineWidth +
    tabBarBottom(Platform.OS, insets.bottom)
  const safeTop = insets.top
  // 재는 고리는 단계를 열 때 한 번 시작한다 — 화면 크기 · 카드 높이 · 안전 영역은 그때 값이 아니라 지금 값을 읽는다(창 크기 바뀜 · D-092)
  const live = useRef({ view, cardHeight, safeTop, safeBottom })
  live.current = { view, cardHeight, safeTop, safeBottom }

  // 단계마다: 그 탭으로 → 맨 위로 → 짚을 곳을 재고 카드가 들어가게 스크롤 → 이후 TICK마다 다시 잼
  const ready = view.height > 0 && cardHeight > 0
  useEffect(() => {
    if (!ready || step === undefined || step.kind === "intro") return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let scrolls = 0
    let prev: Box | undefined
    const started = Date.now()
    const tab = step.kind === "step" ? step.tab : undefined
    if (tab !== undefined) navigate(tab)
    // 스크롤 담당은 잴 때마다 다시 찾는다 — 처음 여는 탭은 navigate 뒤에야 그려져 등록된다
    const scrollerNow = () =>
      tab === undefined ? undefined : scrollers.get(tab)
    scrollerNow()?.toTop()
    const later = (ms: number) => {
      timer = setTimeout(tick, ms)
    }
    const lost = () => {
      if (Date.now() - started > MISSING_AFTER_MS) {
        if (prev !== undefined) setHole((prev = undefined))
        setMissing(true)
        setSettled(true)
      }
      later(TICK_MS)
    }
    function tick() {
      if (!alive) return
      const nodes = (
        step.kind === "step"
          ? [...(targets.get(step.id) ?? [])].map((r) => r.current)
          : [opener.current?.current]
      ).filter((n): n is Host => n !== null && n !== undefined)
      if (nodes.length === 0) return lost()
      void Promise.all(
        nodes.map(
          (n) =>
            new Promise<Box | undefined>((done) =>
              n.measureInWindow((x, y, w, h) =>
                done(
                  w === 0 && h === 0
                    ? undefined
                    : {
                        top: y - origin.current.top,
                        left: x - origin.current.left,
                        width: w,
                        height: h,
                      }
                )
              )
            )
        )
      ).then((boxes) => {
        if (!alive) return
        const box = unionBox(boxes.filter((b) => b !== undefined))
        if (box === undefined) return lost()
        const now = live.current
        const d = scrollDelta({
          target: box,
          cardHeight: now.cardHeight,
          view: now.view,
          gap: size["c-g"],
          safeTop: now.safeTop,
          safeBottom: now.safeBottom,
        })
        if (
          d !== 0 &&
          tab !== undefined &&
          scrolls < SCROLL_TRIES &&
          Date.now() - started < SCROLL_FOR_MS
        ) {
          const scroller = scrollerNow()
          // 스크롤 담당이 아직 없으면 칸을 그리지 않고 다시 잰다(화면 밖 칸 · 잘린 칸을 먼저 보이지 않게)
          if (scroller === undefined) return later(TICK_MS)
          scrolls += 1
          scroller.by(d)
          return later(SETTLE_MS)
        }
        if (d === 0) scrolls = SCROLL_TRIES
        const next = holeOf(box, gap["space-1"], now.view, {
          top: now.safeTop,
          bottom: now.view.height - now.safeBottom,
        })
        if (!sameBox(prev, next)) setHole((prev = next))
        setMissing(false)
        setSettled(true)
        later(TICK_MS)
      })
    }
    later(SETTLE_MS)
    return () => {
      alive = false
      if (timer !== undefined) clearTimeout(timer)
    }
    // 카드 높이 · 화면 크기가 잡힌 뒤 한 번 — 단계가 바뀌면 TourLayer를 새로 그림(key)
  }, [ready])

  // 단계마다 제목에 초점(카드가 자리를 잡은 뒤)
  useEffect(() => {
    if (settled && cardHeight > 0) focusOn(title)
  }, [settled, cardHeight])

  // Android 뒤로 · 웹 Esc로 닫음 — 웹에는 하드웨어 뒤로가 없어 BackHandler를 등록하지 않는다(RN 웹은 등록만 해도 콘솔 오류 · R-12)
  useEffect(() => {
    const sub =
      Platform.OS === "web"
        ? undefined
        : BackHandler.addEventListener("hardwareBackPress", () => {
            onClose()
            return true
          })
    const doc = (
      globalThis as {
        document?: {
          addEventListener: (k: string, f: (e: { key: string }) => void) => void
          removeEventListener: (
            k: string,
            f: (e: { key: string }) => void
          ) => void
          querySelector: (q: string) => unknown
        }
      }
    ).document
    const onKey = (e: { key: string }) => {
      if (e.key !== "Escape") return
      // 시트(Modal — RN 웹은 aria-modal)가 열려 있으면 Esc는 시트 몫 — 안내까지 닫지 않음(× 단추와 같게 · D-094 시험 M1)
      if (doc?.querySelector('[aria-modal="true"]') != null) return
      onClose()
    }
    if (Platform.OS === "web") doc?.addEventListener("keydown", onKey)
    return () => {
      sub?.remove()
      if (Platform.OS === "web") doc?.removeEventListener("keydown", onKey)
    }
  }, [onClose])

  if (step === undefined) return null
  const place = placeCard({
    hole: step.kind === "intro" ? undefined : hole,
    cardHeight,
    view,
    gap: size["c-g"],
    safeTop,
    safeBottom,
  })
  const shown = settled && cardHeight > 0 && view.height > 0
  // 좌우 여백 — 폭은 웹 둘러보기 카드처럼 최대 400 · 넓은 화면(태블릿)은 가운데(D-103 — 사용자 「아이패드에서 모달 너비가 너무 길어.」)
  const side = Math.max(size.gut, (view.width - TOUR_CARD_W) / 2)
  // 카드가 칸에 겹치면(화면보다 큰 칸) 겹친 몫을 막으로 덮음 — 카드가 밝힌 자리 안에 떠 보이지 않게(D-099)
  const h =
    step.kind === "intro"
      ? undefined
      : clipHole(hole, { top: place.top, height: cardHeight }, gap["space-1"])
  const last = index === steps.length - 1

  return (
    <View
      ref={root}
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      testID="tour"
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout
        setView({ width, height })
        root.current?.measureInWindow((x, y) => {
          origin.current = { top: y, left: x }
        })
      }}
    >
      {/* 막 — 짚은 곳 둘레 네 조각(짚을 곳이 없으면 한 장) · 막은 누름을 받아 아래 화면에 닿지 않게 함 */}
      {h === undefined ? (
        <View style={[s.shade, StyleSheet.absoluteFill]} testID="tour-shade" />
      ) : (
        <>
          <View
            style={[s.shade, { top: 0, left: 0, right: 0, height: h.top }]}
            testID="tour-shade"
          />
          <View
            style={[
              s.shade,
              { top: h.top + h.height, left: 0, right: 0, bottom: 0 },
            ]}
          />
          <View
            style={[
              s.shade,
              { top: h.top, left: 0, width: h.left, height: h.height },
            ]}
          />
          <View
            style={[
              s.shade,
              {
                top: h.top,
                left: h.left + h.width,
                right: 0,
                height: h.height,
              },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              s.ring,
              { top: h.top, left: h.left, width: h.width, height: h.height },
            ]}
            testID="tour-hole"
          />
        </>
      )}

      <View
        style={[
          s.card,
          { top: place.top, left: side, right: side },
          !shown && s.hidden,
        ]}
        onLayout={(e) => setCardHeight(e.nativeEvent.layout.height)}
        testID="tour-card"
        {...({
          role: "dialog",
          "aria-label": t.dialog,
          "aria-modal": false,
        } as object)}
      >
        {step.kind === "intro" ? (
          <>
            <View ref={title} tabIndex={-1} accessible style={s.title}>
              <Txt variant="section" role="strong" accessibilityRole="header">
                {t.introTitle}
              </Txt>
            </View>
            {[...t.intro, t.introTabs[role]].map((line) => (
              <Txt key={line} variant="small">
                {`· ${line}`}
              </Txt>
            ))}
            {/* 탭 줄 — 누르면 그 탭 첫 단계로 · 그 탭 단계를 모두 봤으면 ✓(D-094) */}
            <Txt variant="small">{t.pickHint}</Txt>
            {/* 줄 전체를 누름 · 폭 가득 · 오른쪽 화살표(웹 둘러보기 시나리오 줄과 같은 꼴 — D-095) */}
            <View style={s.rows}>
              {tabRows(steps, seen).map((r, n) => (
                <Pressable
                  key={r.tab}
                  accessibilityRole="button"
                  // 이름은 보이는 글 그대로(WCAG 2.5.3) — 따로 붙인 이름이 「n단계」를 빠뜨려 axe label-content-name-mismatch(D-099)
                  onPress={() => onIndex(r.index)}
                  testID={`tour-tab-${r.tab}`}
                  style={({ pressed }) => [s.row, pressed && s.rowPressed]}
                >
                  <View style={s.mark}>
                    {r.done ? (
                      <StatusGlyph
                        kind="success"
                        color={ink.success}
                        size={gap["space-4"]}
                      />
                    ) : (
                      <View style={s.disc} />
                    )}
                  </View>
                  <View style={s.rowText}>
                    <Txt variant="small" role="strong">
                      {t.tabRow(n, messages.tabs[r.tab])}
                    </Txt>
                    <Txt variant="small" muted>
                      {t.tabSub(r.count, r.done)}
                    </Txt>
                  </View>
                  <View {...({ "aria-hidden": true } as object)}>
                    <Txt variant="small" muted>
                      ›
                    </Txt>
                  </View>
                </Pressable>
              ))}
            </View>
            <View style={s.buttons}>
              <Btn
                label={t.hideToday}
                variant="outline"
                onPress={() => onClose(true)}
                testID="tour-hide-today"
              />
              <View style={s.grow} />
              <Btn
                label={t.later}
                variant="outline"
                onPress={() => onClose()}
                testID="tour-later"
              />
              <Btn
                label={t.start}
                onPress={() => onIndex(index + 1)}
                testID="tour-start"
              />
            </View>
          </>
        ) : step.kind === "pointer" ? (
          <>
            <View ref={title} tabIndex={-1} accessible style={s.title}>
              <Txt
                variant="section"
                role="strong"
                accessibilityRole="header"
                testID="tour-title"
              >
                {t.pointerTitle}
              </Txt>
            </View>
            <Txt variant="small">{t.pointerText}</Txt>
            <View style={s.buttons}>
              <View style={s.grow} />
              <Btn
                label={t.pointerOk}
                onPress={() => onClose()}
                testID="tour-pointer-ok"
              />
            </View>
          </>
        ) : (
          <>
            {/* 「탭 목록」은 단계 번호 줄 오른쪽 — 이 단계의 할 일과 떼어 둠(웹 둘러보기 「시나리오 목록」 자리와 같은 뜻 · D-095) */}
            <View style={s.buttons}>
              <Txt variant="small" muted testID="tour-count">
                {t.count(step.n, step.total)}
              </Txt>
              <View style={s.grow} />
              <Btn
                label={`‹ ${t.list}`}
                accessibilityLabel={t.list}
                variant="outline"
                onPress={() => onIndex(0)}
                testID="tour-list"
              />
            </View>
            <View ref={title} tabIndex={-1} accessible style={s.title}>
              <Txt
                variant="section"
                role="strong"
                accessibilityRole="header"
                testID="tour-title"
              >
                {stepText(role, step.id).title}
              </Txt>
            </View>
            <Txt variant="small">{stepText(role, step.id).body}</Txt>
            {missing && (
              <Txt variant="small" muted testID="tour-missing">
                {t.missing}
              </Txt>
            )}
            <View style={s.buttons}>
              <Btn
                label={t.stop}
                variant="outline"
                onPress={() => onClose()}
                testID="tour-stop"
              />
              <View style={s.grow} />
              <Btn
                label={t.prev}
                variant="outline"
                onPress={() => onIndex(index - 1)}
                testID="tour-prev"
              />
              <Btn
                label={last ? t.finish : t.next}
                onPress={() => (last ? onClose() : onIndex(index + 1))}
                testID="tour-next"
              />
            </View>
          </>
        )}
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  shade: { position: "absolute", backgroundColor: ink.backdrop },
  ring: {
    position: "absolute",
    // 초점 고리 두께 2(웹 둘러보기 · kriedombu-ui 초점 고리와 같음 — 토큰에 두께 값이 따로 없어 space-1의 반)
    borderWidth: gap["space-1"] / 2,
    borderColor: ink.focus,
    borderRadius: corner["card-r"],
  },
  card: {
    position: "absolute",
    gap: size["c-g"],
    padding: size["card-p"],
    backgroundColor: ink.overlay,
    borderRadius: corner["dlg-r"],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ink.border,
  },
  hidden: { opacity: 0 },
  buttons: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: size["c-g"],
  },
  grow: { flexGrow: 1 },
  // 첫 안내 탭 줄(D-095) — 줄 사이 선 · 표시 · 글 · 화살표
  rows: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: ink.border,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: size["c-g"],
    paddingVertical: gap["space-2"],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: ink.border,
  },
  rowPressed: { backgroundColor: ink.press },
  rowText: { flex: 1 },
  mark: { width: gap["space-4"], alignItems: "center" },
  disc: {
    width: gap["space-2"],
    height: gap["space-2"],
    borderRadius: gap["space-2"] / 2,
    backgroundColor: ink.muted,
  },
  // 웹 내보내기 — 단계마다 초점을 받는 제목에 초점 고리를 그리지 않음(누를 수 없는 제목 · D-094). 네이티브에는 뜻 없음
  // 선 꼴을 solid로 — Chrome은 outline-style auto면 두께 0을 무시하고 고리를 그린다(첫 안내 제목에 보였음 · D-095)
  title: { outlineWidth: 0, outlineStyle: "solid" },
})

/** 첫 안내의 탭 줄 — 도는 차례대로 · 그 탭 첫 단계 · 모두 봤는지 */
function tabRows(
  steps: readonly TourStep[],
  seen: ReadonlySet<TourStepId>
): readonly { tab: TourTab; index: number; done: boolean; count: number }[] {
  const rows: { tab: TourTab; index: number; done: boolean; count: number }[] =
    []
  steps.forEach((st, i) => {
    if (st.kind !== "step") return
    const row = rows.find((r) => r.tab === st.tab)
    if (row === undefined)
      rows.push({ tab: st.tab, index: i, done: seen.has(st.id), count: 1 })
    else {
      row.count += 1
      if (!seen.has(st.id)) row.done = false
    }
  })
  return rows
}
