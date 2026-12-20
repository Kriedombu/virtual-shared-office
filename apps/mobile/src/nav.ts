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
  alerts: undefined
  rooms: undefined
}
