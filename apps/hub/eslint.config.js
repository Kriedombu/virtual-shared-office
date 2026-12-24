import { appParts, web } from "@vso/config/eslint-web"

// 데모 허브 — 공통 설정 + kriedombu-ui 컴포지션 린트 + 앱 값 · 문구 규칙(키오스크와 같은 꼴 · E2E 폴더 없음)
export default [...web(), ...appParts()]
