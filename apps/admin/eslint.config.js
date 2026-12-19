import { appParts, e2eParts, web } from "@vso/config/eslint-web"

// 관리자 웹 — 공통 설정 + kriedombu-ui 컴포지션 린트(D-005) + 앱 값 · 문구 규칙(판정 표 10 AD-9 · AD-10 — web W1-14 · W1-15 꼴) + E2E 모듈 전역
export default [...web(), ...appParts(), ...e2eParts()]
