// 시안 B — 앱마다 전폭 구역(다운로드 쪽 꼴 · 와이어프레임 고를 것 14-B). 구역마다 그 앱의 실제 화면 그림. 판정 뒤 지운다
import { Columns, Panel, Photo, Prose, Stack } from "kriedombu-ui"
import { messages } from "../messages.ts"
import { AppButtons, type AppId } from "../parts.tsx"

const a = messages.apps
const SHOT: Partial<Record<AppId, string>> = {
  web: "/shots/web-dashboard.png",
  admin: "/shots/admin-status.png",
  kiosk: "/shots/kiosk-door.png",
}

function Section({ app }: { readonly app: AppId }) {
  const m = a[app]
  const shot = SHOT[app]
  const body = (
    <Stack gap="item">
      <Prose>
        <p>{m.what}</p>
      </Prose>
      <AppButtons app={app} />
    </Stack>
  )
  return (
    <Panel title={m.title} headingLevel={2} description={m.who}>
      {shot === undefined ? (
        body
      ) : (
        <Columns count={2}>
          {body}
          <Photo src={shot} alt="" ratio="16:9" />
        </Columns>
      )}
    </Panel>
  )
}

export function HubB() {
  return (
    <Stack gap="section">
      <Section app="web" />
      <Section app="admin" />
      <Section app="kiosk" />
      <Section app="mobile" />
      <Section app="desktop" />
    </Stack>
  )
}
