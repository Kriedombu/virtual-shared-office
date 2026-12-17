// 테마 고르기 쪽(/_dev/theme) — 맨 위 고르기 바 + 견본 (가) W-1 관제 대시보드
// 고르기 바는 셸 템플릿 밖 위 · 흐름 속 바라 높이를 --kui-top-h로 알린다(kriedombu-ui docs/getting-started.md 「Screen height and fixed bars」)
// 모드는 kriedombu-ui useTheme 하나가 쥔다 — 헤더 모드 버튼(SiteFrame themeToggle)과 고르기 바가 같은 값을 본다
import {
  Button,
  Panel,
  SectionHead,
  SegmentedControl,
  Stack,
  TextLink,
  usePageVar,
  useTheme,
} from "kriedombu-ui"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { DashboardSample } from "./DashboardSample.tsx"
import { devMessages as d } from "./messages.ts"
import {
  DENSITIES,
  PAGE_PATH,
  RADIUS,
  RECOMMENDED,
  THEMES,
  applyHtml,
  kioskHref,
  readPicked,
  writePicked,
  type Mode,
  type Picked,
  type ThemeId,
} from "./options.ts"

const themeName = (t: ThemeId) => (t === "seed-blue" ? d.seedBlue : t)

const mark = (text: string, isRecommended: boolean) =>
  isRecommended ? `${text} · ${d.recommended}` : text

function themeOptions(recommended: ThemeId) {
  return THEMES.map((t) => ({
    value: t,
    label: mark(themeName(t), t === recommended),
  }))
}

function densityOptions(recommended: string) {
  return DENSITIES.map((v) => ({ value: v, label: mark(v, v === recommended) }))
}

const MODE_OPTIONS = (["light", "dark"] as const).map((v) => ({
  value: v,
  label: mark(v === "light" ? d.light : d.dark, v === RECOMMENDED.web.mode),
}))

export function ThemePickerPage() {
  const [initial] = useState(() => readPicked(window.location.search))
  const [picked, setPicked] = useState<Omit<Picked, "mode">>(initial)
  const { theme: mode, setMode } = useTheme()
  const bar = useRef<HTMLDivElement>(null)
  usePageVar("--kui-top-h", bar)

  // 주소의 모드를 처음 한 번 붙인다 — 그 뒤로는 모드 버튼이 바꾼다
  useLayoutEffect(() => {
    setMode(initial.mode)
  }, [initial.mode, setMode])

  useLayoutEffect(() => {
    applyHtml(picked.theme, picked.density)
  }, [picked.theme, picked.density])

  useEffect(() => {
    window.history.replaceState(
      null,
      "",
      `${PAGE_PATH}${writePicked({ ...picked, mode })}`
    )
  }, [picked, mode])

  const set = (patch: Partial<Omit<Picked, "mode">>) =>
    setPicked((p) => ({ ...p, ...patch }))

  const openKiosk = () => {
    window.open(
      kioskHref({ ...picked, mode }),
      "kiosk-sample",
      "popup,width=1280,height=800"
    )
  }

  return (
    <>
      <div ref={bar}>
        <Panel
          title={d.pickerTitle}
          headingLevel={2}
          description={d.pickerNote}
        >
          <Stack gap="card">
            <p data-testid="now">
              <strong>{d.nowLabel}</strong>
              {d.nowLine(
                themeName(picked.theme),
                picked.theme === "seed-blue"
                  ? d.radiusApp(RADIUS[picked.theme])
                  : d.radiusPreset(RADIUS[picked.theme]),
                picked.density,
                mode === "dark" ? d.dark : d.light
              )}
            </p>
            <SegmentedControl
              label={d.axisTheme}
              description={d.themeReason}
              options={themeOptions(RECOMMENDED.web.theme)}
              value={picked.theme}
              onChange={(v) => {
                const t = THEMES.find((x) => x === v)
                if (t) set({ theme: t })
              }}
            />
            <SegmentedControl
              label={d.axisDensity}
              description={d.densityReason}
              options={densityOptions(RECOMMENDED.web.density)}
              value={picked.density}
              onChange={(v) => {
                const n = DENSITIES.find((x) => x === v)
                if (n) set({ density: n })
              }}
            />
            <SegmentedControl
              label={d.axisMode}
              description={d.modeReason}
              options={MODE_OPTIONS}
              value={mode}
              onChange={(v) => {
                if (v === "light" || v === "dark") setMode(v satisfies Mode)
              }}
            />
            <p>{d.greenCheck}</p>
            <SectionHead
              level={3}
              title={d.kioskTitle}
              description={d.kioskReason}
            />
            <SegmentedControl
              label={d.kioskTheme}
              options={themeOptions(RECOMMENDED.kiosk.theme)}
              value={picked.kioskTheme}
              onChange={(v) => {
                const t = THEMES.find((x) => x === v)
                if (t) set({ kioskTheme: t })
              }}
            />
            <SegmentedControl
              label={d.kioskDensity}
              options={densityOptions(RECOMMENDED.kiosk.density)}
              value={picked.kioskDensity}
              onChange={(v) => {
                const n = DENSITIES.find((x) => x === v)
                if (n) set({ kioskDensity: n })
              }}
            />
            <Stack gap="tight">
              <Button variant="secondary" onPress={openKiosk}>
                {d.kioskOpen}
              </Button>
              <TextLink href={kioskHref({ ...picked, mode })} isStandalone>
                {d.kioskLink}
              </TextLink>
            </Stack>
          </Stack>
        </Panel>
      </div>
      <DashboardSample />
    </>
  )
}
