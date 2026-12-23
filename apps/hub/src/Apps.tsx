// 앱 카드 격자(시안 A — 사용자 2026-12-24 「A안」 · 와이어프레임 고를 것 14-A)
// 위 줄 셋(입주자 웹 · 관리자 웹 · 키오스크) · 아래 줄 둘(모바일 — QR 옆에 길을 두어 넓게 · 데스크톱). 같은 줄 카드는 높이를 맞춘다(app.css .hub-row)
import { CodeBlock, Panel, Photo, Prose, Stack } from "kriedombu-ui"
import { urls } from "./config.ts"
import { messages } from "./messages.ts"
import {
  AppButtons,
  type AppId,
  type DeskSian,
  deskSian,
  MobileWays,
} from "./parts.tsx"

const a = messages.apps

function AppPanel({ app }: { readonly app: AppId }) {
  const m = a[app]
  return (
    <Panel title={m.title} headingLevel={2} description={m.who}>
      {/* 글은 위, 단추는 카드 끝(사용자 2026-12-24 「버튼은 카드 끝에」 — app.css .hub-body) */}
      <div className="hub-body">
        <Stack gap="item">
          <Prose>
            <p>{m.what}</p>
          </Prose>
          {app === "mobile" && <MobileWays />}
          {app === "desktop" && <DesktopExtra sian={deskSian} />}
        </Stack>
        <AppButtons app={app} />
      </div>
    </Panel>
  )
}

/** 데스크톱 칸 안(사용자 2026-12-24 「이미지 대신 뭘 넣으면 좋을지」) — 시안 a 다른 점 + 실행 명령(권고) · b 다른 점만 · c 실행 명령만 · d 창 그림 둘. 고른 뒤 하나만 남김 */
function DesktopExtra({ sian }: { readonly sian: DeskSian }) {
  const d = a.desktop
  const traits = (
    <Prose>
      <ul>
        {d.traits.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </Prose>
  )
  const run = (
    <Stack gap="item">
      <Prose>
        <p>{d.runText}</p>
      </Prose>
      <CodeBlock lang={d.runLang} copyLabel={d.runCopy}>
        {`git clone ${urls.repo}\ncd virtual-shared-office\npnpm install\npnpm desktop:kiosk`}
      </CodeBlock>
    </Stack>
  )
  if (sian === "d") return <DesktopShots />
  if (sian === "b") return traits
  if (sian === "c") return run
  return (
    <Stack gap="item">
      {traits}
      {run}
    </Stack>
  )
}

/** 데스크톱 앱의 실제 창 그림 둘(사용자 2026-12-24 「데스크톱 키오스크에 이미지 하나 아니면 두개」) — Electron 창 1920×1080을 줄임 */
function DesktopShots() {
  const d = a.desktop
  return (
    <Stack gap="item">
      <div className="hub-shots">
        <Photo
          src="/shots/desktop-register.png"
          alt={d.shotRegister}
          ratio="16:9"
        />
        <Photo src="/shots/desktop-door.png" alt={d.shotDoor} ratio="16:9" />
      </div>
      <Prose>
        <p>{d.shotsText}</p>
      </Prose>
    </Stack>
  )
}

export function Apps() {
  return (
    <>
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
      <div className="hub-row">
        <div className="hub-cell" data-wide="">
          <AppPanel app="mobile" />
        </div>
        <div className="hub-cell">
          <AppPanel app="desktop" />
        </div>
      </div>
    </>
  )
}
