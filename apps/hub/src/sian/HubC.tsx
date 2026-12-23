// 시안 C — 사람(페르소나)별 길(와이어프레임 고를 것 14-C). 길마다 쓰는 앱을 차례로. 판정 뒤 지운다
import { Columns, Panel, Prose, Stack } from "kriedombu-ui"
import { messages } from "../messages.ts"
import { AppButtons, type AppId } from "../parts.tsx"

const a = messages.apps
const s = messages.sian

function Way({
  title,
  text,
  apps,
}: {
  readonly title: string
  readonly text: string
  readonly apps: readonly AppId[]
}) {
  return (
    <Panel title={title} headingLevel={2} description={text}>
      <Stack gap="card">
        {apps.map((app) => (
          <Stack key={app} gap="item">
            <Prose>
              <p>
                <strong>{a[app].title}</strong> — {a[app].what}
              </p>
            </Prose>
            <AppButtons app={app} />
          </Stack>
        ))}
      </Stack>
    </Panel>
  )
}

export function HubC() {
  return (
    <Columns count={3}>
      <Way
        title={s.tenant.title}
        text={s.tenant.text}
        apps={["web", "mobile"]}
      />
      <Way
        title={s.manager.title}
        text={s.manager.text}
        apps={["admin", "web"]}
      />
      <Way
        title={s.visitor.title}
        text={s.visitor.text}
        apps={["kiosk", "desktop"]}
      />
    </Columns>
  )
}
