// 알림 — 웹 내보내기(브라우저). Expo 알림은 웹을 지원하지 않는다(공식 문서 — 지원 플랫폼 android · ios · 판정 표 20 NT-17).
// 알림 패키지를 웹 번들에 넣지 않으려고 이 파일은 아무 일도 하지 않는다(ios · android는 notify-os.native.ts)
import type { NotifyOs } from "./notify-os-types.ts"

export const notifyOs: NotifyOs = {
  supported: false,
  permission: async () => "unsupported",
  request: async () => "unsupported",
  openSettings: async () => {},
  present: async () => {},
  onOpen: () => () => {},
  takeLaunch: () => null,
}
