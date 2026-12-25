// M-2 이상 알림 — 위 줄 → 거르기 칩 → 카드형 목록(kui List variant="card"의 줄 꼴 — 심각도 배지 · 제목 · 기기 · 방 · 시각 · 상태) → 누르면 그 기기의 M-1(판정 표 15 MB-30-MB-37)
// 알림은 앱이 받은 값으로 core AlertBook이 만든다(D-029) · 「오늘」만(정할 것 13) · 심각도는 색만으로 말하지 않음(글과 함께)
// 목록은 FlatList(하루 200건 — 끊기지 않고 가상화 · MB-37)
// M-4(판정 표 20): 위에 알림 줄 하나 — 웹이면 「웹에서는 알림을 보내지 않습니다」 · 아직 묻지 않았으면 「알림 켜기」(사람이 누를 때만 권한 창 — 와이어프레임 12) ·
// 거절이면 「설정 열기」 · 뒤에 있다 돌아왔으면 「앱이 뒤에 있는 동안 생긴 이상 n건」. 운영체제 알림을 눌러 오면 그 줄을 보이고 표시한다(NT-7)
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { AppState, FlatList, Pressable, StyleSheet, View } from "react-native"
import { useApp, useLive } from "../context.tsx"
import { messages } from "../messages.ts"
import {
  FILTERS,
  todayLines,
  type AlertFilter,
  type AlertLine,
} from "../model/alerts.ts"
import { once } from "../model/once.ts"
import type { TabParams } from "../nav.ts"
import { notifyOs } from "../notify-os"
import type { NotifyPermission } from "../notify-os-types.ts"
import { corner, gap, ink, size } from "../theme.ts"
import {
  Badge,
  Btn,
  Chip,
  ChipRow,
  Notice,
  Skeleton,
  StateBox,
  Txt,
} from "../ui/parts.tsx"
import { TabScreen, TopBar } from "../ui/top.tsx"
import { TourTarget, useTourScroll } from "../ui/tour.tsx"

const t = messages.alerts
const SKELETON_ROWS = 3

const n = messages.notify

/** 둘러보기 「이상 알림」이 칩 줄과 함께 밝히는 알림 줄 수 */
const TOUR_LINES = 2

export function AlertsScreen({
  navigation,
  route,
}: BottomTabScreenProps<TabParams, "alerts">) {
  const state = useLive()
  const [filter, setFilter] = useState<AlertFilter>("all")
  const [opened, setOpened] = useState<string | undefined>(undefined)
  const list = useRef<FlatList<AlertLine>>(null)
  const data = state.snap.data
  const now = state.serverNow ?? Date.now()
  const today =
    data === undefined ? undefined : todayLines(state.alerts, data, now, filter)

  // 운영체제 알림을 눌러 옴 — 거르기를 「전체」로 · 그 줄을 표시(묶음이면 맨 위)
  const openedAt = route.params?.at
  const openedId = route.params?.alertId
  useEffect(() => {
    if (openedAt === undefined) return
    setFilter("all")
    setOpened(openedId)
    if (openedId === undefined)
      list.current?.scrollToOffset({ offset: 0, animated: false })
  }, [openedAt, openedId])
  const openedIndex =
    opened === undefined
      ? -1
      : (today?.lines.findIndex((l) => l.id === opened) ?? -1)
  useEffect(() => {
    if (openedIndex >= 0)
      list.current?.scrollToIndex({ index: openedIndex, animated: false })
  }, [openedIndex])

  // 둘러보기(D-081) — 「휴대폰 알림」이 짚을 곳 · 스크롤
  const [barShown, setBarShown] = useState(true)
  const tourScroll = useTourScroll("alerts", (y) =>
    list.current?.scrollToOffset({ offset: y, animated: false })
  )

  const head = (
    <View style={s.head}>
      <TopBar title={t.title} />
      <TourTarget id={barShown ? "notify" : undefined}>
        <NotifyBar onShown={setBarShown} />
      </TourTarget>
      <TourTarget id="alert-filters">
        <ChipRow label={t.filterLabel}>
          {FILTERS.map((f) => (
            <Chip
              key={f}
              label={t.filters[f]}
              selected={f === filter}
              onPress={() => setFilter(f)}
              testID={`filter-${f}`}
            />
          ))}
        </ChipRow>
      </TourTarget>
      <View style={s.pad}>
        <Txt variant="section" accessibilityRole="header">
          {t.today}
        </Txt>
        <Txt variant="small" muted>
          {t.scope}
        </Txt>
        {/* 알림 줄이 없으면(이미 켜짐) 둘러보기 「휴대폰 알림」은 이 줄을 짚음(D-081) */}
        <TourTarget id={barShown ? undefined : "notify"}>
          <Txt variant="small" muted testID="alerts-background">
            {t.background}
          </Txt>
        </TourTarget>
        {data === undefined ? (
          state.stateFailed ? null : (
            <Skeleton rows={SKELETON_ROWS} label={t.loading} />
          )
        ) : today !== undefined && today.todayTotal === 0 ? (
          <TourTarget id="alert-filters">
            <StateBox title={t.empty} text={t.howTo} testID="alerts-empty" />
          </TourTarget>
        ) : today !== undefined && today.lines.length === 0 ? (
          <TourTarget id="alert-filters">
            <StateBox title={t.filteredEmpty} testID="alerts-filtered-empty" />
          </TourTarget>
        ) : null}
      </View>
    </View>
  )

  return (
    <TabScreen>
      <FlatList
        ref={list}
        {...tourScroll}
        data={today?.lines ?? []}
        // 아직 그리지 않은 줄로 옮길 때 — 대략 옮긴 뒤 한 번 더(FlatList 가상화)
        onScrollToIndexFailed={(e) => {
          list.current?.scrollToOffset({
            offset: e.averageItemLength * e.index,
            animated: false,
          })
          requestAnimationFrame(() =>
            list.current?.scrollToIndex({ index: e.index, animated: false })
          )
        }}
        keyExtractor={(a) => a.id}
        ListHeaderComponent={head}
        contentContainerStyle={s.list}
        // 둘러보기 「이상 알림」은 칩 줄과 처음 알림 줄들을 함께 밝힌다 — 칩 줄만 짚던 앞 판은 띠 하나만 밝혀 알림이 어디 쌓이는지 보이지 않았다(D-099)
        renderItem={({ item, index }) => (
          <TourTarget id={index < TOUR_LINES ? "alert-filters" : undefined}>
            <AlertCard
              line={item}
              first={index === 0}
              last={index === (today?.lines.length ?? 0) - 1}
              opened={item.id === opened}
              onPress={() =>
                navigation.navigate("control", {
                  ...(item.deviceId === null
                    ? {}
                    : { deviceId: item.deviceId }),
                  ...(item.roomId === null ? {} : { roomId: item.roomId }),
                  at: Date.now(),
                })
              }
            />
          </TourTarget>
        )}
      />
    </TabScreen>
  )
}

/** M-2 위 알림 줄 하나(M-4 — 판정 표 20 NT-12 · NT-15 · NT-17). 놓친 이상이 있으면 그것이 앞 */
function NotifyBar({
  onShown,
}: {
  /** 줄이 보이는지 — 둘러보기가 짚을 곳을 고름 */
  readonly onShown: (shown: boolean) => void
}) {
  const { live } = useApp()
  const { missed } = useLive()
  const [permission, setPermission] = useState<NotifyPermission | undefined>(
    undefined
  )
  const busy = useRef(false)
  useEffect(() => {
    let alive = true
    const check = () =>
      void notifyOs.permission().then((p) => {
        if (alive) setPermission(p)
      })
    check()
    // 설정에서 켜고 돌아오면 다시 본다
    const sub = AppState.addEventListener("change", (a) => {
      if (a === "active") check()
    })
    return () => {
      alive = false
      sub.remove()
    }
  }, [])
  const ask = () =>
    void once(busy, async () => setPermission(await notifyOs.request()))

  let bar: ReactNode = null
  if (missed > 0)
    bar = (
      <Notice
        tone="info"
        text={n.missed(missed)}
        note={n.missedNote}
        testID="notify-missed"
        action={
          <Btn
            label={n.ack}
            variant="outline"
            onPress={() => live.ackMissed()}
          />
        }
      />
    )
  else if (permission === "unsupported")
    bar = (
      <Notice tone="info" text={n.web} note={n.webNote} testID="notify-web" />
    )
  else if (permission === "unavailable")
    bar = (
      <Notice
        tone="info"
        text={n.unavailable}
        note={n.unavailableNote}
        testID="notify-unavailable"
      />
    )
  else if (permission === "undetermined")
    bar = (
      <Notice
        tone="info"
        text={n.offer}
        testID="notify-offer"
        action={
          <Btn
            label={n.enable}
            variant="outline"
            onPress={ask}
            testID="notify-enable"
          />
        }
      />
    )
  else if (permission === "denied")
    bar = (
      <Notice
        tone="warning"
        text={n.denied}
        note={n.deniedNote}
        testID="notify-denied"
        action={
          <Btn
            label={n.openSettings}
            variant="outline"
            onPress={() => void notifyOs.openSettings()}
          />
        }
      />
    )
  const shown = bar !== null
  useEffect(() => onShown(shown), [onShown, shown])
  return bar === null ? null : <View style={s.pad}>{bar}</View>
}

/** 알림 한 줄 — 카드형 목록의 줄(한 상자 안 · 줄 사이 구분선 · kui ListRow: 배지 + 제목 / 설명 줄) */
function AlertCard({
  line,
  first,
  last,
  opened,
  onPress,
}: {
  readonly line: AlertLine
  readonly first: boolean
  readonly last: boolean
  /** 운영체제 알림을 눌러 연 줄(NT-7) */
  readonly opened: boolean
  readonly onPress: () => void
}) {
  const go = line.deviceId !== null || line.roomId !== null
  return (
    <Pressable
      accessibilityRole={go ? "button" : "text"}
      accessibilityHint={
        line.deviceId !== null
          ? t.goDevice(line.where)
          : go
            ? t.goRoom(line.place)
            : undefined
      }
      onPress={go ? onPress : undefined}
      testID={`alert-${line.id}`}
      aria-current={opened ? "true" : undefined}
      style={({ pressed }) => [
        s.row,
        first ? s.first : s.next,
        last && s.last,
        opened && s.opened,
        pressed && go && s.pressed,
      ]}
    >
      <View style={s.rowHead}>
        <Badge
          tone={line.state === "resolved" ? "neutral" : line.severity}
          text={t.severity[line.severity]}
          testID={`severity-${line.id}`}
        />
        <Txt role="control">{line.title}</Txt>
      </View>
      <Txt variant="small" muted>
        {`${line.where} · ${line.time}`}
      </Txt>
      <Txt variant="small" muted>
        {line.stateText}
      </Txt>
      {line.extra !== null && (
        <Txt variant="small" muted>
          {line.extra}
        </Txt>
      )}
      {line.note !== null && (
        <Txt variant="small" muted testID={`note-${line.id}`}>
          {line.note}
        </Txt>
      )}
      {line.local && (
        <Txt variant="small" muted>
          {t.local}
        </Txt>
      )}
    </Pressable>
  )
}

const s = StyleSheet.create({
  head: { gap: size["c-g"], paddingBottom: size["c-g"] },
  pad: { paddingHorizontal: size.gut, gap: size["c-g"] },
  list: {
    paddingBottom: size.sec,
    backgroundColor: ink.background,
  },
  row: {
    marginHorizontal: size.gut,
    backgroundColor: ink.surface,
    borderColor: ink.border,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingVertical: size["row-py"],
    paddingHorizontal: size["card-p"],
    gap: gap["space-1"],
  },
  first: {
    borderTopWidth: 1,
    borderTopLeftRadius: corner["card-r"],
    borderTopRightRadius: corner["card-r"],
  },
  next: { borderTopWidth: 1, borderTopColor: ink.separator },
  last: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: corner["card-r"],
    borderBottomRightRadius: corner["card-r"],
  },
  pressed: { backgroundColor: ink.press },
  opened: { backgroundColor: ink["nav-active"] },
  rowHead: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    rowGap: gap["space-1"],
    columnGap: gap["space-2"],
  },
})
