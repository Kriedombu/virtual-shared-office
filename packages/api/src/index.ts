// 진입점 . — React 없는 REST 클라이언트 · 조회 키 · 불러오는 함수(웹 앱 셋과 모바일이 함께 씀)
// 자리 — 시뮬레이터 REST 계약이 생기면 채운다
import { packageName as corePackageName } from "@vso/core"

export const packageName = "@vso/api"

export const apiKeys = {
  info: ["api", "info"] as const,
}

export type ApiInfo = { readonly api: string; readonly core: string }

export function describeApi(): Promise<ApiInfo> {
  return Promise.resolve({ api: packageName, core: corePackageName })
}
