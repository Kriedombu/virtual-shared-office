# packages/realtime — 실시간 연결

- 역할: 연결 인터페이스 · 다시 붙기 · 구독 관리 · 다시 맞추기(1-7단계) · 명령 진행 · 로컬 시뮬레이션 넘어가기. 판정 표 `docs/judgement/04-realtime.md`(R-1-R-29)
- 가져다 써도 되는 것: packages/core만(React · React Native · Node 내장 모듈 금지 — React Native의 AppState는 앱이 넘긴다)
- 건드리면 안 되는 곳: apps/\* · core 밖의 packages/\*
- 서버 프로토콜(토픽 · 메시지 꼴 · REST 경로 · 이유 코드)의 기준은 apps/simulator 코드다

## 진입점

| 진입점      | 무엇                                                                                                                         |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `./browser` | `createBrowserRealtime` — 전역 WebSocket · fetch · `document.visibilityState`(숨김 2분이면 놓음 · 키오스크는 끔)             |
| `./native`  | `createNativeRealtime` — React Native 전역 WebSocket · fetch · 앱이 넘긴 AppState(background 30초 · 뒤에서는 다시 붙기 멈춤) |
| `./sim`     | `createLocalSimulator` — 브라우저 안 시뮬레이터(로컬 시뮬레이션 엔진). 계산은 core `./sim` 그대로                            |
| `.`         | 조건 순서 types → react-native → browser → default(`./native` 또는 `./browser`)                                              |

- 웹 번들에 `./native`, 모바일 ios · android 번들에 `./browser`가 섞이면 `pnpm check:boundary`가 막는다

## 모듈

| 파일            | 역할                                                                                                                                                                                                                                                                                                                                                                                                | 하지 않는 일                  |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `client.ts`     | `RealtimeClient` — 불변 스냅숏 + 구독(`getSnapshot` · `subscribe`) · 다시 맞추기 · 명령 · 모드 · 한살이 · `renewLink()`(토큰을 갱신한 뒤 곧바로 새 토큰으로 다시 붙음 — 끊김으로 치지 않음 · 판정 표 11 사람이 정할 것 5번) · 실시간 단계 이벤트는 모았다가 core `LIVE_BATCH_MS` 뒤 한 번에 적용(`applyEvents` — 규칙은 `applyEvent`와 한 벌 · 다른 커밋 전에 먼저 비움 · 판정 표 17 PF-23 · D-057) | 화면 문장(까닭은 코드로 냄)   |
| `mqtt/codec.ts` | MQTT 5 패킷 쓰기 · 읽기(Uint8Array · 직접 짠 UTF-8)                                                                                                                                                                                                                                                                                                                                                 | Buffer · TextEncoder에 기대기 |
| `mqtt/link.ts`  | 연결 하나 — CONNECT · 구독 · QoS 1 발행 · Keep Alive · 끊김 판정 · 서버 DISCONNECT 받으면 곧바로 닫기                                                                                                                                                                                                                                                                                               | 다시 붙기                     |
| `backoff.ts`    | 다시 붙기 간격(1 · 2 · 4 · 8 · 16 · 30초 · ±20%)                                                                                                                                                                                                                                                                                                                                                    |                               |
| `paint.ts`      | 화면 알림 차례 `createPaintScheduler` — 조용하면 다음 그림 차례 · 몰리면 core `PAINT_MIN_GAP_MS`에 한 번 · `schedule(true)`는 간격을 건너뜀(사람이 누른 명령 — W2-3). 앱 `live.ts` 셋이 씀(D-048 · 검증기록 13 §11-4)                                                                                                                                                                               | 화면 구독자 관리(앱이 함)     |
| `resend.ts`     | 재전송 정책(같은 세대 · 1번 · 30초 안)                                                                                                                                                                                                                                                                                                                                                              |                               |
| `protocol.ts`   | 서버 메시지 · 전체 상태 꼴과 확인                                                                                                                                                                                                                                                                                                                                                                   |                               |
| `env.ts`        | 주입 꼴 — 시계 · 소켓 · REST · 한살이                                                                                                                                                                                                                                                                                                                                                               | DOM · Node 형                 |
| `adapter.ts`    | 전역 WebSocket · fetch 감싸기(두 어댑터가 함께 씀)                                                                                                                                                                                                                                                                                                                                                  |                               |
| `testing/`      | 시험용 가짜(시계 · 브로커 · REST · document · AppState) — 진입점에 들지 않는다                                                                                                                                                                                                                                                                                                                      |                               |

## 지킬 것

- 승인 값(Keep Alive 10초 · 다시 붙기 간격 · 숨김 2분 · 앱 30초 · 재전송 1번 30초)은 core `values.ts`에서만 가져온다(D-010)
- 정해진 시각에 해야 하는 일(PINGREQ)은 타이머 하나에만 맡기지 않는다 — 바쁜 브라우저가 메시지 처리는 돌리면서 타이머만 20초 실행하지 않은 적이 있다(기아 상태 — starvation). `MqttLink`는 받을 때마다 PINGREQ 시각을 본다(D-049 · 검증기록 13 §11-5)
- 로컬로 넘어가는 시간(끊긴 뒤 10초)은 앱이 앞에 있을 때만 센다 — 다시 붙기를 멈춘 동안(뒤 · 놓음)은 세지 않고 뒤로 갈 때 셈을 버린다(Android는 뒤로 간 앱의 TCP 연결을 몇 초 뒤 끊음 · 검증기록 15 §7)
- 뒤로 가 놓는 일(앱 30초 · 숨김 2분)은 타이머 하나에만 맡기지 않는다 — Android는 앱이 뒤에 있으면 JS 타이머가 멈출 수 있다(RN 이슈 #54534 · Doze). 돌아온 때 뒤에 있던 시간으로 다시 판단하고, 다시 붙기를 멈춘 채 뒤에서 끊기면 그 자리에서 놓는다(검증기록 20 §5-2)
- 「한 번에 바꿈」은 `applySync` 동기 함수 하나 · `commit` 한 번(알림 한 번). 그 안에 기다림(await)을 넣지 않는다
- 늦게 온 비동기 결과는 `linkSeq`(연결 시도) · `round`(맞춤 차례)로 버린다
- 시계 · 타이머 · 난수 · 소켓 · REST · 한살이는 주입한다. 시험은 가짜 시계로 감고 고정 시간을 기다리지 않는다
- 숨겨 · 뒤로 가 연결을 놓은 동안(released)은 화면의 REST 주기도 멈춘다 — 판정은 `mayPoll(snap)` 하나(앱은 `src/poll.ts`로 부름 · 모바일도 같은 함수를 씀 · 판정 표 13 DR-14 · 검증기록 13 §11-2)
- 화면 문장은 앱의 `src/messages.ts`가 정한다 — 여기서는 까닭 코드(`LocalReason` · `RealtimeError.code` · `LogKind`)만 낸다

## 시험

- 단위: `src/*.test.ts`(Vitest + 가짜 연결 · 가짜 시계 · 가짜 REST). 시험 이름 앞에 R 번호
- 통합: apps/simulator `test/realtime.test.ts`(실제 서버 포트 0 · Node 26 전역 WebSocket · fetch — D-018)
