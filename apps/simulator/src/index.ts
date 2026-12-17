// 모의 기기 서버(MQTT 브로커 + 기기 시뮬레이터 + 상태 저장소 + REST) — 자리
// 브로커 · 서버 기능은 아직 넣지 않는다
import { packageName as corePackageName } from "@vso/core"

export const packageName = "@vso/simulator"

export function describeSimulator() {
  return { simulator: packageName, core: corePackageName }
}
