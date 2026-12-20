# packages/core — 도메인

- 역할: 화면 없는 TypeScript. 판정 표 `docs/judgement/02-core.md`(C-1부터 C-11까지)
  - 진입점 `.`: 승인 값(`values.ts` — D-010 · 화면 연결 값 포함) · 도메인 타입과 목표 상태(`domain.ts`) · 명령 상태 일곱과 반영 확인 안 2-b(`command.ts`) · 앞뒤 가리기(`ordering.ts`) · 재실 셋(`occupancy.ts`) · 예약 시간 규칙(`reservation.ts`) · 권한 규칙과 토픽 표(`permission.ts` — 키오스크 단말의 할 수 있는 일 `canKioskAct` 포함 · 판정 표 10 AD-49 · 단말 꼴 문 앞 · 층 입구 `KioskKind` · 볼 수 있는 방 `kioskRoomIds` · 체크인 `canKioskCheckIn` · 지금 끝내기 `canKioskEnd` — 판정 표 11 KI-9 · KI-61 · KI-76 · KI-77 · D-045) · 관제 임계값(`thresholds.ts` — D-026 · 출처를 머리 주석에 · 화면과 E2E가 같은 값을 읽는다 · 판정 표 07 W1-23) · 이상 기록 규칙(`anomalies.ts` `AnomalyLog` — 판정 · 같은 이상 묶기 · 해소 대기 · 보관 · 차례 · 판정 표 03 S-61-S-65. 시계 · 타이머 · ID 함수를 주입 받음 — apps/simulator와 웹 W-1 로컬 시뮬레이션이 함께 씀 · 해소 대기 `ANOMALY_RESOLVE_WAIT_MS` · 보관 `ANOMALY_KEEP`은 `thresholds.ts`) · 앱이 받은 값으로 만드는 이상 알림(`alerts.ts` `AlertBook` — 기준 지표는 `AnomalyLog` 그대로 · 끊김 `deviceStale`(웹 관제와 모바일이 함께 씀) · 재실 알 수 없음 · 합쳐 200건 · 판정 표 15 MB-30-MB-37 · D-029) · 관제 화면 값(`values.ts` 끝 — 기기 「끊김」 5초 · 1초 갱신 허용 폭 · 판정 표 07 「사람이 정할 것」 4 · 5번)
  - 진입점 `./sim`: 명령 접수 다섯 단계(`sim/intake.ts` — 기록 열쇠 = 주체 범위(`principalScope`) + 명령 ID · 같은 키 다른 내용 `IDEMPOTENCY_KEY_REUSED` · 거절도 기록 · 판정 표 03b B-8-B-11). 거절 코드(`IntakeRejectReason`)와 검사 차례는 계약 `CommandRejectionCode`의 순서(우선순위)와 같다 — `MALFORMED` → `GENERATION_MISMATCH` → `IDEMPOTENCY_KEY_REUSED` → `UNKNOWN_DEVICE` → `INVALID_TARGET` → `FORBIDDEN`(apps/simulator `test/contract-types.test.ts`가 본다 · 판정 표 05 A-14) · 기기 쪽 처리 기록과 명령 줄(`sim/device.ts`) · 고정 시드 난수와 장애 계획(`sim/faults.ts`) · 주기 보고의 값 변화(`sim/device.ts` `evolveValues`). apps/simulator와 realtime `./sim`이 함께 쓴다(설계 선택 5-1)
- 가져다 써도 되는 것: 없음(다른 workspace 패키지 · React · Node 내장 모듈 금지 — 브라우저 · React Native · Node 모두에서 돈다)
- 시계 · 타이머 · 난수(`Math.random`)를 함수 안에서 직접 쓰지 않는다 — 때(`now`)와 시드는 부르는 쪽이 넘긴다. 같은 입력이면 같은 결과
- 시간은 epoch ms와 Asia/Seoul 고정 오프셋으로만 계산한다. `pnpm test`는 시간대 셋에서 돈다
- 승인 값을 바꾸려면 `docs/decisions.md`부터 고친다
- 건드리면 안 되는 곳: apps/* · 다른 packages/*
