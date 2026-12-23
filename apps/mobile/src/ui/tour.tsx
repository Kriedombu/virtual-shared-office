// 데모 안내 둘러보기(D-081 — 웹 D-077의 모바일 판 · 계산은 model/tour.ts)
// - TourProvider(로그인 뒤 뿌리 — App.tsx SignedIn)가 단계 · 짚을 곳 · 탭 이동 · 스크롤을 쥔다. 막(TourLayer)은 탭 화면 위에 절대 위치로
// - 짚을 곳은 화면이 TourTarget(id)으로 감싼다 — 보이는 탭(useIsFocused)의 것만 등록(숨긴 탭의 같은 표지와 섞이지 않게)
// - 막은 네 조각으로 깔아 짚은 곳만 비운다 — 비운 곳은 그 아래 화면이 그대로 누름을 받는다(스위치를 직접 눌러 볼 수 있음)
// - 카드는 비모달 대화상자: 단계마다 제목에 초점(낭독기 · 웹 키보드) · 「이전」 「다음」 「마치기」 「그만 보기」 · Android 뒤로 · 웹 Esc로 닫음
// - 시트(RN Modal)는 이 막보다 위에 뜬다 — 「기기 자세히」 단계에서 카드를 눌러 연 시트는 닫으면 둘러보기로 돌아옴
import { useIsFocused } from "@react-navigation/native"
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
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { messages } from "../messages.ts"
import { tabBarBottom } from "../model/tab-bar.ts"
import {
  holeOf,
  placeCard,
  sameBox,
  scrollDelta,
  tourSteps,
  type Box,
  type TourStepId,
  type TourTab,
} from "../model/tour.ts"
import { corner, gap, ink, size } from "../theme.ts"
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

type Scroller = { readonly toTop: () => void; readonly by: (d: number) => void }

type TourCtx = {
  readonly active: boolean
  readonly start: () => void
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
  children,
}: {
  readonly navigate: (tab: TourTab) => void
  readonly children: ReactNode
}) {
  const steps = useMemo(tourSteps, [])
  const [index, setIndex] = useState<number | null>(null)
  const targets = useRef(new Map<TourStepId, RefObject<Host | null>>())
  const scrollers = useRef(new Map<TourTab, Scroller>())
  const opener = useRef<RefObject<Host | null> | null>(null)
  const nav = useRef(navigate)
  nav.current = navigate

  const ctx = useMemo<TourCtx>(
    () => ({
      active: index !== null,
      start: () => setIndex(0),
      registerTarget: (id, ref) => {
        targets.current.set(id, ref)
        return () => {
          if (targets.current.get(id) === ref) targets.current.delete(id)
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
    [index]
  )

  const close = useCallback(() => {
    setIndex(null)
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
          onIndex={setIndex}
          onClose={close}
          targets={targets.current}
          scrollers={scrollers.current}
          navigate={(tab) => nav.current(tab)}
        />
      )}
    </TourContext.Provider>
  )
}

type Layout = { readonly top: number; readonly left: number }

function TourLayer({
  steps,
  index,
  onIndex,
  onClose,
  targets,
  scrollers,
  navigate,
}: {
  readonly steps: ReturnType<typeof tourSteps>
  readonly index: number
  readonly onIndex: (i: number) => void
  readonly onClose: () => void
  readonly targets: ReadonlyMap<TourStepId, RefObject<Host | null>>
  readonly scrollers: ReadonlyMap<TourTab, Scroller>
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

  // 단계마다: 그 탭으로 → 맨 위로 → 짚을 곳을 재고 카드가 들어가게 스크롤 → 이후 TICK마다 다시 잼
  const ready = view.height > 0 && cardHeight > 0
  useEffect(() => {
    if (!ready || step === undefined || step.kind === "intro") return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let scrolled = false
    let prev: Box | undefined
    const started = Date.now()
    navigate(step.tab)
    const scroller = scrollers.get(step.tab)
    scroller?.toTop()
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
      const node = targets.get(
        step.kind === "step" ? step.id : "connection"
      )?.current
      if (node === null || node === undefined) return lost()
      node.measureInWindow((x, y, w, h) => {
        if (!alive) return
        if (w === 0 && h === 0) return lost()
        const box = {
          top: y - origin.current.top,
          left: x - origin.current.left,
          width: w,
          height: h,
        }
        if (!scrolled) {
          scrolled = true
          const d = scrollDelta({
            target: box,
            cardHeight,
            view,
            gap: size["c-g"],
            safeTop,
            safeBottom,
          })
          if (d !== 0 && scroller !== undefined) {
            scroller.by(d)
            return later(SETTLE_MS)
          }
        }
        const next = holeOf(box, gap["space-1"], view)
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

  // Android 뒤로 · 웹 Esc로 닫음
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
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
        }
      }
    ).document
    const onKey = (e: { key: string }) => {
      if (e.key === "Escape") onClose()
    }
    if (Platform.OS === "web") doc?.addEventListener("keydown", onKey)
    return () => {
      sub.remove()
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
  const h = step.kind === "intro" ? undefined : hole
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
        style={[s.card, { top: place.top }, !shown && s.hidden]}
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
            <View ref={title} tabIndex={-1} accessible>
              <Txt variant="section" role="strong" accessibilityRole="header">
                {t.introTitle}
              </Txt>
            </View>
            {t.intro.map((line) => (
              <Txt key={line} variant="small">
                {`· ${line}`}
              </Txt>
            ))}
            <View style={s.buttons}>
              <Btn
                label={t.later}
                variant="outline"
                onPress={onClose}
                testID="tour-later"
              />
              <Btn
                label={t.start}
                onPress={() => onIndex(index + 1)}
                testID="tour-start"
              />
            </View>
          </>
        ) : (
          <>
            <Txt variant="small" muted testID="tour-count">
              {t.count(step.n, step.total)}
            </Txt>
            <View ref={title} tabIndex={-1} accessible>
              <Txt
                variant="section"
                role="strong"
                accessibilityRole="header"
                testID="tour-title"
              >
                {t.steps[step.id].title}
              </Txt>
            </View>
            <Txt variant="small">{t.steps[step.id].body}</Txt>
            {missing && (
              <Txt variant="small" muted testID="tour-missing">
                {t.missing}
              </Txt>
            )}
            <View style={s.buttons}>
              <Btn
                label={t.stop}
                variant="outline"
                onPress={onClose}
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
    left: size.gut,
    right: size.gut,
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
})
