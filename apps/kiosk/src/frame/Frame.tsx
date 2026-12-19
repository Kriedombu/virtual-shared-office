// K-2 · K-4 공통 틀(판정 표 11 KI-1 · KI-5 · KI-30 · 화면 정리 K-2 · K-4 영역) — PlainFrame 안에 직접(템플릿 없음)
// 맨 위 줄: 왼쪽 글(「지원자 개인 데모」 · 층 입구는 「3층 · 날짜」) · 가운데 연결 모드 · 오른쪽 지금 시각
// 그 아래 공통 얼럿(다시 맞추는 중 · 세대 바뀜 · 화면마다 더하는 것) → 본문 → 맨 아래 줄(체험 단말 글 · 「데모 안내」 단추) → 함께 쓰는 데모 띠
// 화면 제목 · 설명 한 줄은 두지 않는다(와이어프레임 K-2 제목 0/21 · KI-1 D3 줄)
import {
  ConnectionNotice,
  SharedDemoPanel,
  SharedDemoStrip,
  type ConnectionView,
} from "@vso/ui"
import {
  Button,
  Drawer,
  List,
  ListRow,
  OverviewPage,
  PlainFrame,
  Row,
  SectionHead,
  Stack,
  StatusLine,
  TextLink,
} from "kriedombu-ui"
import { useState, type ReactNode } from "react"
import { adminUrl, judgementHref, webUrl } from "../config.ts"
import { messages } from "../messages.ts"
import { SCENARIOS, tableNo, type GuideStep } from "./guide.ts"

const g = messages.guide

function StepRow({ step }: { readonly step: GuideStep }) {
  const text = g.steps[step.id]
  const t = step.target
  const href =
    t.kind === "web"
      ? `${webUrl}${t.path}`
      : t.kind === "admin"
        ? adminUrl
        : undefined
  return (
    <ListRow
      data-step={step.id}
      title={
        href === undefined ? (
          text.text
        ) : (
          <TextLink href={href} isExternal>
            {text.text}
          </TextLink>
        )
      }
      description={
        <>
          {g.checkLabel}: {text.check}
          {step.refs.map((r) => (
            <span key={`${r.file}#${r.id}`}>
              {" · "}
              <TextLink href={judgementHref(r.file, r.id)} isExternal>
                {g.judgement(tableNo(r.file), r.id)}
              </TextLink>
            </span>
          ))}
        </>
      }
    />
  )
}

/** 시나리오 셋(D2) — 서랍 본문 */
function DemoGuide() {
  return (
    <Stack data-part="demo-guide">
      <SectionHead title={g.heading} level={3} />
      {SCENARIOS.map((sc) => (
        <Stack key={sc.id} gap="tight" data-scenario={sc.id}>
          <SectionHead title={g.scenarios[sc.id]} level={4} />
          <List label={g.scenarios[sc.id]} variant="flush">
            {sc.steps.map((s) => (
              <StepRow key={s.id} step={s} />
            ))}
          </List>
        </Stack>
      ))}
    </Stack>
  )
}

export function Frame({
  title,
  lead,
  connection,
  clock,
  notices,
  trial,
  children,
  ...rest
}: {
  /** 보이지 않는 페이지 제목(h1 하나 — 와이어프레임 K-2 · K-4는 화면 제목이 없다 · 화면 낭독기 · axe page-has-heading-one) */
  readonly title: string
  /** 맨 위 줄 왼쪽 */
  readonly lead: ReactNode
  readonly connection: ConnectionView
  /** 지금 시각 글(한국 시간) */
  readonly clock: string
  /** 공통 얼럿 — 없으면 빈 배열 */
  readonly notices: readonly ReactNode[]
  /** 체험 단말이면 맨 아래 줄에 「체험 단말은 데모용 입구입니다」(KI-30) */
  readonly trial: boolean
  readonly children: ReactNode
  readonly "data-part": string
}) {
  const [open, setOpen] = useState(false)
  return (
    <PlainFrame data-part={rest["data-part"]}>
      <Stack gap="item" data-part="kiosk-body">
        <OverviewPage
          width="full"
          header={{ title, isHidden: true }}
          data-part="kiosk-main"
        >
          <Stack gap="item">
            {/* 왼쪽 글 · 지금 시각은 줄을 바꾸지 않고, 가운데 모드 표시가 남은 너비를 쓴다(끊김 얼럿이 넓어도 시각이 쪼개지지 않게 — 앱 감쌈에만 규칙 · app.css) */}
            <Row
              justify="between"
              align="center"
              isWrap={false}
              data-part="top-line"
            >
              <div className="vso-k-top-side">
                <StatusLine data-part="lead">{lead}</StatusLine>
              </div>
              <div className="vso-k-top-mode">
                <ConnectionNotice view={connection} />
              </div>
              <div className="vso-k-top-side">
                <StatusLine data-part="clock">{clock}</StatusLine>
              </div>
            </Row>
            {notices.length > 0 && (
              <Stack gap="tight" data-part="notices">
                {notices}
              </Stack>
            )}
            {children}
            <Row justify="between" align="center" data-part="bottom-line">
              <StatusLine data-part="trial-note">
                {trial ? messages.shared.trial : undefined}
              </StatusLine>
              <Button
                variant="outline"
                size="sm"
                onPress={() => setOpen(true)}
                data-part="demo-guide-open"
              >
                {g.open}
              </Button>
            </Row>
          </Stack>
        </OverviewPage>
        <SharedDemoStrip
          t={{
            label: messages.shared.label,
            text: messages.shared.text,
            shortText: messages.shared.shortText,
          }}
        />
      </Stack>
      <Drawer
        placement="right"
        size="panel"
        title={g.title}
        isOpen={open}
        onOpenChange={setOpen}
        closeOnLink={false}
        data-part="demo-drawer"
      >
        <SharedDemoPanel t={{ text: g.text, reset: g.reset }}>
          <DemoGuide />
        </SharedDemoPanel>
      </Drawer>
    </PlainFrame>
  )
}
