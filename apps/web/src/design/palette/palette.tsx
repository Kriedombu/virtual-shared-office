// 팔레트 판정 쪽(개발 전용 · 납품 전 지움) — 왼쪽에 따라오는 정할 것(팔레트 하나 · 권고 미리 고름), 오른쪽 위에 판정된 시안 화면 틀(칸 폭에 맞춰 줄임), 그 아래 견본(실제 부품을 그 팔레트로)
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
  Split,
  Stack,
  StatusBadge,
  Tabs,
  TextLink,
} from "kriedombu-ui"
import { StrictMode, useLayoutEffect, useRef, useState } from "react"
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

/** 처음 화면 — 색이 쓰이는 곳(주 단추 · 선택 · 칠한 구역)이 많은 W-3 */
const FIRST_SCREEN: ScreenId = "w3"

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

type Width = "wide" | "narrow"

/** 틀을 늘 위에 두고 칸 폭에 맞춰 줄여 보인다 — 기준 크기는 CSS(pick.css), 여기서는 비율만 잰다 */
function Stage({
  src,
  title,
  w,
}: {
  readonly src: string
  readonly title: string
  readonly w: Width
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const stage = ref.current
    const frame = stage?.firstElementChild
    if (!stage || !(frame instanceof HTMLElement)) return
    const fit = () => {
      const zoom = Math.min(1, stage.clientWidth / frame.offsetWidth)
      stage.style.setProperty("--pick-zoom", String(zoom))
    }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(stage)
    return () => watch.disconnect()
  }, [w])
  return (
    <div ref={ref} className="pick-stage" data-w={w}>
      <iframe className="pick-frame" data-w={w} title={title} src={src} />
    </div>
  )
}

function Picker() {
  const first = new URLSearchParams(location.search)
  const [palette, setPalette] = useState<PaletteId>(() => readPalette(first))
  const [mode, setMode] = useState<Mode>(() =>
    first.get("mode") === "dark" ? "dark" : "light"
  )
  const [screen, setScreen] = useState<ScreenId>(() =>
    first.has("s") ? readScreen(first) : FIRST_SCREEN
  )
  const [width, setWidth] = useState<Width>(() =>
    first.get("w") === "narrow" ? "narrow" : "wide"
  )
  const widths = WIDTHS[screen]
  const w: Width = widths.includes(width) ? width : (widths[0] ?? "wide")
  const query = (p: PaletteId, m: Mode, s: ScreenId) =>
    new URLSearchParams({ p, mode: m, s }).toString()
  const save = (p: PaletteId, m: Mode, s: ScreenId, nextW: Width) => {
    setPalette(p)
    setMode(m)
    setScreen(s)
    setWidth(nextW)
    history.replaceState(null, "", `?${query(p, m, s)}&w=${nextW}`)
  }
  return (
    <PlainFrame>
      <OverviewPage
        width="full"
        header={{ title: page.title, description: page.description }}
      >
        <Split layout="aside" asideAt="start" asideWidth={320}>
          <div className="pick-side">
            <Panel
              title={page.decideTitle}
              description={page.decide}
              headingLevel={2}
            >
              <Stack gap="item">
                <Row gap="tight" align="center" isWrap>
                  <Code isKorean>{page.answer(palette)}</Code>
                  <CopyButton value={page.answer(palette)} />
                  <Button
                    variant="outline"
                    size="sm"
                    onPress={() => save(RECOMMENDED_PALETTE, mode, screen, w)}
                  >
                    {page.reset}
                  </Button>
                </Row>
                <SegmentedControl
                  label={page.modeLabel}
                  options={[
                    { value: "light", label: page.modes.light },
                    { value: "dark", label: page.modes.dark },
                  ]}
                  value={mode}
                  onChange={(v) =>
                    v !== null && save(palette, v as Mode, screen, w)
                  }
                />
                <SegmentedControl
                  label={page.widthLabel}
                  options={(["wide", "narrow"] as const).map((x) => ({
                    value: x,
                    label: pick.widths[x],
                    isDisabled: !widths.includes(x),
                  }))}
                  value={w}
                  onChange={(v) =>
                    v !== null && save(palette, mode, screen, v as Width)
                  }
                />
                <RadioGroup
                  label={page.pickLabel}
                  value={palette}
                  onChange={(v) =>
                    v !== null && save(v as PaletteId, mode, screen, w)
                  }
                  options={PALETTE_IDS.map((id) => ({
                    value: id,
                    label:
                      id === RECOMMENDED_PALETTE
                        ? `${palettes[id].name} · ${page.recommendedMark}`
                        : palettes[id].name,
                    help: palettes[id].help,
                  }))}
                />
                <Prose>
                  <p>{page.why}</p>
                </Prose>
              </Stack>
            </Panel>
          </div>
          <Stack gap="section">
            <Tabs
              label={page.screenLabel}
              selectedKey={screen}
              onSelectionChange={(k) => save(palette, mode, k as ScreenId, w)}
              items={SCREEN_IDS.map((s) => ({
                id: s,
                label: screens[s],
                content: (
                  <Stage
                    key={`${w}-${query(palette, mode, s)}`}
                    w={w}
                    title={page.frameLabel(screens[s], pick.widths[w])}
                    src={`view.html?${query(palette, mode, s)}`}
                  />
                ),
              }))}
            />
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
          </Stack>
        </Split>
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
