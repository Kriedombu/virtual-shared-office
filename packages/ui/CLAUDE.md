# packages/ui — 관제 전용 웹 부품

- 역할: kriedombu-ui 위에 관제 전용 부품 아홉(플랜 3장 6번)을 낸다. 웹 전용. 판정 표 `docs/judgement/06-ui.md`(U-1-U-16)
- 가져다 써도 되는 것: kriedombu-ui · react · react-dom(셋 다 peer — 개발 의존은 catalog `web` 판) · packages/tokens. **core · api · realtime은 형만 가져오는 것(import type)도 금지** — 레포 의존 그림의 packages끼리 줄은 ui → tokens 하나뿐이다(U-12 · 린트가 막음)
- 건드리면 안 되는 곳: apps/\* · tokens 밖의 packages/\*
- 상태 값(기기 · 명령 일곱 · 재실 셋) · 오류 꼴(api A-7)은 **앱이 ui의 형으로 바꿔 넘긴다**. 대응 표 자리: 앱마다 `src/status.ts`(먼저 순서 7부터) — `toneMap<CommandStatus>({ … })`처럼 core 타입을 K로 적으면 빠진 값이 형 오류(D-022)
- 화면 문구를 품지 않는다 — 글은 앱의 `src/messages.ts`가 넘긴다(U-14 · 린트가 한글 글 리터럴 · JSX 글을 막음). 개발자 오류 글은 영어
- 색 · 크기 숫자를 쓰지 않는다(U-10): 모양은 kriedombu-ui 부품의 속성 · 테마 역할 `var(--…)` · 밀도 토큰 `var(--kui-…)`로만. CSS 파일을 두지 않는다(시험이 막음). 패키지 부품을 덮지 않는다(U-11 — `kriedombu-ui check src sample`)

## 부품

| 부품(내보내는 이름)                                                                           | 판정 표 | kriedombu-ui / 직접                                                                                       | 하지 않는 일                                   |
| --------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 상태 색 `toneMap<K>()` · `Tone`                                                               | U-1     | 대응 함수만(모양 없음) — tone = `StatusTone` 다섯                                                         | 색 값을 냄 · K를 추론함(적지 않으면 형 오류)   |
| 실시간 수치 카드 `LiveStatTiles`                                                              | U-2     | `StatTiles` 위 · 끊김 · 기준 넘음은 hint의 `StatusBadge`(아이콘 + 글)                                     | 라이브 영역(1초 갱신 낭독) · 직접 그린 카드    |
| 도면 위 기기 표시 `FloorPlan` · `PlanSpot` · `DeviceMarker`                                   | U-3     | **직접**(패키지에 없음): 도면 SVG + 도면 좌표 비율로 놓는 칸. 누르는 대상은 `Button`(outline) + `Tooltip` | 명령 상태를 받음(입력에 자리 없음) · 크기 숫자 |
| 연결 모드 표시 `ConnectionNotice`                                                             | U-4     | 서버 = `StatusLine` · 로컬 · 끊김 = `Alert`(warning · 라이브 아님)                                        | 인증 · 권한 거절을 모드로 보임                 |
| 명령 진행 표시 `CommandProgress`                                                              | U-5     | `StatusLine` + `BusyMark` + `StatusBadge` — 늘 같은 줄                                                    | 기기 표시 자리에 그림                          |
| 「다시 맞추는 중」 `SyncingNotice` · `ControlLock` · `useControlLock` · `useHeldWhileSyncing` | U-6     | `BusyNote` · Context 잠금 신호 · 맞추는 동안 앞 값 붙잡기                                                 | 반쯤 바뀐 값을 보임                            |
| 인증 · 권한 오류 `SignInRequired` · `ActionDenied`                                            | U-7     | `ErrorState`(+ 데모 로그인 길) · `Alert`(danger)                                                          | 로컬 시뮬레이션처럼 보임                       |
| 재실 `OccupancyStatus`                                                                        | U-8     | `StatusBadge` + 마지막 정상 보고 글(알 수 없음은 neutral 고정 · 수 자리 없음)                             | 「0명」 · 「없음」처럼 보임                    |
| 「함께 쓰는 데모」 `sharedDemoTop` · `SharedDemoStrip` · `SharedDemoAlert`                    | U-9     | web `SiteFrame.top` 데이터 · kiosk `Banner` strip · admin `Alert`(info). 짧은 글은 필수                   |                                                |

## 견본 쪽(개발 전용 — `sample/`)

- 부품 아홉 · 넘침 자료 · 간격 대조 짝을 한 쪽에 둔 Vite 앱. **어느 앱 번들에도 들어가지 않는다**(앱이 가져오지 않음 · 빌드 결과는 `sample/dist` — git 밖). 글은 `sample/messages.ts` 한 파일
- 띄우기: `pnpm --filter @vso/ui sample`. 게이트: 루트 `pnpm check:ui`(`scripts/checks/check-ui.mjs` — 빌드 → preview → chromium 360 · 768 · 1280 × 라이트 · 다크 → 닫음)
- 간격 대조표: `docs/judgement/06-ui-간격.md`(`node scripts/checks/check-ui.mjs --table docs/judgement/06-ui-간격.md`로 다시 씀)

## 시험

- 단위(Vitest + happy-dom · `@testing-library/react`): `src/tone.test.ts`(U-1) · `src/parts.test.tsx`(U-2-U-5 · U-7-U-9 · U-14) · `src/syncing.test.tsx`(U-6) · `src/source-rules.test.ts`(U-10 CSS 없음) · `sample/messages.test.ts`(U-14 합니다체 · 하이픈). 시험 이름 앞에 U 번호
- 형 시험은 `expectTypeOf`(억제 주석 `@ts-expect-error`는 kuiLint `no-suppression`이 막는다) — tsc가 판정
- 시험은 패키지 안쪽 이름(`data-slot`)이 아니라 이 패키지의 `data-part`로 고른다(`kriedombu-ui check`가 딥 임포트로 막음)
