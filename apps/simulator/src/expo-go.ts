// Expo Go 길 2의 여는 링크 · 번들 주소를 받는 곳(D-075) — `exps://<이 서버>/go/<모바일 웹 호스트>` · 매니페스트의 번들 `https://<이 서버>/go/<호스트>/_expo/…`
// 까닭: iOS Expo Go는 개발용 React Native 빌드라 업데이트로 연 앱도 「번들 주소의 호스트」로 개발 연결 `wss://<호스트>/message`를 열고,
//   실패하면 곧 다시 붙는다(Expo Go `EXReactAppManager.mm` bundleUrl · react-native RCTPackagerConnection · RCTReconnectingWebSocket — 소켓 여럿).
//   번들이 Vercel이면 그 되풀이가 Vercel DDoS 방어에 걸려 같은 IP의 모든 요청이 검문(403)으로 돈다(2026-12-23 아이패드 하나 2분에 /message 약 560건 · 검증기록 16 §10).
//   그래서 ① 여는 링크 · 번들 요청은 모바일 웹(Vercel)의 `/go`로 돌려보내고(302 — expo-platform 머리글은 클라이언트가 그대로 다시 보냄 · 번들은 302를 따라 받음)
//   ② `/message` WebSocket은 받아서 붙잡아 둔다 — 받으면 다시 붙지 않는다(맥 LAN에서 앱을 띄운 60초 동안 다시 붙기 0번)
// 돌려보낼 곳은 주소에 든 호스트지만 허용 출처(ALLOWED_ORIGINS — 공개 배포는 Vercel 주소 넷) 안의 https 출처만 — 아무 곳으로나 돌려보내지 않는다.
// 허용 목록이 없으면(로컬 · 시험) 돌려보내지 않는다(404). 받아 둔 연결에는 아무것도 보내지 않고 받은 것도 버린다(개발 도구를 열지 않음)
import type { IncomingMessage } from "node:http"
import type { Duplex } from "node:stream"
import { WebSocketServer, type WebSocket } from "ws"

export const EXPO_GO_PREFIX = "/go/"
export const PACKAGER_PATH = "/message"
/** 받아 두는 개발 연결 수 한도 — 넘으면 503(서버 자원 보호 · 보는 사람 한 명에 서넛) */
export const PACKAGER_MAX = 200
/** 앞단 프록시가 조용한 연결을 끊지 않게 보내는 ping 간격 */
export const PACKAGER_PING_MS = 30_000

/**
 * `GET|HEAD /go/<호스트>[/나머지]` → 돌려보낼 주소(`https://<호스트>/go[/나머지]` · 쿼리 그대로) · 아니면 undefined
 * 호스트의 https 출처가 허용 목록에 없으면 undefined(404로 떨어짐)
 */
export function expoGoRedirect(
  method: string | undefined,
  rawUrl: string | undefined,
  allowedOrigins: readonly string[] | undefined
): string | undefined {
  if (method !== "GET" && method !== "HEAD") return undefined
  if (allowedOrigins === undefined) return undefined
  const url = new URL(rawUrl ?? "/", "http://localhost")
  if (!url.pathname.startsWith(EXPO_GO_PREFIX)) return undefined
  const [host, ...rest] = url.pathname.slice(EXPO_GO_PREFIX.length).split("/")
  if (host === undefined || !/^[a-z0-9.-]+$/i.test(host)) return undefined
  const origin = `https://${host.toLowerCase()}`
  if (!allowedOrigins.includes(origin)) return undefined
  const tail = rest.length > 0 ? `/${rest.join("/")}` : ""
  return `${origin}/go${tail}${url.search}`
}

/** `/message` WebSocket을 받아 붙잡아 두는 곳 — 업그레이드 요청을 넘기면 받는다 */
export function createPackagerHold(max = PACKAGER_MAX) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 })
  const held = new Set<WebSocket>()
  const ping = setInterval(() => {
    for (const ws of held) ws.ping()
  }, PACKAGER_PING_MS)
  ping.unref()
  return {
    held: () => held.size,
    accept(req: IncomingMessage, socket: Duplex, head: Buffer): void {
      if (held.size >= max) {
        socket.end("HTTP/1.1 503 Service Unavailable\r\n\r\n")
        return
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        held.add(ws)
        ws.on("message", () => {})
        ws.on("error", () => {})
        ws.on("close", () => held.delete(ws))
      })
    },
    close: async () => {
      clearInterval(ping)
      for (const ws of held) ws.terminate()
      await new Promise<void>((resolve) => wss.close(() => resolve()))
    },
  }
}
