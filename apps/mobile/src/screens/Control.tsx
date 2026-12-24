// M-1 기기 제어 — 위 줄 → 방 고르기 칩 → 방 단위 「모두 켜기」 · 「모두 끄기」 → 기기 타일 두 열(이름 · 보고한 상태 · 값 · 전원 Switch) → 고른 기기 아래 시트(판정 표 15 MB-22-MB-29 · MB-79 · MB-80)
// 방 단위 제어(I2 — 웹 W-2 방 카드와 같은 규칙): 고른 방의 제어 기기마다 목표 상태 명령을 하나씩 · 진행은 기기마다(타일) · 다 끝나면 요약 한 줄
// 명령 진행은 보고 상태와 다른 자리(MB-23) · 반영 확인은 기기 보고로만 · 누른 쪽 화면이 먼저 바꾸지 않는다
// 접근성 알림은 명령 결과 한 줄만(MB-29 — 값 자리에 라이브 영역을 두지 않음)
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs"
import { SETPOINT_MAX, SETPOINT_MIN, type Target } from "@vso/core"
import type { SendResult } from "@vso/realtime"
import { useEffect, useRef, useState, type ComponentRef } from "react"
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native"
import { useApp, useLive, useNow } from "../context.tsx"
import { messages } from "../messages.ts"
import { connectionLine } from "../model/connection.ts"
import {
  SETPOINT_RANGE,
  SHARED,
  batchSummary,
  commandView,
  latestCommand,
  roomChoices,
  sameTarget,
  setpointSteps,
  summaryLine,
  tilesFor,
  type CommandView,
  type RoomBatch,
  type Tile,
} from "../model/control.ts"
import type { TabParams } from "../nav.ts"
import { gap, ink, size } from "../theme.ts"
import {
  Badge,
  Btn,
  Card,
  Chip,
  ChipRow,
  Notice,
  Sheet,
  Skeleton,
  StateBox,
  Txt,
  toneColor,
} from "../ui/parts.tsx"
import { TabScreen, TopBar } from "../ui/top.tsx"
import { TourTarget, useTourScroll } from "../ui/tour.tsx"

const t = messages.control

const DONE: ReadonlySet<string> = new Set([
  "applied",
  "timedOut",
  "failed",
  "unknown",
])

type NotSent = {
  readonly deviceId: string
  readonly reason: Exclude<SendResult, { ok: true }>["reason"]
}

export function ControlScreen({
  route,
}: BottomTabScreenProps<TabParams, "control">) {
  const { live } = useApp()
  const state = useLive()
  const now = useNow()
  const { snap } = state
  const data = snap.data
  const line = connectionLine(snap, now, state.receivedAt)
  const locked = line.locks || snap.controlsLocked
  const local = snap.mode.kind === "local"

  const [room, setRoom] = useState<string | undefined>(undefined)
  const [open, setOpen] = useState<string | undefined>(undefined)
  const [notSent, setNotSent] = useState<NotSent | undefined>(undefined)
  // 방 단위로 낸 마지막 묶음(I2) — 손잡이는 다시 그리기 전의 빠른 두 번 누름을 막는다(기기마다 명령 하나 — W2-55 라)
  const [batch, setBatch] = useState<RoomBatch | undefined>(undefined)
  const batchRef = useRef<RoomBatch | undefined>(undefined)

  // 알림에서 넘어옴 — 그 기기의 방을 고르고 시트를 연다
  const param = route.params
  useEffect(() => {
    if (param === undefined || data === undefined) return
    const device =
      param.deviceId === undefined
        ? undefined
        : data.devices.get(param.deviceId)
    const target =
      device !== undefined ? (device.roomId ?? SHARED) : param.roomId
    if (target !== undefined) setRoom(target)
    if (device !== undefined) setOpen(device.id)
    // 같은 값으로 다시 넘어와도 열리게 — at이 바뀔 때마다
  }, [param?.at])

  const choices = data === undefined ? [] : roomChoices(data)
  const picked =
    room !== undefined && choices.some((c) => c.key === room)
      ? room
      : choices[0]?.key
  const tiles =
    data === undefined || picked === undefined ? [] : tilesFor(data, picked)

  const viewOf = (tile: Tile): CommandView | undefined => {
    const latest = latestCommand(tile.id, snap.commands, snap.localCommands)
    return latest === undefined
      ? undefined
      : commandView(latest.rec, tile.reported, latest.local)
  }

  // 명령 결과가 끝 상태로 바뀌면 한 번 읽는다
  const announced = useRef(new Map<string, string>())
  useEffect(() => {
    if (data === undefined) return
    for (const tile of tiles) {
      const v = viewOf(tile)
      if (v === undefined || !DONE.has(v.status)) continue
      const key = `${v.commandId}:${v.status}`
      if (announced.current.get(tile.id) === key) continue
      const first = !announced.current.has(tile.id)
      announced.current.set(tile.id, key)
      if (!first || Date.now() - v.statusAt < TICK_RECENT_MS)
        AccessibilityInfo.announceForAccessibility(
          t.announced(tile.name, v.line)
        )
    }
  })

  const send = (deviceId: string, target: Target): boolean => {
    const r = live.sendCommand(deviceId, target)
    setNotSent(r.ok ? undefined : { deviceId, reason: r.reason })
    return r.ok
  }

  const sendRoom = (target: Target) => {
    if (picked === undefined || tiles.length === 0) return
    const now = live.getState().snap
    const prev = batchRef.current
    if (
      prev !== undefined &&
      prev.room === picked &&
      batchSummary(prev, now.commands, now.localCommands).pending > 0
    )
      return
    const at = Date.now()
    const entries = tiles.map((tile) => {
      const r = live.sendCommand(tile.id, target)
      return r.ok
        ? { deviceId: tile.id, commandId: r.commandId }
        : { deviceId: tile.id }
    })
    const next: RoomBatch = { room: picked, target, at, entries }
    batchRef.current = next
    setBatch(next)
    setNotSent(undefined)
  }
  const shownBatch = batch?.room === picked ? batch : undefined
  const roomSum =
    shownBatch === undefined
      ? undefined
      : batchSummary(shownBatch, snap.commands, snap.localCommands)
  const roomLine = roomSum === undefined ? null : summaryLine(roomSum)
  const roomBusy = (target: Target) =>
    shownBatch !== undefined &&
    roomSum !== undefined &&
    roomSum.pending > 0 &&
    sameTarget(shownBatch.target, target)

  const openTile = tiles.find((x) => x.id === open)
  // 둘러보기(D-081)가 짚을 곳을 보이게 스크롤
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const tourScroll = useTourScroll("control", (y) =>
    scroll.current?.scrollTo({ y, animated: false })
  )

  return (
    <TabScreen>
      <ScrollView
        ref={scroll}
        contentContainerStyle={s.body}
        stickyHeaderIndices={[0]}
        {...tourScroll}
      >
        <TopBar title={t.title} />
        {data === undefined ? (
          state.stateFailed ? null : (
            <View style={s.pad}>
              <Skeleton rows={SKELETON_ROWS} label={t.loading} />
            </View>
          )
        ) : choices.length === 0 ? (
          <View style={s.pad}>
            <StateBox
              title={t.empty}
              text={t.emptyHint}
              testID="control-empty"
            />
          </View>
        ) : (
          <>
            <TourTarget id="room-chips">
              <ChipRow label={t.rooms}>
                {choices.map((c) => (
                  <Chip
                    key={c.key}
                    label={c.name}
                    selected={c.key === picked}
                    onPress={() => setRoom(c.key)}
                    testID={`room-${c.key}`}
                  />
                ))}
              </ChipRow>
            </TourTarget>
            <View style={s.pad}>
              {tiles.length > 0 && (
                <View
                  style={s.buttons}
                  role="group"
                  aria-label={t.room.label(
                    choices.find((c) => c.key === picked)?.name ?? ""
                  )}
                  testID="room-buttons"
                >
                  <View style={s.cell}>
                    <Btn
                      label={t.room.allOn}
                      variant="outline"
                      disabled={locked}
                      busy={roomBusy({ power: "on" })}
                      onPress={() => sendRoom({ power: "on" })}
                      testID="room-on"
                      wide
                    />
                  </View>
                  <View style={s.cell}>
                    <Btn
                      label={t.room.allOff}
                      variant="outline"
                      disabled={locked}
                      busy={roomBusy({ power: "off" })}
                      onPress={() => sendRoom({ power: "off" })}
                      testID="room-off"
                      wide
                    />
                  </View>
                </View>
              )}
              {roomLine !== null && (
                <Notice
                  tone={roomLine.tone}
                  text={roomLine.text}
                  live
                  testID="room-summary"
                />
              )}
              {tiles.length === 0 ? (
                <StateBox title={t.roomEmpty} />
              ) : (
                pairs(tiles).map((row, r) => (
                  <View key={row[0].id} style={s.row}>
                    {row.map((tile, i) => (
                      <DeviceTile
                        key={tile.id}
                        tour={r === 0 && i === 0}
                        tile={tile}
                        view={viewOf(tile)}
                        locked={locked}
                        notSent={
                          notSent?.deviceId === tile.id
                            ? notSent.reason
                            : undefined
                        }
                        onOpen={() => setOpen(tile.id)}
                        onSend={(target) => send(tile.id, target)}
                      />
                    ))}
                    {row.length === 1 && <View style={s.cell} />}
                  </View>
                ))
              )}
              {local && <Notice tone="info" text={t.local} />}
            </View>
          </>
        )}
      </ScrollView>
      <Sheet
        open={openTile !== undefined}
        title={openTile?.name ?? ""}
        closeLabel={t.close}
        onClose={() => setOpen(undefined)}
      >
        {openTile !== undefined && (
          <DeviceDetail
            tile={openTile}
            view={viewOf(openTile)}
            locked={locked}
            notSent={
              notSent?.deviceId === openTile.id ? notSent.reason : undefined
            }
            onSend={(target) => send(openTile.id, target)}
            onRetry={(id) => {
              const r = live.retryCommand(id)
              setNotSent(
                r.ok ? undefined : { deviceId: openTile.id, reason: r.reason }
              )
            }}
          />
        )}
      </Sheet>
    </TabScreen>
  )
}

/** 화면을 연 때 이미 끝나 있던 결과는 읽지 않는다(처음 본 기기) — 그 사이 끝난 것만 */
const TICK_RECENT_MS = 2_000
const SKELETON_ROWS = 4

function pairs<T>(xs: readonly T[]): [T, ...T[]][] {
  const out: [T, ...T[]][] = []
  for (let i = 0; i < xs.length; i += 2)
    out.push(xs.slice(i, i + 2) as [T, ...T[]])
  return out
}

/**
 * 전원 Switch(D-068 · 웹 W-2 기기 카드와 같은 개념) — 켜짐 · 꺼짐은 기기가 보고한 상태만(MB-23).
 * 누르면 목표 상태 명령(켜기 · 끄기 — 뒤집는 명령 없음)을 보내고, 그 기기의 마지막 명령이 끝날 때까지(보냄 · 접수됨 · 응답 받음) 다시 보내지 않는다.
 * 보고 없음 · 잠김(끊김 · 동기화하는 중 · 오프라인 모드)이면 끔. 읽는 이름은 기기 이름 · 상태는 Switch가 켜짐/꺼짐으로 읽힘
 */
const WEB_THUMB: object =
  Platform.OS === "web" ? { activeThumbColor: ink["accent-foreground"] } : {}

function PowerSwitch({
  tile,
  locked,
  pending,
  onSend,
}: {
  readonly tile: Tile
  readonly locked: boolean
  readonly pending: boolean
  readonly onSend: (target: Target) => boolean
}) {
  // 다시 그리기 전의 빠른 두 번 누름도 명령 하나(MB-44 꼴) — 진행이 그려지면 풀림
  const sent = useRef(false)
  useEffect(() => {
    if (pending) sent.current = false
  }, [pending])
  const power = tile.reported.power
  return (
    <View style={s.switchRow}>
      <Switch
        value={power === "on"}
        disabled={locked || power === "none"}
        onValueChange={(on) => {
          if (pending || sent.current) return
          sent.current = true
          if (!onSend({ power: on ? "on" : "off" })) sent.current = false
        }}
        accessibilityLabel={tile.name}
        aria-busy={pending}
        trackColor={{ false: ink["field-border"], true: ink.accent }}
        thumbColor={ink["accent-foreground"]}
        // react-native-web은 켜진 손잡이 색을 따로 받는다(형 정의에 없는 웹 전용 속성)
        {...WEB_THUMB}
        ios_backgroundColor={ink["field-border"]}
        // 웹 내보내기의 Switch 높이(기본 20px) — 누르는 대상 24px 이상(MB-17). ios · android는 운영체제 크기
        style={Platform.OS === "web" ? s.switch : undefined}
        testID={`power-${tile.id}`}
      />
    </View>
  )
}

function DeviceTile({
  tour,
  tile,
  view,
  locked,
  notSent,
  onOpen,
  onSend,
}: {
  /** 첫 타일 — 둘러보기가 짚는 곳(D-081 「전원 켜고 끄기」 · 「기기 자세히」) */
  readonly tour: boolean
  readonly tile: Tile
  readonly view: CommandView | undefined
  readonly locked: boolean
  readonly notSent: NotSent["reason"] | undefined
  readonly onOpen: () => void
  readonly onSend: (target: Target) => boolean
}) {
  return (
    // 칸(여백 없음)이 폭을 나누고 카드는 그 안을 채운다 — 카드에 바로 flex 1을 주면 Yoga가 안쪽 여백 · 테두리를 바탕 크기로 먼저 잡아
    // 혼자 남은 마지막 카드가 빈 칸보다 그만큼 넓어졌다(사용자 「2열인데 마지막에 하나있으면 튀어나오고」 · check:mobile-web 「타일 폭」)
    <View style={s.cell}>
      <Card style={s.fill} testID={`tile-${tile.id}`}>
        <TourTarget id={tour ? "tile-open" : undefined}>
          <Pressable
            accessibilityRole="button"
            accessibilityHint={t.detail(tile.name)}
            onPress={onOpen}
            testID={`open-${tile.id}`}
            style={s.tileHead}
          >
            <Txt role="strong">{tile.name}</Txt>
            <Txt variant="section" role="strong" testID={`reported-${tile.id}`}>
              {tile.reported.short}
            </Txt>
            {tile.reported.extra !== null && (
              <Txt variant="small" muted>
                {tile.reported.extra}
              </Txt>
            )}
          </Pressable>
        </TourTarget>
        {tile.fault && (
          <Badge tone="warning" text={t.fault} testID="fault-badge" />
        )}
        <TourTarget id={tour ? "power" : undefined} style={s.detail}>
          <PowerSwitch
            tile={tile}
            locked={locked}
            pending={view?.busy === true}
            onSend={onSend}
          />
          {/* 진행 글 자리는 늘 같은 높이(진행 줄 두 줄 + 까닭 두 줄) — 글만 나타났다 사라진다. 글이 생길 때마다 카드와 아래 줄이
            밀려 움직였다(사용자 「스위치 누를때마다 레이아웃이 움직여서」 · check:mobile-web 「진행 글 자리」). 넘치는 글은 줄임표 · 전체는 시트 */}
          <View style={s.progressSlot} testID={`progress-slot-${tile.id}`}>
            {notSent !== undefined ? (
              <Txt
                variant="small"
                numberOfLines={PROGRESS_LINES * 2}
                style={{ color: toneColor("danger").fg }}
              >
                {t.notSent[notSent]}
              </Txt>
            ) : view !== undefined ? (
              <>
                <Txt
                  variant="small"
                  numberOfLines={PROGRESS_LINES}
                  style={{ color: toneColor(view.tone).fg }}
                  testID={`progress-${tile.id}`}
                >
                  {view.line}
                </Txt>
                {/* 실패 · 시간 초과 · 경고의 까닭(MB-26 — 권한 거절이 타일에서 보이게 · 로컬 안내는 화면 아래 한 줄) */}
                {view.note !== null && !view.local && (
                  <Txt
                    variant="small"
                    numberOfLines={PROGRESS_LINES}
                    style={{ color: toneColor(view.tone).fg }}
                  >
                    {view.note}
                  </Txt>
                )}
              </>
            ) : null}
          </View>
        </TourTarget>
      </Card>
    </View>
  )
}

function DeviceDetail({
  tile,
  view,
  locked,
  notSent,
  onSend,
  onRetry,
}: {
  readonly tile: Tile
  readonly view: CommandView | undefined
  readonly locked: boolean
  readonly notSent: NotSent["reason"] | undefined
  readonly onSend: (target: Target) => boolean
  readonly onRetry: (commandId: string) => void
}) {
  const r = tile.reported
  const steps = setpointSteps(r.setpoint)
  return (
    <View style={s.detail}>
      <Txt variant="section" role="strong">
        {r.short}
      </Txt>
      {r.extra !== null && <Txt>{r.extra}</Txt>}
      <Txt variant="small" muted>
        {r.lastReport === null ? t.noReport : t.lastReport(r.lastReport)}
      </Txt>
      {tile.fault && (
        <Badge tone="warning" text={t.fault} testID="fault-badge" />
      )}
      <PowerSwitch
        tile={tile}
        locked={locked}
        pending={view?.busy === true}
        onSend={onSend}
      />

      {tile.kind === "hvac" && (
        <View style={s.detail}>
          <Txt role="strong">{t.setpoint}</Txt>
          <Txt variant="section">
            {r.setpoint === null ? t.noReport : t.setpointValue(r.setpoint)}
          </Txt>
          <Txt variant="small" muted>
            {SETPOINT_RANGE}
          </Txt>
          <View style={s.buttons}>
            <View style={s.cell}>
              <Btn
                label={t.down(steps.down ?? SETPOINT_MIN)}
                variant="outline"
                disabled={locked || steps.down === null}
                onPress={() =>
                  steps.down !== null && onSend({ setpoint: steps.down })
                }
                testID={`down-${tile.id}`}
                wide
              />
            </View>
            <View style={s.cell}>
              <Btn
                label={t.up(steps.up ?? SETPOINT_MAX)}
                variant="outline"
                disabled={locked || steps.up === null}
                onPress={() =>
                  steps.up !== null && onSend({ setpoint: steps.up })
                }
                testID={`up-${tile.id}`}
                wide
              />
            </View>
          </View>
        </View>
      )}

      <Txt role="strong">{t.progress}</Txt>
      {/* 시트는 아래에 붙어 내용만큼 자란다 — 진행 얼럿이 생기거나 커질 때마다 위의 전원 Switch가 밀려 올라가지 않게 가장 큰 얼럿 자리를 비워 둔다 */}
      <View style={s.detailProgress} testID="detail-progress">
        {notSent !== undefined ? (
          <Notice tone="danger" text={t.notSent[notSent]} />
        ) : view === undefined ? (
          <Txt variant="small" muted>
            {t.noCommand}
          </Txt>
        ) : (
          <Notice
            tone={view.tone}
            text={view.line}
            note={view.note}
            action={
              view.canRetry ? (
                <Btn
                  label={t.retry}
                  variant="outline"
                  disabled={locked}
                  onPress={() => onRetry(view.commandId)}
                />
              ) : undefined
            }
          />
        )}
      </View>
    </View>
  )
}

/** 타일 진행 글 — 진행 줄 · 까닭 각각 몇 줄까지(자리는 둘을 더한 높이로 고정) */
const PROGRESS_LINES = 2
/**
 * 시트 진행 얼럿의 가장 큰 꼴 — 안쪽 여백 위아래 · 테두리 위아래(1px 둘) · 제목 두 줄 · 까닭 두 줄 · 단추 위 사이 · 「다시 시도」 단추.
 * 값은 parts.tsx Notice · Btn과 같은 토큰
 */
const NOTICE_BORDERS = 2
const DETAIL_PROGRESS_MIN =
  size["card-p"] * 2 +
  NOTICE_BORDERS +
  size["b-lh"] * PROGRESS_LINES +
  size["x-lh"] * PROGRESS_LINES +
  gap["space-2"] +
  size["c-h"]

const s = StyleSheet.create({
  body: {
    paddingBottom: size.sec,
    gap: size["c-g"],
    backgroundColor: ink.background,
  },
  pad: { paddingHorizontal: size.gut, gap: size["c-g"] },
  row: { flexDirection: "row", gap: size["c-g"] },
  cell: { flex: 1 },
  fill: { flex: 1 },
  tileHead: { gap: size["ch-py"] },
  buttons: { flexDirection: "row", gap: size["c-g"] },
  detail: { gap: size["c-g"] },
  switchRow: { flexDirection: "row" },
  progressSlot: {
    height: size["x-lh"] * PROGRESS_LINES * 2 + size["ch-py"],
    gap: size["ch-py"],
    overflow: "hidden",
  },
  detailProgress: { minHeight: DETAIL_PROGRESS_MIN },
  switch: { height: gap["space-5"] },
})
