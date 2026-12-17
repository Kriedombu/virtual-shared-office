// 진입점 ./sim — 기기 시뮬레이터 계산(명령 접수 · 기기 쪽 처리 · 장애 계획)
// apps/simulator(서버)와 realtime ./sim(브라우저 안)이 함께 쓴다 — 따로 짜지 않는다(설계 선택 5-1)
export * from "./intake.ts"
export * from "./device.ts"
export * from "./faults.ts"
