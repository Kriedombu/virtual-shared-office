// 앱 카드 — 묶음 둘(사용자 2026-12-25 「입주자 웹, 관리자 웹, 회의실 키오스크는 웹으로 진행 가능하잖아. 이 세개를 웹으로써 한 섹션으로 묶는건」 · D-096):
// 웹(브라우저로 바로 — 입주자 웹 · 관리자 웹 · 회의실 키오스크) · 기기 앱(모바일 — QR 옆에 길을 두어 넓게 · 데스크톱 — 빠른 시작 명령).
// 묶음 제목은 h2(Prose) · 카드 제목은 h3. 같은 줄 카드는 높이를 맞춘다(app.css .hub-row)
import { CodeBlock, Panel, Prose, Stack } from "kriedombu-ui"
import { desktopQuickStart } from "./config.ts"
import { messages } from "./messages.ts"
import { AppButtons, type AppId, MobileWays } from "./parts.tsx"

const a = messages.apps
const g = messages.groups

function AppPanel({ app }: { readonly app: AppId }) {
  const m = a[app]
  return (
    // id — 키오스크 안내 마지막 고르기 「모바일 앱으로」가 허브 #mobile로 온다(D-096)
    <Panel id={app} title={m.title} headingLevel={3} description={m.who}>
      {/* 글은 위, 단추는 카드 끝(사용자 2026-12-24 「버튼은 카드 끝에」 — app.css .hub-body) */}
      <div className="hub-body">
        <Stack gap="item">
          <Prose>
            <p>{m.what}</p>
          </Prose>
          {app === "mobile" && <MobileWays />}
          {app === "desktop" && <DesktopQuickStart />}
        </Stack>
        <AppButtons app={app} />
      </div>
    </Panel>
  )
}

/** 데스크톱 칸 안 — 웹 키오스크와 다른 점 셋 · 빠른 시작(붙여 넣기만으로 — 사용자 2026-12-25 「quickstart 섹션같은게 있어야하지 않을까? 붙여넣기 만으로 진행할 수 있도록」) */
function DesktopQuickStart() {
  const d = a.desktop
  return (
    <Stack gap="item">
      <Prose>
        <ul>
          {d.traits.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
        <p>
          <strong>{d.quickTitle}</strong>
        </p>
        <p>{d.quickNeeds}</p>
      </Prose>
      <CodeBlock lang={d.quickLang} copyLabel={d.quickCopy}>
        {desktopQuickStart}
      </CodeBlock>
    </Stack>
  )
}

function Group({
  id,
  title,
  text,
  children,
}: {
  readonly id: string
  readonly title: string
  readonly text: string
  readonly children: React.ReactNode
}) {
  return (
    <section aria-labelledby={id}>
      <Stack gap="card">
        <Prose>
          <h2 id={id}>{title}</h2>
          <p>{text}</p>
        </Prose>
        {children}
      </Stack>
    </section>
  )
}

export function Apps() {
  return (
    <>
      <Group id="group-web" title={g.web.title} text={g.web.text}>
        <div className="hub-row">
          <div className="hub-cell">
            <AppPanel app="web" />
          </div>
          <div className="hub-cell">
            <AppPanel app="admin" />
          </div>
          <div className="hub-cell">
            <AppPanel app="kiosk" />
          </div>
        </div>
      </Group>
      <Group id="group-devices" title={g.devices.title} text={g.devices.text}>
        <div className="hub-row">
          <div className="hub-cell" data-wide="">
            <AppPanel app="mobile" />
          </div>
          <div className="hub-cell" data-wide="">
            <AppPanel app="desktop" />
          </div>
        </div>
      </Group>
    </>
  )
}
