// 「함께 쓰는 데모」 안내(W1-11 · D-037 — 본문 맨 위 카드를 페이지 머리로) + 데모 시나리오 안내(W1-52 — 같은 Drawer 안)
// 화면마다 페이지 머리(OverviewPage header): 제목 옆 배지 「함께 쓰는 데모」(늘 보임) + 보조 단추 「데모 안내」 → 오른쪽 Drawer 하나
//   Drawer 본문 = @vso/ui SharedDemoPanel(함께 쓰는 공간 글 → 시나리오 셋 → 되돌리는 법) · 판정 표 링크 · 「다 봄」은 두지 않는다(D-065)
// W-1(first): 첫 방문에만 Drawer가 저절로 한 번 열림 · 닫으면 이 브라우저에 기억(localStorage — 앞 카드의 「첫 방문 펼침 · 접으면 기억」 키 · 값 그대로)
// W-2 · W-3: 닫힌 채(단추로 다시 엶 · 기억하지 않음)
// 부모 480 아래는 템플릿이 보조 단추를 「더보기」 안으로 접는다 — 그 메뉴 항목도 같은 onPress로 같은 Drawer를 연다
// Drawer 안 웹 화면 줄(앱 안 이동)을 누르면 닫는다 — 주소 이동 사건(router subscribeNavigation)을 받아 닫음.
//   관리자 웹 · 키오스크 줄은 새 탭이라 Drawer를 열어 둔다(그래서 Drawer closeOnLink는 끔)
// 예시 GIF가 있는 줄(guide.ts EXAMPLES)은 오른쪽 값 자리에 「예시 보기」 → Drawer 위에 대화상자(ExampleDialog — D-071)
// W-1 · W-2 · W-3이 이 부품 하나로 머리를 그린다 — 숨은 머리(isHidden — 인증 거절)는 앞 카드도 없던 갈래라 배지 · 단추 · Drawer를 넣지 않는다
import { SharedDemoPanel } from "@vso/ui"
import {
  Button,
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
import { adminUrl, kioskUrl } from "../config.ts"
import { messages } from "../messages.ts"
import { subscribeNavigation } from "../router.ts"
import type { SessionAccount } from "../session.ts"
import { AccountContext } from "./account.ts"
import { ExampleDialog, type ExampleText } from "./ExampleDialog.tsx"
import {
  EXAMPLES,
  SCENARIOS,
  canTry,
  type GuideStep,
  type StepId,
} from "./guide.ts"

const s = messages.shell
const g = s.guide
const exampleText: Partial<Record<StepId, ExampleText>> = g.example.steps

/** 머리 배지의 tone — W-1 · W-2 · W-3 같은 값(상태가 아니라 안내 — info) */
export const DEMO_BADGE_TONE: StatusTone = "info"

/** 저장 키 — 값 "collapsed"면 W-1에서도 Drawer를 저절로 열지 않는다(앞 카드의 키 · 값을 그대로 옮김 — 이미 닫아 본 브라우저는 다시 열리지 않음) */
export const DEMO_CARD_KEY = "vso-web-demo-card"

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
  onExample,
}: {
  readonly step: GuideStep
  readonly role: SessionAccount["role"] | undefined
  readonly onExample: (id: StepId) => void
}) {
  const text = g.steps[step.id]
  const { href, external } = hrefOf(step)
  const hasExample =
    EXAMPLES[step.id] !== undefined && exampleText[step.id] !== undefined
  return (
    <ListRow
      data-step={step.id}
      title={
        <TextLink href={href} isExternal={external}>
          {text.text}
        </TextLink>
      }
      description={text.check}
      meta={
        hasExample ? (
          <Button
            variant="outline"
            size="sm"
            onPress={() => onExample(step.id)}
            data-part="guide-example-open"
          >
            {g.example.open}
          </Button>
        ) : undefined
      }
      note={
        role !== undefined && !canTry(step, role) ? g.needsAdmin : undefined
      }
    />
  )
}

/** 시나리오 셋(W1-52) */
function DemoGuide() {
  const account = useContext(AccountContext)
  const [example, setExample] = useState<StepId | undefined>(undefined)
  const shown = example === undefined ? undefined : EXAMPLES[example]
  const shownText = example === undefined ? undefined : exampleText[example]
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
                onExample={setExample}
              />
            ))}
          </List>
        </Stack>
      ))}
      {shown !== undefined && shownText !== undefined && (
        <ExampleDialog
          example={shown}
          text={shownText}
          onClose={() => setExample(undefined)}
        />
      )}
    </Stack>
  )
}

export type DemoPageProps = {
  /** W-1(첫 화면)만 true — 첫 방문에 Drawer가 저절로 한 번 열림 */
  readonly first?: boolean
  readonly width?: PageWidth
  readonly header: PageHeader
  readonly notice?: ReactNode
  readonly loading?: PageHeadSlots["loading"]
  readonly primaryAction?: PageAction
  readonly children: ReactNode
}

/** OverviewPage + 머리 배지 · 「데모 안내」 단추 · Drawer(W1-11) — W-1 · W-2 · W-3이 같이 쓴다 */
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
  // 앱 안 이동(Drawer의 웹 화면 줄 · 뒤로 가기)이면 닫는다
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
