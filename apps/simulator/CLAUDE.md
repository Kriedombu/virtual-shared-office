# apps/simulator — 모의 기기 서버

- 역할: 한 Node 프로세스 · 한 포트에 REST(HTTP)와 MQTT over WebSocket(`/mqtt` 업그레이드)을 함께 띄운다. 상태는 메모리에만 둔다
- 가져다 써도 되는 것: packages/core(`.` · `./sim`) · aedes · ws(실행 의존). 개발 의존: packages/config · packages/realtime(통합 시험 — D-018) · mqtt · mqtt-packet · vitest
- 건드리면 안 되는 곳: 다른 apps/\* · packages/\*(core를 고쳐야 하면 core 판정 표 C-1-C-11이 그대로 통과하는지 먼저 본다)

## 모듈

| 파일             | 역할                                                                                                                                                                                                                                       | 하지 않는 일                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| `broker.ts`      | aedes 브로커 · WebSocket 붙이기 · Node 26 스트림 감싸기(S-43) · 이유 코드                                                                                                                                                                  | 상태 판단 — 전달만                  |
| `connections.ts` | 토큰 검증 · 서버가 매긴 연결 ID · 토픽 권한(core) · 한도(D-015) · 고른 연결 끊기                                                                                                                                                           | 화면이 보낸 ID를 믿기               |
| `intake.ts`      | 명령 접수(core `intakeCommand` — 기록 열쇠 = 주체 범위 + 명령 ID · 거절도 기록 · B-8-B-11) · 응답을 낸 연결에만(화면 명령 ID로) · 기기로 순번대로 넘기기(기록 열쇠로) · 검토 모드 늦춤(B-14)                                               | 기기 상태 바꾸기                    |
| `devices.ts`     | 기기 시뮬레이터(core `./sim`) — 기기마다 명령 줄 · 처리 기록 10분 · 보고 순번 · 1초 보고(값 변화는 core `evolveValues`) · 장애 주입                                                                                                        | 권한 판단                           |
| `faults.ts`      | 이름 붙인 장애 시나리오                                                                                                                                                                                                                    |                                     |
| `store.ts`       | 한 세대의 상태 저장소(메모리) — 기기 상태 · 재실 · 예약(겹침 검사와 만들기 한 덩어리) · 단말 · 기록                                                                                                                                        | 기다림(await) — 모두 동기 함수      |
| `automation.ts`  | 예약 시작 · 종료 작업(실행 직전 다시 읽기) · 재실 0명 10분 끄기                                                                                                                                                                            | 지난 시각 작업 돌리기               |
| `rest.ts`        | REST 경로 — 데모 로그인 · 전체 상태 · 예약 · 권한 · 단말 · 처음 상태로 · 장애 주입. 명령(바꾸는 요청)은 차례 401 → DEMO_LOCKED → 400 → Idempotency-Key 기록 안에서 처리 → 늦춤. 시험 약속 `/api/review/*`(검토 모드에서만 · 일반 실행 404) | 응답에 토큰 · 등록 코드 원문 남기기 |
| `idempotency.ts` | REST 명령의 Idempotency-Key(backend `remembered()` 꼴) — 범위 = 주체 · 지문 = 메서드 · 경로 · 본문 JSON · 같으면 처음 응답 · 다르면 422 `IDEMPOTENCY_KEY_REUSED` · 던지면 키 없음 · 10분                                                   | 세대를 넘어 기억하기                |
| `config.ts`      | 실행 설정 `DEMO_MODE` · `REVIEW_MODE` · `MOCK_SLOW_MS`(검토 모드에서만 · 기본 600) — 0 · 1이 아니거나 데모 · 검토를 함께 켜면 시작에서 멈춤                                                                                                | 모드 값을 다른 곳에서 읽기          |
| `demo.ts`        | 데모 모드(backend `demo.ts` 꼴 — 불러올 때 한 번 읽는 `isDemo`) · 시드 데모 계정 셋 · 체험 단말 잠금(403 `DEMO_LOCKED`)                                                                                                                    | 그 밖의 동작 막기(되돌림에 맡김)    |
| `server.ts`      | 위를 묶는다 · 서버 세대(`vso/gen` 보관) · 다시 뜸 · 처음 상태로 · 매일 04:00(Asia/Seoul) 되돌림 한 길(결과 로그 한 줄에 걸린 ms — B-4) · 검토 모드면 시험 시계를 얹음                                                                      |                                     |
| `bus.ts`         | 서버 안 토픽 발행 · 구독 · 한 연결에 직접 보내기 · 할 일이 끝날 때까지 기다리기(`idle`)                                                                                                                                                    |                                     |
| `clock.ts`       | 시계 · 타이머 주입(시험은 가짜 시계) · 검토 모드의 시험 시계 `ReviewClock`(고정 · 옮김 — 옮기면 지난 타이머를 시각 차례대로 돌림 · B-6)                                                                                                    | 운영체제 `TZ`에 기대기              |
| `tokens.ts`      | 짧은 토큰 서명(뜰 때마다 무작위 열쇠) · 등록 코드 · 갱신 자격                                                                                                                                                                              | 열쇠를 파일 · 환경 변수에서 읽기    |
| `seed.ts`        | 시드(판 `SEED_VERSION`) — 1개 층 · 회의실 4 · 기기 60 · 시연용 4 · 데모 계정 셋 · 단말 · 예약(뜬 때 + 상대 분 · 올림 없음 — B-5)                                                                                                           | 실제 회사 · 사람 이름 · 연락처      |
| `main.ts`        | 실행 진입점(`PORT` · `HOST` · `TRUST_PROXY` · `DEMO_MODE` · `REVIEW_MODE` · `MOCK_SLOW_MS`) · 공개 데모 배포는 `DEMO_MODE=1` · 로그는 JSON 한 줄                                                                                           | 토큰 · 인증 머리글 · 등록 코드 로그 |

## 시험

- `test/`의 Vitest 통합 시험이 실제 서버(포트 0) · aedes · mqtt.js를 띄우고 끝나면 닫는다. 시험 이름 앞에 판정 표 번호(S-1-S-44 · B-1-B-15)를 붙인다
- `test/b2b.test.ts`는 판정 표 03b(B2B 원문 맞춤)의 통합 줄이다. 데모 · 검토 모드는 서버 옵션 `demo` · `review` · `slowMs`로 켠다(기본값은 실행 설정). 서버 안 기록은 기록 열쇠로 찾는다(`test/helpers.ts` `keyFor` · `hasRecord` · `acceptances`)
- 시간은 가짜 시계(`test/helpers.ts` FakeClock)로 감고, 고정 시간 sleep 대신 사건 · 상태를 기다린다(`waitFor`). 빈도 한도도 손으로 움직이는 시계(`rateNow`)로 본다
- 서버가 끊었다는 판정은 클라이언트 소켓 닫힘이 아니라 서버가 보낸 DISCONNECT(이유 코드)와 서버 쪽 연결 목록으로 한다
- `pnpm test`는 TZ=UTC로 전부 돌린 뒤 예약 시간 시험을 TZ=America/Los_Angeles · Pacific/Kiritimati로 다시 돌린다(S-28)
- `test/realtime.test.ts`는 packages/realtime 브라우저 어댑터(Node 26 전역 WebSocket · fetch)를 실제 서버에 붙이는 통합 시험이다(판정 표 04의 통합 줄 — D-018). 끊김은 `test/realtime-helpers.ts`의 TCP 중계(얼림 · 거절)로 만든다
- `test/main.test.ts`는 Vitest 변환이 아니라 실제 `node src/main.ts`(Node 타입 지우기)를 공개 데모 배포처럼 `DEMO_MODE=1`로 띄워 본다(B-1). 일반 실행에서 시험 약속이 404인지는 루트 `pnpm check:review-off`(B-7)가 같은 진입점으로 본다. 소스에 enum · 생성자 매개변수 속성 같은 지울 수 없는 문법을 쓰지 않는다(`erasableSyntaxOnly` — D-016)
