import { uiParts, web } from "@vso/config/eslint-web"

// 웹 부품 패키지 — kriedombu-ui 위에 얹으므로 컴포지션 린트도 함께 건다(D-005)
// + ui 전용 블록: 색 · 크기 숫자(U-10) · 의존(U-12) · 화면 문구(U-14)
export default [{ ignores: ["sample/dist/"] }, ...web(), ...uiParts()]
