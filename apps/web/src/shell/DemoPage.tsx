// 「함께 쓰는 데모」 안내(W1-11 · D-037 — 본문 맨 위 카드를 페이지 머리로) + 데모 시나리오 안내(W1-52 — 같은 서랍 안)
// 화면마다 페이지 머리(OverviewPage header): 제목 옆 배지 「함께 쓰는 데모」(늘 보임) + 보조 단추 「데모 안내」 → 오른쪽 서랍 하나
//   서랍 본문 = @vso/ui SharedDemoPanel(함께 쓰는 공간 글 → 시나리오 셋 · 「다 봄」 → 되돌리는 법)
// W-1(first): 첫 방문에만 서랍이 저절로 한 번 열림 · 닫으면 이 브라우저에 기억(localStorage — 앞 카드의 「첫 방문 펼침 · 접으면 기억」 키 · 값 그대로)
// W-2 · W-3: 닫힌 채(단추로 다시 엶 · 기억하지 않음)
// 부모 480 아래는 템플릿이 보조 단추를 「더보기」 안으로 접는다 — 그 메뉴 항목도 같은 onPress로 같은 서랍을 연다
// 서랍 안 웹 화면 줄(앱 안 이동)을 누르면 닫는다 — 주소 이동 사건(router subscribeNavigation)을 받아 닫음.
//   판정 표 링크 · 관리자 웹 · 키오스크 줄은 새 탭이라 서랍을 열어 둔다(그래서 Drawer closeOnLink는 끔)
// W-1 · W-2 · W-3이 이 부품 하나로 머리를 그린다 — 숨은 머리(isHidden — 인증 거절)는 앞 카드도 없던 갈래라 배지 · 단추 · 서랍을 넣지 않는다
import { SharedDemoPanel } from "@vso/ui"
import {
  Checkbox,
  Drawer,
  List,
  ListRow,
  OverviewPage,
  SectionHead,
  Stack,
  TextLink,
  type PageAction,
  type PageHeader,
  type PageHeadSlots,
  type PageWidth,
  type StatusTone,
} from "kriedombu-ui"
import { useContext, useEffect, useState, type ReactNode } from "react"
import { adminUrl, judgementHref, kioskUrl } from "../config.ts"
import { messages } from "../messages.ts"
import { subscribeNavigation } from "../router.ts"
import type { SessionAccount } from "../session.ts"
import { AccountContext } from "./account.ts"
import {
  SCENARIOS,
  canTry,
  readSeen,
  tableNo,
  writeSeen,
  type GuideStep,
  type StepId,
} from "./guide.ts"

const s = messages.shell
const g = s.guide

/** 머리 배지의 tone — W-1 · W-2 · W-3 같은 값(상태가 아니라 안내 — info) */
export const DEMO_BADGE_TONE: StatusTone = "info"

/** 저장 키 — 값 "collapsed"면 W-1에서도 서랍을 저절로 열지 않는다(앞 카드의 키 · 값을 그대로 옮김 — 이미 닫아 본 브라우저는 다시 열리지 않음) */
export const DEMO_CARD_KEY = "vso-web-demo-card"

const storage = (): Storage | undefined => {
  try {
    return localStorage
  } catch {
    return undefined
  }
}

function readClosed(): boolean {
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

function hrefOf(step: GuideStep): { href: string; external: boolean } {
  switch (step.target.kind) {
    case "web":
      return { href: step.target.href, external: false }
    case "admin":
      return { href: adminUrl, external: true }
    case "kiosk":
      return { href: kioskUrl, external: true }
  }
}

function Step({
  step,
  role,
  seen,
  onSeen,
}: {
  readonly step: GuideStep
  readonly role: SessionAccount["role"] | undefined
  readonly seen: boolean
  readonly onSeen: (on: boolean) => void
}) {
  const text = g.steps[step.id]
  const { href, external } = hrefOf(step)
  return (
    <ListRow
      data-step={step.id}
      data-seen={seen ? "" : undefined}
      title={
        <TextLink href={href} isExternal={external}>
          {text.text}
        </TextLink>
      }
      description={
        <>
          {g.checkLabel}: {text.check}
          {step.refs.map((r) => (
            <span key={`${r.file}#${r.id}`}>
              {" · "}
              <TextLink
                href={judgementHref(r.file, r.id)}
                isExternal
                data-part="guide-judgement"
              >
                {g.judgement(tableNo(r.file), r.id)}
              </TextLink>
            </span>
          ))}
        </>
      }
      note={
        role !== undefined && !canTry(step, role) ? g.needsAdmin : undefined
      }
      meta={
        <Checkbox
          isSelected={seen}
          onChange={onSeen}
          aria-label={g.seenLabel(text.text)}
          data-part="guide-seen"
        >
          {g.seen}
        </Checkbox>
      }
    />
  )
}

/** 시나리오 셋(W1-52) — 「다 봄」은 이 브라우저에만 */
function DemoGuide() {
  const account = useContext(AccountContext)
  const [seen, setSeen] = useState(() => readSeen(storage()))
  const mark = (id: StepId, on: boolean) => {
    const next = new Set(seen)
    if (on) next.add(id)
    else next.delete(id)
    setSeen(next)
    writeSeen(storage(), next)
  }
  return (
    <Stack data-part="demo-guide">
      <SectionHead title={g.title} level={3} />
      {SCENARIOS.map((sc) => (
        <Stack key={sc.id} gap="tight" data-scenario={sc.id}>
          <SectionHead title={g.scenarios[sc.id]} level={4} />
          <List label={g.scenarios[sc.id]} variant="flush">
            {sc.steps.map((step) => (
              <Step
                key={step.id}
                step={step}
                role={account?.role}
                seen={seen.has(step.id)}
                onSeen={(on) => mark(step.id, on)}
              />
            ))}
          </List>
        </Stack>
      ))}
    </Stack>
  )
}

export type DemoPageProps = {
  /** W-1(첫 화면)만 true — 첫 방문에 서랍이 저절로 한 번 열림 */
  readonly first?: boolean
  readonly width?: PageWidth
  readonly header: PageHeader
  readonly notice?: ReactNode
  readonly loading?: PageHeadSlots["loading"]
  readonly primaryAction?: PageAction
  readonly children: ReactNode
}

/** OverviewPage + 머리 배지 · 「데모 안내」 단추 · 서랍(W1-11) — W-1 · W-2 · W-3이 같이 쓴다 */
export function DemoPage({
  first = false,
  header,
  children,
  ...page
}: DemoPageProps) {
  const [open, setOpen] = useState(() => first && !readClosed())
  const change = (next: boolean) => {
    setOpen(next)
    if (!next && first) writeClosed()
  }
  // 앱 안 이동(서랍의 웹 화면 줄 · 뒤로 가기)이면 닫는다
  useEffect(() => {
    if (!open) return
    return subscribeNavigation(() => {
      setOpen(false)
      if (first) writeClosed()
    })
  }, [open, first])

  if (header.isHidden)
    return (
      <OverviewPage {...page} header={header}>
        {children}
      </OverviewPage>
    )
  return (
    <>
      <OverviewPage
        {...page}
        header={{
          ...header,
          badge: { tone: DEMO_BADGE_TONE, label: s.sharedDemo.badge },
        }}
        secondaryActions={[
          {
            label: s.sharedDemo.open,
            onPress: () => change(true),
            "data-part": "demo-guide-open",
          },
        ]}
      >
        {children}
      </OverviewPage>
      <Drawer
        placement="right"
        size="panel"
        title={s.sharedDemo.title}
        isOpen={open}
        onOpenChange={change}
        closeOnLink={false}
        data-part="demo-drawer"
      >
        <SharedDemoPanel t={{ text: s.sharedDemo.text, reset: g.reset }}>
          <DemoGuide />
        </SharedDemoPanel>
      </Drawer>
    </>
  )
}
