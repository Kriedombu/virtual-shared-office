// 개발 전용 견본 쪽 — packages/ui 부품 아홉을 한 쪽에(판정 표 06 U-13 · U-15 · U-16). 어느 앱 번들에도 들어가지 않는다
// data-pair: 간격 대조표(U-15)가 재는 짝 — 직접 만든 부품과 kriedombu-ui 짝을 같은 폭(Columns)으로 나란히
// data-pair="extra": 덧표시 있음 · 없음의 표시 폭(U-3) · data-cap: 도면 칸 높이 상한(U-3 — 칸 안에서 세로 스크롤)
import {
  Button,
  Columns,
  IconButton,
  OverviewPage,
  PlainFrame,
  Prose,
  SectionHead,
  Stack,
  StatTiles,
  StatusBadge,
  StatusLine,
  TextLink,
} from "kriedombu-ui"
import { AirVent, Lightbulb, Plug, Zap } from "lucide-react"
import { useState, type ReactNode } from "react"
import {
  ActionDenied,
  CommandProgress,
  ConnectionNotice,
  ControlLock,
  DeviceMarker,
  FloorPlan,
  LiveStatTiles,
  OccupancyStatus,
  PlanSpot,
  SharedDemoAlert,
  SharedDemoPanel,
  SharedDemoStrip,
  SignInRequired,
  SyncingNotice,
  toneMap,
  useControlLock,
} from "../src/index.ts"
import { messages as m } from "./messages.ts"

// 앱이 core 타입으로 만들 대응 표의 흉내(견본은 core에 기대지 않음 — 합성 유니언)
type Step =
  | "sent"
  | "accepted"
  | "responded"
  | "applied"
  | "failed"
  | "timedOut"
  | "unknown"
const stepTone = toneMap<Step>({
  sent: "info",
  accepted: "info",
  responded: "info",
  applied: "success",
  failed: "danger",
  timedOut: "warning",
  unknown: "neutral",
})
const STEPS: readonly (readonly [Step, string, boolean])[] = [
  ["sent", m.sent, true],
  ["accepted", m.accepted, true],
  ["responded", m.responded, true],
  ["applied", m.applied, false],
  ["failed", m.failed, false],
  ["timedOut", m.timedOut, false],
  ["unknown", m.unknown, false],
]

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack gap="item">
      <SectionHead title={title} />
      {children}
    </Stack>
  )
}

function LockedTurnOn() {
  const locked = useControlLock()
  return <Button isDisabled={locked}>{m.turnOn}</Button>
}

/** 도면 그림 — 방 넷(테두리는 테마 역할 색) */
function Rooms() {
  const rooms = [
    [0, 0],
    [600, 0],
    [0, 400],
    [600, 400],
  ] as const
  return (
    <>
      {rooms.map(([x, y]) => (
        <rect
          key={`${x}-${y}`}
          x={x}
          y={y}
          width={600}
          height={400}
          fill="var(--surface)"
          stroke="var(--border)"
        />
      ))}
    </>
  )
}

export function Sample() {
  const [picked, setPicked] = useState<string | null>(null)
  const icon16 = { size: 16, "aria-hidden": true } as const
  return (
    <PlainFrame>
      <OverviewPage
        width="full"
        header={{ title: m.title, description: m.description }}
      >
        <Section title={m.sharedHead}>
          <SharedDemoPanel t={{ text: m.sharedText, reset: m.sharedReset }}>
            <Prose>
              <p>{m.sharedGuide}</p>
            </Prose>
          </SharedDemoPanel>
          <SharedDemoStrip
            t={{
              label: m.sharedLabel,
              text: m.sharedText,
              shortText: m.sharedShort,
            }}
          />
          <SharedDemoAlert
            title={m.sharedAlertTitle}
            description={m.sharedText}
            shortDescription={m.sharedShort}
          />
        </Section>

        <Section title={m.connectionHead}>
          <ConnectionNotice view={{ kind: "server", title: m.server }} />
          <ConnectionNotice
            view={{
              kind: "local",
              title: m.localTitle,
              reason: m.localReason,
              note: m.localNote,
            }}
          />
          <ConnectionNotice
            view={{
              kind: "offline",
              title: m.offlineTitle,
              reason: m.offlineReason,
              retryInMs: 7200,
              retryText: m.retry,
            }}
          />
        </Section>

        <Section title={m.syncHead}>
          <SyncingNotice syncing title={m.syncTitle} note={m.syncNote} />
          <ControlLock locked>
            <LockedTurnOn />
          </ControlLock>
        </Section>

        <Section title={m.statsHead}>
          <div data-pair="stat">
            <Columns>
              <div data-pair-side="ui">
                <LiveStatTiles
                  label={m.statsLabel}
                  stats={[
                    {
                      id: "power",
                      label: m.power,
                      value: 12345.6,
                      unit: "kW",
                      lastSeen: m.lastSeen,
                    },
                  ]}
                />
              </div>
              <div data-pair-side="kui">
                <StatTiles
                  label={m.pairStatsLabel}
                  tiles={[
                    {
                      id: "power",
                      label: m.power,
                      value: 12345.6,
                      unit: "kW",
                      hint: m.lastSeen,
                    },
                  ]}
                />
              </div>
            </Columns>
          </div>
          <div data-overflow="">
            <LiveStatTiles
              label={m.statsLabel}
              stats={[
                { id: "power", label: m.power, value: null, unit: "kW" },
                {
                  id: "pm",
                  label: m.pm,
                  value: 82,
                  unit: "㎍/㎥",
                  alert: m.overLimit,
                  lastSeen: m.lastSeen,
                },
                {
                  id: "long",
                  label: m.longStat,
                  value: 23.5,
                  unit: "℃",
                  disconnected: m.disconnected,
                  alert: m.overLimit,
                  lastSeen: m.lastSeenOld,
                },
              ]}
            />
          </div>
        </Section>

        <Section title={m.planHead}>
          <div data-overflow="">
            <FloorPlan
              label={m.plan}
              width={1200}
              height={800}
              drawing={<Rooms />}
            >
              <PlanSpot x={300} y={200}>
                <DeviceMarker
                  name={m.light}
                  reported={{ tone: "success", text: m.on, dot: "filled" }}
                  icon={<Lightbulb {...icon16} />}
                  onPress={() => setPicked(m.light)}
                />
              </PlanSpot>
              <PlanSpot x={900} y={200}>
                <DeviceMarker
                  name={m.hvac}
                  reported={{ tone: "neutral", text: m.off, dot: "hollow" }}
                  icon={<AirVent {...icon16} />}
                  extra={{ icon: <Zap {...icon16} />, text: m.fault }}
                  onPress={() => setPicked(m.hvac)}
                />
              </PlanSpot>
              <PlanSpot x={600} y={600}>
                <DeviceMarker
                  name={m.outlet}
                  reported={{ tone: "neutral", text: m.noReport, dot: "dash" }}
                  icon={<Plug {...icon16} />}
                  onPress={() => setPicked(m.outlet)}
                />
              </PlanSpot>
            </FloorPlan>
          </div>
          <StatusLine data-picked="">
            {picked ? m.picked(picked) : m.pickNone}
          </StatusLine>
        </Section>

        <Section title={m.capHead}>
          <div data-cap="">
            <FloorPlan
              label={m.capPlan}
              width={1200}
              height={800}
              drawing={<Rooms />}
              scale={1.5}
              maxBlockSize="calc(var(--kui-screen-h) / 4)"
            >
              <PlanSpot x={300} y={200}>
                <DeviceMarker
                  name={m.light}
                  reported={{ tone: "success", text: m.on, dot: "filled" }}
                  icon={<Lightbulb {...icon16} />}
                />
              </PlanSpot>
              <PlanSpot x={900} y={600}>
                <DeviceMarker
                  name={m.outlet}
                  reported={{ tone: "neutral", text: m.noReport, dot: "dash" }}
                  icon={<Plug {...icon16} />}
                />
              </PlanSpot>
            </FloorPlan>
          </div>
        </Section>

        <Section title={m.pairHead}>
          <div data-pair="tap">
            <Columns count={3}>
              <div data-pair-side="ui">
                <DeviceMarker
                  name={m.light}
                  reported={{
                    tone: "success",
                    text: m.pairBadge,
                    dot: "filled",
                  }}
                  icon={<Lightbulb {...icon16} />}
                />
              </div>
              <div data-pair-side="kui">
                <IconButton
                  label={m.pairIcon}
                  icon={<Lightbulb {...icon16} />}
                />
              </div>
              <div data-pair-side="badge">
                <StatusBadge tone="success">{m.pairBadge}</StatusBadge>
              </div>
            </Columns>
          </div>
        </Section>

        <Section title={m.pairExtraHead}>
          <div data-pair="extra">
            <Columns>
              <div data-pair-side="plain">
                <DeviceMarker
                  name={m.hvac}
                  reported={{ tone: "neutral", text: m.off, dot: "hollow" }}
                  icon={<AirVent {...icon16} />}
                />
              </div>
              <div data-pair-side="extra">
                <DeviceMarker
                  name={m.hvac}
                  reported={{ tone: "neutral", text: m.off, dot: "hollow" }}
                  icon={<AirVent {...icon16} />}
                  extra={{ icon: <Zap {...icon16} />, text: m.fault }}
                />
              </div>
            </Columns>
          </div>
        </Section>

        <Section title={m.commandHead}>
          {STEPS.map(([step, text, busy]) => (
            <CommandProgress
              key={step}
              text={text}
              tone={stepTone(step)}
              busy={busy}
            />
          ))}
        </Section>

        <Section title={m.errorHead}>
          <SignInRequired
            variant="block"
            title={m.signInTitle}
            description={m.signInBody}
            action={<TextLink href="#demo-login">{m.signInAction}</TextLink>}
            problemCode="TOKEN_EXPIRED"
            status={401}
          />
          <ActionDenied
            title={m.deniedTitle}
            description={m.deniedBody}
            live="none"
            status={403}
          />
        </Section>

        <Section title={m.occupancyHead}>
          <OccupancyStatus
            show={{ known: true, tone: "info", text: m.present }}
          />
          <OccupancyStatus
            show={{ known: true, tone: "neutral", text: m.absent }}
          />
          <OccupancyStatus
            show={{ known: false, text: m.occupancyUnknown, lastOk: m.lastOk }}
          />
        </Section>
      </OverviewPage>
    </PlainFrame>
  )
}
