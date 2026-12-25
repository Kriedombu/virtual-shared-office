// M-3 회의실 예약과 QR 입장권 — 위 줄 → 「오늘」 카드(가장 가까운 내 예약 · 상태 · QR · 단추) → 내 예약 목록(날짜 묶음) → 「예약하기」 아래 시트(판정 표 15 MB-38-MB-44)
// 체크인 · 자동 해제 · 지금 끝내기(B4 · B6 · B7 — MB-73-MB-76 · 웹 W3-72-W3-77과 같은 규칙): 상태 배지 「체크인 전 — n분 뒤 자동 해제」(서버 시각) ·
//   「체크인」(체크인 전) · 「지금 끝내기」(시작 뒤 — 확인 시트) · 자동 해제된 예약은 그 시간이 끝날 때까지 「자동 해제」로 남음 ·
//   내 예약의 실시간 사건(수정 순번이 오름)에서 목록을 다시 받음(주기 · 타이머 아님 — DR-7 · DR-14)
// 예약은 REST(api `.`) · 규칙 · 겹침은 서버가 판정 · 연결 끊김 동안에도 열어 둠(MB-43) · 로컬 시뮬레이션 중에는 잠금
// QR은 예약 ID와 만료 시각만 담은 표시용(MB-40 · 정할 것 14 — react-native-qrcode-svg)
import { roomNameOf } from "@vso/realtime"
import { parseInstant, seoulDate, toSeoulIso } from "@vso/core"
import { useRef, useState, type ComponentRef } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import QRCode from "react-native-qrcode-svg"
import { useApp, useLive, useServerNow } from "../context.tsx"
import { messages } from "../messages.ts"
import { msHourMinute } from "../model/format.ts"
import {
  EXTEND_MIN,
  LENGTHS_MIN,
  actionsOf,
  bookingOpen,
  byDay,
  dayChoices,
  dayLabel,
  earliestStart,
  lineOf,
  myReservations,
  roomErrorOf,
  shiftStart,
  statusView,
  ticketGone,
  ticketPayload,
  todayCard,
  type MyLine,
  type RoomAction,
} from "../model/rooms.ts"
import {
  useCancelReservation,
  useCheckInReservation,
  useCreateReservation,
  useExtendReservation,
  useFinishReservation,
  useReservations,
} from "../query.ts"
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
} from "../ui/parts.tsx"
import { TabScreen, TopBar } from "../ui/top.tsx"
import { TourTarget, useTourScroll } from "../ui/tour.tsx"

const t = messages.rooms
const SKELETON_ROWS = 3
const QR_SIZE = gap["space-9"] * 2
const MINUTE_MS = 60_000

type Result = {
  readonly tone: "success" | "warning" | "danger"
  readonly text: string
}
type Held = { readonly line: MyLine; readonly generation: string }

export function RoomsScreen() {
  const { api, session } = useApp()
  const state = useLive()
  // 서버 시각 — 상태 · 남은 분 · 「오늘」 · 예약하기의 가장 이른 칸(규칙은 서버 시계로 판정 — R4)
  const now = useServerNow()
  const list = useReservations(api)
  const create = useCreateReservation(api)
  const extend = useExtendReservation(api)
  const cancel = useCancelReservation(api)
  const checkIn = useCheckInReservation(api)
  const finish = useFinishReservation(api)
  const busy =
    extend.isPending ||
    cancel.isPending ||
    checkIn.isPending ||
    finish.isPending
  const data = state.snap.data
  const local = state.snap.mode.kind === "local"

  const [result, setResult] = useState<Result | undefined>(undefined)
  const [held, setHeld] = useState<Held | undefined>(undefined)
  const [booking, setBooking] = useState(false)
  /** 예약하기 시트 안의 거절 · 오류 — 결과 글이 시트 뒤에 깔리지 않게 시트에 보인다 */
  const [sheetError, setSheetError] = useState<string | undefined>(undefined)
  /** 지금 끝내기 확인 시트(W3-77 ConfirmDialog 짝) */
  const [finishing, setFinishing] = useState<MyLine | undefined>(undefined)

  const roomName = (id: string) => roomNameOf(data, id, messages.unknownRoom)
  const lines =
    list.data === undefined
      ? []
      : myReservations(list.data.reservations, session.account.userId, now).map(
          (r) => lineOf(r, roomName, now)
        )
  const card = todayCard(lines, now)
  // 입장권을 쥔다 — 세대가 바뀌어 그 예약이 사라지면 「쓸 수 없음」(MB-42 · MB-51)
  if (
    card !== undefined &&
    list.data !== undefined &&
    (held === undefined ||
      held.line.id !== card.id ||
      held.line.end !== card.end)
  )
    setHeld({ line: card, generation: list.data.generation })
  const gone =
    held !== undefined &&
    ticketGone({ id: held.line.id, generation: held.generation }, list.data)
  const shown = card ?? (gone ? held?.line : undefined)

  const fail = (e: unknown, op?: "checkIn" | "finish") =>
    setResult({ tone: "danger", text: t.errors[roomErrorOf(e, op)] })

  // 목록을 다시 받는 사건(내 예약의 순번 · 체크인 · 새 예약)은 늘 떠 있는 알림 제공자가 본다(ui/release.tsx `useReservationSync` · D-091)

  const doCheckIn = (line: MyLine) =>
    checkIn.submit({ id: line.id }).then(
      (r) => {
        if (r === undefined) return
        const v = r.reservation
        const at =
          "checkIn" in v && v.checkIn !== null
            ? (parseInstant(v.checkIn.at) ?? now)
            : now
        setResult({
          tone: "success",
          text: t.checkedIn(msHourMinute(at), line.room),
        })
      },
      (e: unknown) => fail(e, "checkIn")
    )
  const doFinish = (line: MyLine) =>
    finish.submit({ id: line.id }).then(
      (r) => {
        setFinishing(undefined)
        if (r === undefined) return
        const end = parseInstant(r.reservation.endAt) ?? now
        setResult({
          tone: "success",
          text: t.finished(
            t.time(msHourMinute(line.start), msHourMinute(end)),
            line.room
          ),
        })
      },
      (e: unknown) => {
        setFinishing(undefined)
        fail(e, "finish")
      }
    )
  const press = (line: MyLine, a: RoomAction) => {
    setResult(undefined)
    if (a === "checkIn") void doCheckIn(line)
    else if (a === "finish") setFinishing(line)
    else if (a === "extend") void doExtend(line)
    else void doCancel(line)
  }

  const doExtend = (line: MyLine) =>
    extend
      .submit({ id: line.id, minutes: EXTEND_MIN })
      .then(
        (r) =>
          r !== undefined && setResult({ tone: "success", text: t.extended }),
        fail
      )
  const doCancel = (line: MyLine) =>
    cancel
      .submit({ id: line.id })
      .then(
        (r) =>
          r !== undefined && setResult({ tone: "success", text: t.cancelled }),
        fail
      )

  // 둘러보기(D-081)가 짚을 곳을 보이게 스크롤
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const tourScroll = useTourScroll("rooms", (y) =>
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
        <View style={s.pad}>
          {result !== undefined && (
            <Notice
              tone={result.tone}
              text={result.text}
              live
              testID="room-result"
            />
          )}
          {local && (
            <Notice tone="info" text={t.localLocked} testID="rooms-local" />
          )}

          {list.isPending ? (
            <Skeleton rows={SKELETON_ROWS} label={t.loading} />
          ) : list.isError ? (
            <StateBox
              title={t.error}
              live
              testID="rooms-error"
              action={
                <Btn
                  label={t.retry}
                  variant="outline"
                  onPress={() => void list.refetch()}
                />
              }
            />
          ) : (
            // 둘러보기 「내 예약과 입장권」(D-081) — 오늘 입장권 · 내 예약 목록
            // 오늘 입장권이 있으면 그 카드만 밝힌다 — 목록까지 감싸던 앞 판은 칸이 화면보다 커서 카드가 밝힌 자리 안에 떴다(D-099)
            <View style={s.pad}>
              {shown !== undefined && (
                <TourTarget id="mine">
                  <TodayCard
                    line={shown}
                    now={now}
                    gone={gone && card === undefined}
                    local={local}
                    busy={busy}
                    onPress={(a) => press(shown, a)}
                  />
                </TourTarget>
              )}
              {/* 오늘 입장권이 없으면 내 예약 머리와 목록(큰 칸은 카드와 겹친 몫을 잘라 냄) */}
              <TourTarget
                id={shown === undefined ? "mine" : undefined}
                style={s.part}
              >
                <Txt variant="section" accessibilityRole="header">
                  {t.mine}
                </Txt>
                {lines.length === 0 ? (
                  <StateBox
                    title={t.empty}
                    text={t.emptyHint}
                    testID="rooms-empty"
                  />
                ) : (
                  byDay(lines).map((group) => (
                    <View key={group.day} style={s.stack}>
                      <Txt role="strong">{t.day(dayLabel(group.day, now))}</Txt>
                      {group.lines.map((l) => (
                        <Card key={l.id} testID={`mine-${l.id}`}>
                          <Txt role="strong">{l.room}</Txt>
                          <Txt variant="small">{l.time}</Txt>
                          <StatusBadge
                            line={l}
                            now={now}
                            testID={`status-${l.id}`}
                          />
                          <Actions
                            line={l}
                            disabled={local || busy}
                            prefix=""
                            onPress={(a) => press(l, a)}
                          />
                        </Card>
                      ))}
                    </View>
                  ))
                )}
              </TourTarget>
            </View>
          )}
          <TourTarget id="book-open">
            <Btn
              label={t.book}
              disabled={
                !bookingOpen({
                  mode: local ? "local" : "server",
                  loaded: data !== undefined,
                })
              }
              onPress={() => {
                setResult(undefined)
                setSheetError(undefined)
                setBooking(true)
              }}
              testID="book-open"
              wide
            />
          </TourTarget>
        </View>
      </ScrollView>
      {data !== undefined && (
        <BookSheet
          open={booking}
          now={now}
          rooms={[...data.rooms.values()]
            .map((r) => ({ id: r.id, name: r.name }))
            .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))}
          busy={create.isPending}
          error={sheetError}
          onClose={() => setBooking(false)}
          onConfirm={(input) => {
            setSheetError(undefined)
            void create.submit(input).then(
              (r) => {
                if (r === undefined) return
                setBooking(false)
                setResult({ tone: "warning", text: t.createdWarn })
              },
              (e: unknown) => setSheetError(t.errors[roomErrorOf(e)])
            )
          }}
        />
      )}
      <Sheet
        open={finishing !== undefined}
        title={
          finishing === undefined
            ? ""
            : t.finishTitle(finishing.time, finishing.room)
        }
        closeLabel={t.closeSheet}
        onClose={() => setFinishing(undefined)}
        footer={
          <View style={s.buttons}>
            <View style={s.cell}>
              <Btn
                label={t.keepGoing}
                variant="outline"
                onPress={() => setFinishing(undefined)}
                testID="finish-keep"
                wide
              />
            </View>
            <View style={s.cell}>
              <Btn
                label={finish.isPending ? t.busy : t.finish}
                busy={finish.isPending}
                onPress={() =>
                  finishing !== undefined && void doFinish(finishing)
                }
                testID="finish-confirm"
                wide
              />
            </View>
          </View>
        }
      >
        <Txt>{t.finishNote}</Txt>
      </Sheet>
    </TabScreen>
  )
}

/** 상태 배지 — 글과 색 함께(색만으로 가르지 않음 — B6) · 남은 분은 값 자리라 라이브 영역 밖(MB-29) */
function StatusBadge({
  line,
  now,
  testID,
}: {
  readonly line: MyLine
  readonly now: number
  readonly testID: string
}) {
  const v = statusView(line, now)
  return (
    <View style={s.badgeRow}>
      <Badge tone={v.tone} text={v.text} testID={testID} />
    </View>
  )
}

const ACTION_LABEL: Readonly<Record<RoomAction, string>> = {
  checkIn: t.checkIn,
  finish: t.finish,
  extend: t.extend,
  cancel: t.cancel,
}
/** testID — 오늘 카드는 「today-」, 목록은 「<단추>-<예약 ID>」(앞서 쓰던 extend- 그대로) */
const ACTION_ID: Readonly<Record<RoomAction, string>> = {
  checkIn: "checkin",
  finish: "finish",
  extend: "extend",
  cancel: "cancel",
}

/**
 * 상태마다 고를 수 있는 단추 — 두 칸씩(체크인 · 지금 끝내기 줄 → 연장 · 취소 줄).
 * 채운 단추는 하나: 체크인이 있으면 체크인, 없으면 오늘 카드의 연장(앞서와 같음) · 목록은 모두 테두리
 */
function Actions({
  line,
  disabled,
  prefix,
  onPress,
}: {
  readonly line: MyLine
  readonly disabled: boolean
  /** 오늘 카드면 "today" — testID 「today-extend」 · 목록이면 "" — 「extend-<ID>」 */
  readonly prefix: string
  readonly onPress: (a: RoomAction) => void
}) {
  const actions = actionsOf(line)
  const primary: RoomAction | undefined = actions.includes("checkIn")
    ? "checkIn"
    : prefix === ""
      ? undefined
      : "extend"
  // 새 단추 줄(체크인 · 지금 끝내기)과 앞서 있던 줄(연장 · 취소)을 나눔 — 사용 중이면 「지금 끝내기」 혼자 한 줄
  const rows = [
    actions.filter((a) => a === "checkIn" || a === "finish"),
    actions.filter((a) => a === "extend" || a === "cancel"),
  ].filter((row) => row.length > 0)
  return (
    <>
      {rows.map((row) => (
        <View key={row.join(",")} style={s.buttons}>
          {row.map((a) => (
            <View key={a} style={s.cell}>
              <Btn
                label={ACTION_LABEL[a]}
                variant={a === primary ? "primary" : "outline"}
                disabled={disabled}
                onPress={() => onPress(a)}
                testID={
                  prefix === ""
                    ? `${ACTION_ID[a]}-${line.id}`
                    : `${prefix}-${ACTION_ID[a]}`
                }
                wide
              />
            </View>
          ))}
          {row.length === 1 && <View style={s.cell} />}
        </View>
      ))}
    </>
  )
}

function TodayCard({
  line,
  now,
  gone,
  local,
  busy,
  onPress,
}: {
  readonly line: MyLine
  readonly now: number
  readonly gone: boolean
  readonly local: boolean
  readonly busy: boolean
  readonly onPress: (a: RoomAction) => void
}) {
  return (
    <Card testID="today-card">
      <Txt variant="section" accessibilityRole="header">
        {t.today}
      </Txt>
      <Txt role="strong">{t.ticketFor(line.room, line.time)}</Txt>
      {!gone && <StatusBadge line={line} now={now} testID="today-status" />}
      {gone ? (
        <Notice tone="danger" text={t.ticketGone} live testID="ticket-gone" />
      ) : (
        <>
          {local && <Notice tone="info" text={t.ticketLocal} />}
          <View
            style={s.qr}
            // QR은 그림 하나(이름 = 「입장권」 — MB-57 axe aria-prohibited-attr)
            role="img"
            accessibilityLabel={t.ticket}
            accessible
            testID="ticket-qr"
          >
            <QRCode
              value={ticketPayload(line)}
              size={QR_SIZE}
              color={ink.foreground}
              backgroundColor={ink.surface}
            />
          </View>
          <Txt variant="small">{t.ticketNo(line.id)}</Txt>
          <Txt variant="small">{t.ticketUntil(msHourMinute(line.end))}</Txt>
          <Txt variant="small" muted>
            {t.ticketDisplayOnly}
          </Txt>
          <Actions
            line={line}
            disabled={local || busy}
            prefix="today"
            onPress={onPress}
          />
        </>
      )}
    </Card>
  )
}

function BookSheet({
  open,
  now,
  rooms,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  readonly open: boolean
  readonly now: number
  readonly rooms: readonly { readonly id: string; readonly name: string }[]
  readonly busy: boolean
  readonly error: string | undefined
  readonly onClose: () => void
  readonly onConfirm: (input: {
    roomId: string
    startAt: string
    endAt: string
  }) => void
}) {
  const days = dayChoices(now)
  const [room, setRoom] = useState<string | undefined>(undefined)
  const [picked, setDay] = useState<string>(() => days[0] ?? seoulDate(now))
  // 시트를 연 채 자정 · 오늘 마지막 칸을 넘기면 고른 날이 선택지에서 빠진다 → 첫 날(D-091)
  const day = days.includes(picked) ? picked : (days[0] ?? picked)
  const [start, setStart] = useState<number | undefined>(undefined)
  const [length, setLength] = useState<number>(
    LENGTHS_MIN[1] ?? LENGTHS_MIN[0]!
  )
  const roomId = room ?? rooms[0]?.id
  const at = start ?? earliestStart(day, now)
  return (
    <Sheet
      open={open}
      title={t.bookTitle}
      closeLabel={t.closeSheet}
      onClose={onClose}
      footer={
        <Btn
          label={busy ? t.busy : t.confirm}
          busy={busy}
          disabled={roomId === undefined}
          onPress={() =>
            roomId !== undefined &&
            onConfirm({
              roomId,
              startAt: toSeoulIso(at),
              endAt: toSeoulIso(at + length * MINUTE_MS),
            })
          }
          testID="book-confirm"
          wide
        />
      }
    >
      {error !== undefined && (
        <Notice tone="danger" text={error} live testID="book-error" />
      )}
      <Txt role="strong">{t.room}</Txt>
      <ChipRow label={t.room} inSheet>
        {rooms.map((r) => (
          <Chip
            key={r.id}
            label={r.name}
            selected={r.id === roomId}
            onPress={() => setRoom(r.id)}
            testID={`book-room-${r.id}`}
          />
        ))}
      </ChipRow>
      <Txt role="strong">{t.date}</Txt>
      <ChipRow label={t.date} inSheet>
        {days.map((d) => (
          <Chip
            key={d}
            label={dayLabel(d, now)}
            selected={d === day}
            testID={`book-day-${d}`}
            onPress={() => {
              setDay(d)
              setStart(undefined)
            }}
          />
        ))}
      </ChipRow>
      <Txt role="strong">{t.start}</Txt>
      <Txt testID="book-start">
        {t.startValue(dayLabel(day, now), msHourMinute(at))}
      </Txt>
      <View style={s.buttons}>
        <View style={s.cell}>
          <Btn
            label={t.earlier}
            variant="outline"
            onPress={() => setStart(shiftStart(at, -1, day, now))}
            wide
          />
        </View>
        <View style={s.cell}>
          <Btn
            label={t.later}
            variant="outline"
            onPress={() => setStart(shiftStart(at, 1, day, now))}
            wide
          />
        </View>
      </View>
      <Txt role="strong">{t.length}</Txt>
      <ChipRow label={t.length} inSheet>
        {LENGTHS_MIN.map((m) => (
          <Chip
            key={m}
            label={t.minutes(m)}
            selected={m === length}
            onPress={() => setLength(m)}
          />
        ))}
      </ChipRow>
    </Sheet>
  )
}

const s = StyleSheet.create({
  body: {
    paddingBottom: size.sec,
    gap: size["c-g"],
    backgroundColor: ink.background,
  },
  pad: { paddingHorizontal: size.gut, gap: size.k },
  part: { gap: size.k },
  stack: { gap: size["c-g"] },
  buttons: { flexDirection: "row", gap: size["c-g"] },
  cell: { flex: 1 },
  badgeRow: { flexDirection: "row" },
  qr: {
    alignSelf: "center",
    padding: size["c-g"],
    backgroundColor: ink.surface,
  },
})
