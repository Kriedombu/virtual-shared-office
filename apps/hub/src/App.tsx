// 화면 H-1 데모 허브(화면 정리 H-1 · 와이어프레임 ⑲ · 시안 대장 10절)
// SiteFrame(머리 · 위 밴드 · 꼬리말) + OverviewPage(hero · 서버 상태 알림 · 앱 패널). 시안 B · C는 개발 서버에서만 ?sian=b|c로 본다(판정 뒤 지움)
import { Code as CodeIcon } from "lucide-react"
import { OverviewPage, SiteFrame } from "kriedombu-ui"
import { demoLink, doc, serverUrl, urls } from "./config.ts"
import { HubA } from "./HubA.tsx"
import { messages } from "./messages.ts"
import { ServerNotice } from "./parts.tsx"
import { useServerStatus } from "./server.ts"
import { HubB } from "./sian/HubB.tsx"
import { HubC } from "./sian/HubC.tsx"

const t = messages

const sian = import.meta.env.DEV
  ? new URLSearchParams(location.search).get("sian")
  : null

export function App() {
  const status = useServerStatus(serverUrl)
  return (
    <SiteFrame
      brand={{ name: t.appName, href: "/" }}
      nav={[]}
      navTitle={t.appName}
      tools={[{ href: urls.repo, label: t.source, icon: <CodeIcon /> }]}
      top={{ label: t.siteNotice, text: t.shared, shortText: t.sharedShort }}
      footer={{
        groups: [
          {
            title: t.footer.docs,
            links: [
              { href: `${urls.repo}#readme`, label: t.footer.readme },
              { href: doc("docs/judgement"), label: t.footer.judgement },
              { href: doc("docs/decisions.md"), label: t.footer.decisions },
            ],
          },
        ],
        lines: [t.footer.line],
      }}
    >
      <OverviewPage
        hero={{
          eyebrow: t.hero.eyebrow,
          title: t.hero.title,
          text: t.hero.text,
          primaryAction: {
            label: t.hero.primary,
            href: demoLink(urls.web, "user"),
          },
          secondaryAction: { label: t.hero.secondary, href: urls.repo },
          media: { src: "/shots/web-dashboard.png", alt: t.hero.mediaAlt },
        }}
        notice={<ServerNotice status={status} />}
      >
        {sian === "b" ? <HubB /> : sian === "c" ? <HubC /> : <HubA />}
      </OverviewPage>
    </SiteFrame>
  )
}
