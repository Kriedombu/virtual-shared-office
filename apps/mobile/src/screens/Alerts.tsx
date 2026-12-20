// M-2 이상 알림 — 위 줄 → 거르기 칩 → 카드형 목록(kui List variant="card"의 줄 꼴 — 심각도 배지 · 제목 · 기기 · 방 · 시각 · 상태) → 누르면 그 기기의 M-1(판정 표 15 MB-30-MB-37)
// 알림은 앱이 받은 값으로 core AlertBook이 만든다(D-029) · 「오늘」만(정할 것 13) · 심각도는 색만으로 말하지 않음(글과 함께)
// 목록은 FlatList(하루 200건 — 끊기지 않고 가상화 · MB-37)
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs"
import { useState } from "react"
import { FlatList, Pressable, StyleSheet, View } from "react-native"
import { useLive } from "../context.tsx"
import { messages } from "../messages.ts"
import {
  FILTERS,
  todayLines,
  type AlertFilter,
  type AlertLine,
} from "../model/alerts.ts"
import type { TabParams } from "../nav.ts"
import { corner, gap, ink, size } from "../theme.ts"
import { Badge, Chip, ChipRow, Skeleton, StateBox, Txt } from "../ui/parts.tsx"
import { TabScreen, TopBar } from "../ui/top.tsx"

const t = messages.alerts
const SKELETON_ROWS = 3

export function AlertsScreen({
  navigation,
}: BottomTabScreenProps<TabParams, "alerts">) {
  const state = useLive()
  const [filter, setFilter] = useState<AlertFilter>("all")
  const data = state.snap.data
  const now = state.serverNow ?? Date.now()
  const today =
    data === undefined ? undefined : todayLines(state.alerts, data, now, filter)

  const head = (
    <View style={s.head}>
      <TopBar title={t.title} />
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
      <View style={s.pad}>
        <Txt variant="section" accessibilityRole="header">
          {t.today}
        </Txt>
        <Txt variant="small" muted>
          {t.scope}
        </Txt>
        <Txt variant="small" muted testID="alerts-background">
          {t.background}
        </Txt>
        {data === undefined ? (
          state.stateFailed ? null : (
            <Skeleton rows={SKELETON_ROWS} label={t.loading} />
          )
        ) : today !== undefined && today.todayTotal === 0 ? (
          <StateBox title={t.empty} text={t.howTo} testID="alerts-empty" />
        ) : today !== undefined && today.lines.length === 0 ? (
          <StateBox title={t.filteredEmpty} testID="alerts-filtered-empty" />
        ) : null}
      </View>
    </View>
  )

  return (
    <TabScreen>
      <FlatList
        data={today?.lines ?? []}
        keyExtractor={(a) => a.id}
        ListHeaderComponent={head}
        contentContainerStyle={s.list}
        renderItem={({ item, index }) => (
          <AlertCard
            line={item}
            first={index === 0}
            last={index === (today?.lines.length ?? 0) - 1}
            onPress={() =>
              navigation.navigate("control", {
                ...(item.deviceId === null ? {} : { deviceId: item.deviceId }),
                ...(item.roomId === null ? {} : { roomId: item.roomId }),
                at: Date.now(),
              })
            }
          />
        )}
      />
    </TabScreen>
  )
}

/** 알림 한 줄 — 카드형 목록의 줄(한 상자 안 · 줄 사이 구분선 · kui ListRow: 배지 + 제목 / 설명 줄) */
function AlertCard({
  line,
  first,
  last,
  onPress,
}: {
  readonly line: AlertLine
  readonly first: boolean
  readonly last: boolean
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
      style={({ pressed }) => [
        s.row,
        first ? s.first : s.next,
        last && s.last,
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
  rowHead: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    rowGap: gap["space-1"],
    columnGap: gap["space-2"],
  },
})
