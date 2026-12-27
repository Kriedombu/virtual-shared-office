// 진입점 . — React 없는 REST 클라이언트 · 조회 키 · 불러오는 함수(웹 앱 셋과 모바일이 함께 씀)
// React · TanStack Query · Node 내장 모듈을 가져오지 않는다(D-004 — 린트 · 경계 검사가 막는다 · 판정 표 05 A-5)
// 타입은 계약에서만(src/types.ts — A-1c)
import { packageName as corePackageName } from "@vso/core"

export const packageName = "@vso/api"

export * from "./client.ts"
export * from "./keys.ts"
export * from "./renewing.ts"
export * from "./wake.ts"
export type * from "./types.ts"

/** 뼈대 자리(웹 · 모바일 앱이 아직 부름) — 네트워크 없이 도는 조회 하나 */
export const apiKeys = {
  info: ["api", "info"] as const,
}

export type ApiInfo = { readonly api: string; readonly core: string }

export function describeApi(): Promise<ApiInfo> {
  return Promise.resolve({ api: packageName, core: corePackageName })
}
