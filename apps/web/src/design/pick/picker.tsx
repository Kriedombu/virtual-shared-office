// 시안 고르기 쪽(S5 · 개발 전용 · 납품 전 지움) — 맨 위에 정할 것 일곱, 축마다 권고를 미리 고름, 아래 틀에 같은 화면을 고른 값으로
// 기억 규칙: 같은 글 · 같은 실제 화면에서 한 번에 한 가지만 바뀌게(다른 축은 그대로) · 「권고대로」로 답할 수 있게
import "pretendard/dist/web/variable/pretendardvariable.css"
import "../../css/index.css"
import "./pick.css"
import {
  AriaRouter,
  Button,
  Code,
  Columns,
  CopyButton,
  OverviewPage,
  Panel,
  PlainFrame,
  Prose,
  RadioGroup,
  Row,
  Stack,
  Tabs,
} from "kriedombu-ui"
import { StrictMode, useState } from "react"
import { createRoot } from "react-dom/client"
import {
  AXIS_IDS,
  OFF_PAST,
  RECOMMENDED,
  SCREEN_IDS,
  WIDTHS,
  answerLine,
  choiceQuery,
  readChoice,
  readScreen,
  type Choice,
  type ScreenId,
} from "./axes.ts"
import { axes, pick, screens } from "./messages.ts"

function Picker() {
  const first = new URLSearchParams(location.search)
  const [choice, setChoice] = useState<Choice>(() => readChoice(first))
  const [screen, setScreen] = useState<ScreenId>(() => readScreen(first))
  const save = (c: Choice, s: ScreenId) => {
    setChoice(c)
    setScreen(s)
    history.replaceState(null, "", `?${choiceQuery(c, s)}`)
  }
  const line = answerLine(choice)
  return (
    <PlainFrame>
      <OverviewPage
        width="full"
        header={{ title: pick.title, description: pick.description }}
      >
        <Panel title={pick.answerLabel} headingLevel={2}>
          <Row gap="item" align="center" isWrap>
            <Code isKorean>{pick.answer(line)}</Code>
            <CopyButton value={pick.answer(line)} />
            <Button
              variant="outline"
              onPress={() => save({ ...RECOMMENDED }, screen)}
            >
              {pick.reset}
            </Button>
          </Row>
        </Panel>
        <Columns count={3}>
          {AXIS_IDS.map((a) => {
            const ax = axes[a]
            return (
              <Panel
                key={a}
                title={ax.title}
                description={ax.why}
                headingLevel={2}
              >
                <RadioGroup
                  label={ax.title}
                  isLabelHidden
                  value={choice[a]}
                  onChange={(v) =>
                    v !== null && save({ ...choice, [a]: v }, screen)
                  }
                  options={Object.entries(ax.options).map(([value, o]) => ({
                    value,
                    label:
                      value === RECOMMENDED[a]
                        ? `${o.label} · ${pick.recommendedMark}`
                        : o.label,
                    help: OFF_PAST.has(`${a}.${value}`)
                      ? `${pick.refs(o.refs)} · ${pick.offPast}`
                      : pick.refs(o.refs),
                  }))}
                />
              </Panel>
            )
          })}
          <Panel title={pick.fixedTitle} headingLevel={2}>
            <Prose>
              <ul>
                {pick.fixed.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </Prose>
          </Panel>
        </Columns>
        <Tabs
          label={pick.screenLabel}
          selectedKey={screen}
          onSelectionChange={(k) => save(choice, k as ScreenId)}
          items={SCREEN_IDS.map((s) => ({
            id: s,
            label: screens[s],
            content: (
              <Stack gap="item">
                {WIDTHS[s].map((w) => (
                  <iframe
                    key={`${w}-${choiceQuery(choice, s)}`}
                    className="pick-frame"
                    data-w={w}
                    title={pick.frameLabel(screens[s], pick.widths[w])}
                    src={`view.html?${choiceQuery(choice, s)}`}
                  />
                ))}
              </Stack>
            ),
          }))}
        />
      </OverviewPage>
    </PlainFrame>
  )
}

const root = document.getElementById("root")
if (!root) throw new Error("#root")
createRoot(root).render(
  <StrictMode>
    <AriaRouter
      navigate={(href) => location.assign(href)}
      locale="ko-KR"
      timeZone="Asia/Seoul"
    >
      <Picker />
    </AriaRouter>
  </StrictMode>
)
