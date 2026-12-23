// M-3 회의실 예약과 QR 입장권 — 위 줄 → 「오늘」 카드(가장 가까운 내 예약 · QR · 「연장」 「취소」) → 내 예약 목록(날짜 묶음) → 「예약하기」 아래 시트(판정 표 15 MB-38-MB-44)
// 예약은 REST(api `.`) · 규칙 · 겹침은 서버가 판정 · 연결 끊김 동안에도 열어 둠(MB-43) · 로컬 시뮬레이션 중에는 잠금
// QR은 예약 ID와 만료 시각만 담은 표시용(MB-40 · 정할 것 14 — react-native-qrcode-svg)
import { roomNameOf } from "@vso/realtime"
import { seoulDate, toSeoulIso } from "@vso/core"
import { useRef, useState, type ComponentRef } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import QRCode from "react-native-qrcode-svg"
import { useApp, useLive, useNow } from "../context.tsx"
import { messages } from "../messages.ts"
import { msHourMinute } from "../model/format.ts"
import {
  EXTEND_MIN,
  LENGTHS_MIN,
  bookingOpen,
  byDay,
  dayChoices,
  dayLabel,
  earliestStart,
  lineOf,
  myReservations,
  roomErrorOf,
  shiftStart,
  ticketGone,
  ticketPayload,
  todayCard,
  type MyLine,
} from "../model/rooms.ts"
import {
  useCancelReservation,
  useCreateReservation,
  useExtendReservation,
  useReservations,
} from "../query.ts"
import { gap, ink, size } from "../theme.ts"
import {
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
  const now = useNow()
  const list = useReservations(api)
  const create = useCreateReservation(api)
  const extend = useExtendReservation(api)
  const cancel = useCancelReservation(api)
  const data = state.snap.data
  const local = state.snap.mode.kind === "local"

  const [result, setResult] = useState<Result | undefined>(undefined)
  const [held, setHeld] = useState<Held | undefined>(undefined)
  const [booking, setBooking] = useState(false)
  /** 예약하기 시트 안의 거절 · 오류 — 결과 글이 시트 뒤에 깔리지 않게 시트에 보인다 */
  const [sheetError, setSheetError] = useState<string | undefined>(undefined)

  const roomName = (id: string) => roomNameOf(data, id, messages.unknownRoom)
  const lines =
    list.data === undefined
      ? []
      : myReservations(list.data.reservations, session.account.userId).map(
          (r) => lineOf(r, roomName)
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

  const fail = (e: unknown) =>
    setResult({ tone: "danger", text: t.errors[roomErrorOf(e)] })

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
            <TourTarget id="mine" style={s.pad}>
              {shown !== undefined && (
                <TodayCard
                  line={shown}
                  gone={gone && card === undefined}
                  local={local}
                  busy={extend.isPending || cancel.isPending}
                  onExtend={() => void doExtend(shown)}
                  onCancel={() => void doCancel(shown)}
                />
              )}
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
                        <View style={s.buttons}>
                          <View style={s.cell}>
                            <Btn
                              label={t.extend}
                              testID={`extend-${l.id}`}
                              variant="outline"
                              disabled={
                                local || extend.isPending || cancel.isPending
                              }
                              onPress={() => void doExtend(l)}
                              wide
                            />
                          </View>
                          <View style={s.cell}>
                            <Btn
                              label={t.cancel}
                              variant="outline"
                              disabled={
                                local || extend.isPending || cancel.isPending
                              }
                              onPress={() => void doCancel(l)}
                              wide
                            />
                          </View>
                        </View>
                      </Card>
                    ))}
                  </View>
                ))
              )}
            </TourTarget>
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
    </TabScreen>
  )
}

function TodayCard({
  line,
  gone,
  local,
  busy,
  onExtend,
  onCancel,
}: {
  readonly line: MyLine
  readonly gone: boolean
  readonly local: boolean
  readonly busy: boolean
  readonly onExtend: () => void
  readonly onCancel: () => void
}) {
  return (
    <Card testID="today-card">
      <Txt variant="section" accessibilityRole="header">
        {t.today}
      </Txt>
      <Txt role="strong">{t.ticketFor(line.room, line.time)}</Txt>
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
          <View style={s.buttons}>
            <View style={s.cell}>
              <Btn
                label={t.extend}
                disabled={local || busy}
                onPress={onExtend}
                testID="today-extend"
                wide
              />
            </View>
            <View style={s.cell}>
              <Btn
                label={t.cancel}
                variant="outline"
                disabled={local || busy}
                onPress={onCancel}
                testID="today-cancel"
                wide
              />
            </View>
          </View>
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
  const [day, setDay] = useState<string>(() => seoulDate(now))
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
  stack: { gap: size["c-g"] },
  buttons: { flexDirection: "row", gap: size["c-g"] },
  cell: { flex: 1 },
  qr: {
    alignSelf: "center",
    padding: size["c-g"],
    backgroundColor: ink.surface,
  },
})
