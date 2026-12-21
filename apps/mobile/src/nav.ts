// 아래 탭 셋의 이름과 넘기는 값(MB-9 · 정할 것 4 — React Navigation bottom tabs)
export type TabParams = {
  /** 알림에서 누르면 그 기기(재실 알림은 그 방)를 연다(MB-32) */
  control:
    | {
        readonly deviceId?: string
        readonly roomId?: string
        readonly at?: number
      }
    | undefined
  /** 운영체제 알림을 누르면 그 알림(묶음이면 alertId 없음 — M-2 맨 위 · 판정 표 20 NT-7) */
  alerts:
    | {
        readonly alertId?: string
        readonly at?: number
      }
    | undefined
  rooms: undefined
}
