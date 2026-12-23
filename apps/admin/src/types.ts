// 앱이 쓰는 형 — core · realtime · api의 형을 한 곳에서 다시 내보낸다(형을 손으로 다시 적지 않는다 — D-022)
export type { Device, Role } from "@vso/core"
export type {
  DeviceEntry,
  LocalReason,
  OfficeData,
  RealtimeSnapshot,
} from "@vso/realtime/browser"
export type {
  Account,
  AdminStatus,
  AutomationRule,
  ControlEntry,
  ControlLog,
  ControlResult,
  FaultBoard,
  RuleRun,
  Suggestion,
  SuggestionApplied,
  SuggestionChange,
  SuggestionList,
  RoomUsage,
  RoomUsageReport,
  Terminal,
  TerminalAbilities,
} from "@vso/api"
