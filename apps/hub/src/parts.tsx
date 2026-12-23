// 허브 조각 — 서버 상태 줄(H-1.3) · 앱마다 역할 단추(H-1.4) · 모바일 길 넷(H-1.5)
import {
  Alert,
  ButtonGroup,
  ButtonLink,
  CodeBlock,
  Photo,
  Prose,
  RetryButton,
  Row,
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
      // 준비되면 서버 이야기 대신 함께 쓰는 데모 · 초기화 안내 한 줄(사용자 2026-12-24 「서버가 준비되었습니다 없애고 초기화 안내만」 → 「a로」)
      return <Alert tone="info" live="status" title={t.shared} />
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

/** 데스크톱 칸 시안(개발 서버에서만 ?desk=b|c|d — 고른 뒤 지움) · 기본은 권고 a */
export type DeskSian = "a" | "b" | "c" | "d"
const deskParam = import.meta.env.DEV
  ? new URLSearchParams(location.search).get("desk")
  : null
export const deskSian: DeskSian =
  deskParam === "b" || deskParam === "c" || deskParam === "d" ? deskParam : "a"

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
      return (
        <ButtonGroup align="start">
          <ButtonLink href={urls.mobile}>{t.apps.mobile.browser}</ButtonLink>
          <ButtonLink variant="outline" href={urls.apk}>
            {t.apps.mobile.apk}
          </ButtonLink>
          <ButtonLink variant="outline" href={urls.iosSim}>
            {t.apps.mobile.iosSim}
          </ButtonLink>
        </ButtonGroup>
      )
    case "desktop":
      return (
        <ButtonGroup align="start">
          <ButtonLink variant="outline" href={demoLink(urls.kiosk, "trial")}>
            {t.apps.desktop.open}
          </ButtonLink>
          {/* 실행 명령을 칸 안에 보이는 시안(a · c)에서는 「로컬에서 띄우는 법」 링크가 겹쳐 뺌 */}
          {(deskSian === "b" || deskSian === "d") && (
            <ButtonLink
              variant="outline"
              href={`${urls.repo}#readme`}
              target="_blank"
            >
              {t.apps.desktop.local}
            </ButtonLink>
          )}
        </ButtonGroup>
      )
  }
}

/** 모바일 길(H-1.5) — QR 그림 옆에 설명 · 손으로 칠 주소(사용자 2026-12-24 「qr은 카드로 만들지마」 · 가로로 길게). 단추는 AppButtons가 카드 끝에 */
export function MobileWays() {
  const m = t.apps.mobile
  return (
    <Row gap="card" align="start">
      <div className="hub-qr">
        <Photo src="/shots/mobile-expo-go-qr.png" alt={m.qrAlt} ratio="1:1" />
      </div>
      <div className="hub-grow">
        <Stack gap="item">
          <Prose>
            <p>{m.qrCaption}</p>
            <p>{m.address}</p>
          </Prose>
          <CodeBlock lang={m.addressLang} copyLabel={m.copy}>
            {urls.expoGo}
          </CodeBlock>
        </Stack>
      </div>
    </Row>
  )
}
