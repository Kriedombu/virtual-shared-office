// 앱 카드 격자(시안 A — 사용자 2026-12-24 「A안」 · 와이어프레임 고를 것 14-A)
// 위 줄 셋(입주자 웹 · 관리자 웹 · 키오스크) · 아래 줄 둘(모바일 — QR 옆에 길을 두어 넓게 · 데스크톱). 같은 줄 카드는 높이를 맞춘다(app.css .hub-row)
import { Panel, Prose } from "kriedombu-ui"
import { messages } from "./messages.ts"
import { AppButtons, type AppId } from "./parts.tsx"

const a = messages.apps

function AppPanel({ app }: { readonly app: AppId }) {
  const m = a[app]
  return (
    <Panel title={m.title} headingLevel={2} description={m.who}>
      {/* 글은 위, 단추는 카드 끝(사용자 2026-12-24 「버튼은 카드 끝에」 — app.css .hub-body) */}
      <div className="hub-body">
        <Prose>
          <p>{m.what}</p>
        </Prose>
        <AppButtons app={app} />
      </div>
    </Panel>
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
