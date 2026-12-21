// 두 알림 파일(notify-os.ts — 웹 내보내기 · notify-os.native.ts — ios · android)이 내는 같은 꼴(판정 표 20)
import type { Note } from "./model/notify.ts"

/**
 * 알림 권한 — unsupported: 웹(Expo 알림은 웹을 지원하지 않음 — NT-17)
 * undetermined: 아직 묻지 않음(M-2 「알림 켜기」) · denied: 거절(M-2 「설정 열기」 — NT-15) · granted: 켜짐
 */
export type NotifyPermission =
  "unsupported" | "undetermined" | "denied" | "granted"

export type NotifyOs = {
  readonly supported: boolean
  permission(): Promise<NotifyPermission>
  /** 운영체제 권한 창 — 사람이 「알림 켜기」를 누를 때만(와이어프레임 12 — 앱을 열자마자 묻지 않음) */
  request(): Promise<NotifyPermission>
  /** 휴대폰 설정의 이 앱 쪽 */
  openSettings(): Promise<void>
  /** 앱이 내는 로컬 알림 한 장(곧바로 — 서버 푸시 아님 · NT-8) */
  present(note: Note): Promise<void>
  /** 사람이 알림을 누름 → 그 알림 ID(묶음이면 null). 돌려준 함수로 그만 받음 */
  onOpen(fn: (alertId: string | null) => void): () => void
  /** 앱이 꺼져 있다가 알림을 눌러 열렸으면 그 알림(한 번만 — 읽으면 지움) */
  takeLaunch(): { readonly alertId: string | null } | null
}
