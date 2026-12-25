// 화면 H-1 데모 허브(화면 정리 H-1 · 와이어프레임 ⑲ · 시안 대장 10절)
// SiteFrame(머리 · 꼬리말) + OverviewPage(hero 글만 — 단추 · 그림 없음(사용자 2026-12-24) · 서버 상태 알림 · 앱 패널) — 시안 A(사용자 2026-12-24 「A안」 · 협업 요청 C-87)
import { Code as CodeIcon } from "lucide-react"
import { OverviewPage, SiteFrame } from "kriedombu-ui"
import { doc, serverUrl, urls } from "./config.ts"
import { Apps } from "./Apps.tsx"
import { messages } from "./messages.ts"
import { ServerNotice } from "./parts.tsx"
import { useHashTarget } from "./hash.ts"
import { useServerStatus } from "./server.ts"

const t = messages

export function App() {
  const status = useServerStatus(serverUrl)
  useHashTarget(status.phase)
  return (
    <SiteFrame
      brand={{ name: t.appName, href: "/" }}
      nav={[]}
      navTitle={t.appName}
      tools={[{ href: urls.repo, label: t.source, icon: <CodeIcon /> }]}
      footer={{
        links: [
          { href: `${urls.repo}#readme`, label: t.footer.readme },
          { href: doc("docs/judgement"), label: t.footer.judgement },
          { href: doc("docs/decisions.md"), label: t.footer.decisions },
        ],
        lines: [t.footer.line],
      }}
    >
      <OverviewPage
        hero={{
          eyebrow: t.hero.eyebrow,
          title: t.hero.title,
          text: t.hero.text,
        }}
        notice={
          // .hub-notice — 알림 아이콘 세로 자리를 제목 줄에 맞춤(app.css · 사용자 2026-12-24 「저건 네가 수정할 수 있잖아」 · K-31 회신 뒤 지움)
          <div className="hub-notice">
            <ServerNotice status={status} />
          </div>
        }
      >
        <Apps />
      </OverviewPage>
    </SiteFrame>
  )
}
