// 시안 A(권고) — 앱 카드 격자(와이어프레임 고를 것 14-A · 운영 허브 영웅 + 카드 6/10)
// 위 줄 셋(입주자 웹 · 관리자 웹 · 키오스크) · 아래 줄 둘(모바일 — QR 옆에 길을 두어 넓게 · 데스크톱). 같은 줄 카드는 높이를 맞춘다(app.css .hub-row)
import { Panel, Prose } from "kriedombu-ui"
import { messages } from "./messages.ts"
import { AppButtons, type AppId } from "./parts.tsx"

const a = messages.apps

function AppPanel({ app }: { readonly app: AppId }) {
  const m = a[app]
  return (
    <Panel title={m.title} headingLevel={2} description={m.who}>
      <Prose>
        <p>{m.what}</p>
      </Prose>
      <AppButtons app={app} />
    </Panel>
  )
}

export function HubA() {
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
