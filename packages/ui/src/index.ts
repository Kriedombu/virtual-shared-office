// 관제 전용 웹 부품 — kriedombu-ui 위에 얹는다(웹 전용 · 판정 표 06 U-1-U-16)
// 직접 만든 것은 도면 위 기기 표시 하나(FloorPlan · PlanSpot · DeviceMarker). 나머지는 kriedombu-ui 부품의 조합이다
// 글은 모두 앱이 넘긴다(U-14) · 상태 값은 앱이 core 타입으로 대응한다(U-1 · U-12 — ui는 core · api에 기대지 않음)
export { toneMap, type Tone, type ToneTable } from "./tone.ts"
export {
  LiveStatTiles,
  type LiveStat,
  type LiveStatTilesProps,
} from "./LiveStatTiles.tsx"
export {
  DeviceMarker,
  FloorPlan,
  PlanSpot,
  type DeviceMarkerProps,
  type FloorPlanProps,
  type PlanSpotProps,
  type ReportedState,
} from "./FloorPlan.tsx"
export {
  ActionDenied,
  CommandProgress,
  ConnectionNotice,
  OccupancyStatus,
  SharedDemoAlert,
  SharedDemoStrip,
  SignInRequired,
  retrySeconds,
  sharedDemoTop,
  type ActionDeniedProps,
  type CommandProgressProps,
  type ConnectionView,
  type OccupancyShow,
  type SharedDemoText,
  type SignInRequiredProps,
} from "./notices.tsx"
export {
  ControlLock,
  SyncingNotice,
  useControlLock,
  useHeldWhileSyncing,
  type SyncingNoticeProps,
} from "./syncing.tsx"
