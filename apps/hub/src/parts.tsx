// 허브 조각 — 서버 상태 줄(H-1.3) · 앱마다 역할 단추(H-1.4) · 모바일 길 넷(H-1.5). 시안 A · B · C가 함께 쓴다
import {
  Alert,
  ButtonGroup,
  ButtonLink,
  CardGrid,
  Code,
  LinkCard,
  Photo,
  Prose,
  RetryButton,
  Stack,
} from "kriedombu-ui"
import { demoLink, urls } from "./config.ts"
import { messages } from "./messages.ts"
import type { ServerStatus } from "./server.ts"

const t = messages

export function ServerNotice({ status }: { readonly status: ServerStatus }) {
  switch (status.phase) {
    case "checking":
      return <Alert tone="info" live="status" title={t.server.checking} />
    case "waking":
      return (
        <Alert
          tone="warning"
          live="status"
          title={t.server.wakingTitle}
          description={t.server.waking(status.seconds)}
        />
      )
    case "ready":
      return (
        <Alert
          tone="success"
          live="status"
          title={t.server.ready}
          description={t.server.readyText}
        />
      )
    case "unreachable":
      return (
        <Alert
          tone="danger"
          live="alert"
          title={t.server.unreachableTitle}
          description={t.server.unreachable}
        >
          <RetryButton label={t.server.retry} onRetry={status.retry} />
        </Alert>
      )
  }
}

export type AppId = "web" | "admin" | "kiosk" | "mobile" | "desktop"

/** 앱마다 여는 단추 — 첫째는 채운 단추, 나머지는 테두리 */
export function AppButtons({ app }: { readonly app: AppId }) {
  switch (app) {
    case "web":
      return (
        <ButtonGroup align="start">
          <ButtonLink href={demoLink(urls.web, "user")}>
            {t.roles.user}
          </ButtonLink>
          <ButtonLink variant="outline" href={demoLink(urls.web, "operator")}>
            {t.roles.operator}
          </ButtonLink>
          <ButtonLink variant="outline" href={demoLink(urls.web, "admin")}>
            {t.roles.admin}
          </ButtonLink>
        </ButtonGroup>
      )
    case "admin":
      return (
        <ButtonGroup align="start">
          <ButtonLink href={demoLink(urls.admin, "admin")}>
            {t.roles.admin}
          </ButtonLink>
          <ButtonLink variant="outline" href={demoLink(urls.admin, "operator")}>
            {t.roles.operator}
          </ButtonLink>
        </ButtonGroup>
      )
    case "kiosk":
      return (
        <ButtonGroup align="start">
          <ButtonLink href={demoLink(urls.kiosk, "trial")}>
            {t.roles.trial}
          </ButtonLink>
        </ButtonGroup>
      )
    case "mobile":
      return <MobileWays />
    case "desktop":
      return (
        <ButtonGroup align="start">
          <ButtonLink variant="outline" href={demoLink(urls.kiosk, "trial")}>
            {t.apps.desktop.open}
          </ButtonLink>
          <ButtonLink
            variant="outline"
            href={`${urls.repo}#readme`}
            target="_blank"
          >
            {t.apps.desktop.local}
          </ButtonLink>
        </ButtonGroup>
      )
  }
}

/** 모바일 길 넷(H-1.5) — QR은 카드 하나(CardGrid 작은 카드 · 크기는 패키지가 정함). 카드가 곧 exps:// 링크라 휴대폰에서는 누르면 Expo Go로 열린다(업계 대조 H7) */
function MobileWays() {
  const m = t.apps.mobile
  return (
    <Stack gap="item">
      <CardGrid size="sm" photoRatio="1:1">
        <LinkCard
          href={urls.expoGo}
          title={m.expoGo}
          description={m.qrCaption}
          media={<Photo src="/shots/mobile-expo-go-qr.png" alt={m.qrAlt} />}
        />
      </CardGrid>
      <Prose>
        <p>
          {m.address} <Code>{urls.expoGo}</Code>
        </p>
      </Prose>
      <ButtonGroup align="start">
        <ButtonLink href={urls.mobile}>{m.browser}</ButtonLink>
        <ButtonLink variant="outline" href={urls.apk}>
          {m.apk}
        </ButtonLink>
        <ButtonLink variant="outline" href={urls.iosSim}>
          {m.iosSim}
        </ButtonLink>
      </ButtonGroup>
    </Stack>
  )
}
