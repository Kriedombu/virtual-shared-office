// 팔레트 판정 쪽(개발 전용 · 납품 전 지움) — 맨 위에 정할 것(팔레트 하나 · 권고 미리 고름), 견본(실제 부품을 그 팔레트로), 아래 틀에 판정된 시안 화면
import "pretendard/dist/web/variable/pretendardvariable.css"
import "../../css/index.css"
import "../pick/pick.css"
import "./palettes.css"
import {
  AriaRouter,
  Button,
  ButtonGroup,
  CardGrid,
  Code,
  CopyButton,
  OverviewPage,
  Panel,
  PlainFrame,
  Prose,
  RadioGroup,
  Row,
  Scope,
  SegmentedControl,
  Stack,
  StatusBadge,
  Tabs,
  TextLink,
} from "kriedombu-ui"
import { StrictMode, useState } from "react"
import { createRoot } from "react-dom/client"
import { SCREEN_IDS, WIDTHS, readScreen, type ScreenId } from "../pick/axes.ts"
import { pick, screens } from "../pick/messages.ts"
import { PALETTE_IDS, readPalette } from "./choice.ts"
import {
  RECOMMENDED_PALETTE,
  page,
  palettes,
  type PaletteId,
} from "./messages.ts"

type Mode = "light" | "dark"

function Sample({ id, mode }: { readonly id: PaletteId; readonly mode: Mode }) {
  const s = page.sample
  return (
    <Scope theme={id} mode={mode}>
      <Panel
        title={palettes[id].name}
        description={palettes[id].help}
        headingLevel={3}
      >
        <Stack gap="tight">
          <ButtonGroup>
            <Button variant="primary" size="sm">
              {s.primary}
            </Button>
            <Button variant="outline" size="sm">
              {s.secondary}
            </Button>
          </ButtonGroup>
          <Row gap="tight" isWrap>
            <StatusBadge tone="success">{s.states.on}</StatusBadge>
            <StatusBadge tone="info">{s.states.info}</StatusBadge>
            <StatusBadge tone="warning">{s.states.warning}</StatusBadge>
            <StatusBadge tone="danger">{s.states.danger}</StatusBadge>
          </Row>
          <TextLink href="#">{s.link}</TextLink>
        </Stack>
      </Panel>
    </Scope>
  )
}

function Picker() {
  const first = new URLSearchParams(location.search)
  const [palette, setPalette] = useState<PaletteId>(() => readPalette(first))
  const [mode, setMode] = useState<Mode>(() =>
    first.get("mode") === "dark" ? "dark" : "light"
  )
  const [screen, setScreen] = useState<ScreenId>(() => readScreen(first))
  const query = (p: PaletteId, m: Mode, s: ScreenId) =>
    new URLSearchParams({ p, mode: m, s }).toString()
  const save = (p: PaletteId, m: Mode, s: ScreenId) => {
    setPalette(p)
    setMode(m)
    setScreen(s)
    history.replaceState(null, "", `?${query(p, m, s)}`)
  }
  return (
    <PlainFrame>
      <OverviewPage
        width="full"
        header={{ title: page.title, description: page.description }}
      >
        <Panel
          title={page.decideTitle}
          description={page.decide}
          headingLevel={2}
        >
          <Stack gap="item">
            <Row gap="item" align="center" isWrap>
              <Code isKorean>{page.answer(palette)}</Code>
              <CopyButton value={page.answer(palette)} />
              <Button
                variant="outline"
                onPress={() => save(RECOMMENDED_PALETTE, mode, screen)}
              >
                {page.reset}
              </Button>
            </Row>
            <Prose>
              <p>{page.why}</p>
            </Prose>
            <RadioGroup
              label={page.pickLabel}
              columns={2}
              value={palette}
              onChange={(v) => v !== null && save(v as PaletteId, mode, screen)}
              options={PALETTE_IDS.map((id) => ({
                value: id,
                label:
                  id === RECOMMENDED_PALETTE
                    ? `${palettes[id].name} · ${page.recommendedMark}`
                    : palettes[id].name,
                help: palettes[id].help,
              }))}
            />
            <SegmentedControl
              label={page.modeLabel}
              options={[
                { value: "light", label: page.modes.light },
                { value: "dark", label: page.modes.dark },
              ]}
              value={mode}
              onChange={(v) => v !== null && save(palette, v as Mode, screen)}
            />
          </Stack>
        </Panel>
        <CardGrid size="lg">
          {PALETTE_IDS.map((id) => (
            <Sample key={id} id={id} mode={mode} />
          ))}
        </CardGrid>
        <Panel title={page.notesTitle} headingLevel={2}>
          <Prose>
            <ul>
              {page.notes.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </Prose>
        </Panel>
        <Tabs
          label={page.screenLabel}
          selectedKey={screen}
          onSelectionChange={(k) => save(palette, mode, k as ScreenId)}
          items={SCREEN_IDS.map((s) => ({
            id: s,
            label: screens[s],
            content: (
              <Stack gap="item">
                {WIDTHS[s].map((w) => (
                  <iframe
                    key={`${w}-${query(palette, mode, s)}`}
                    className="pick-frame"
                    data-w={w}
                    title={page.frameLabel(screens[s], pick.widths[w])}
                    src={`view.html?${query(palette, mode, s)}`}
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
