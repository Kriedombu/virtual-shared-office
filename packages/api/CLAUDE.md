# packages/api — REST 클라이언트와 훅

- 역할: 진입점 둘 — `.`(React 없는 REST 클라이언트 · 조회 키 · 계약 타입: 웹 앱 셋과 모바일) · `./hooks`(TanStack Query 훅: 웹 앱 셋만). 판정 표 `docs/judgement/05-api.md`(A-1-A-18 · [추가] A-19-A-27)
- 가져다 써도 되는 것: packages/core. React · TanStack Query는 peer로만 선언하고 개발 의존은 catalog `web` 판(D-002). `.` 진입점은 React · TanStack Query · Node 내장 모듈 금지 — 린트가 막는다(`eslint.config.js` · A-5)
- 건드리면 안 되는 곳: apps/\* · core 밖의 packages/\* · 레포 루트 `contract/`(계약은 계약 변경 절차로만 — 아래)
- 모바일 번들에 `./hooks`가 들어가면 `pnpm check:boundary`가 막는다

## 파일

| 파일          | 역할                                                                                                                                                                                                                                                                                                | 하지 않는 일                              |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `schema.d.ts` | 계약에서 뽑은 타입(생성 파일 — `pnpm --filter @vso/api contract:types`). 서식 · 린트에서 뺀다                                                                                                                                                                                                       | 손으로 고치기                             |
| `types.ts`    | 계약 타입의 짧은 이름(`components["schemas"]`) · `OkBody` · `BodyOf`                                                                                                                                                                                                                                | 모양을 손으로 쓰기                        |
| `client.ts`   | `createApiClient` — fetch 주입 · 기본 주소 · `Authorization: Bearer`만(주소 쿼리 · 오류 글에 토큰 없음) · 모든 요청 `cache: "no-store"` · 한도 10초 · 오류 꼴 `ApiError.failure.kind`(auth · forbidden · problem · network · timeout · unexpected) · `commandAttempt`(submit 새 키 · retry 같은 키) | DOM · Node 형 · 다시 보내기를 스스로 하기 |
| `renewing.ts` | `renewing(client, renew)` — 401이면 renew 뒤 같은 인자(같은 Idempotency-Key)로 한 번 다시 · 클라이언트 연산 모두를 감싸고 `NOT_RENEWED`(토큰 받기 · 인증 없음 · scope · adminReset)만 뺌 — 앱 셋(web · admin · kiosk)이 이것 하나를 씀(D-113 · 시험 `renewing.test.ts`)                             | 앱마다 연산 목록을 손으로 적기            |
| `keys.ts`     | 조회 키 `queryKeys` — `["vso", 주체 범위, …]` · 인증 없는 조회는 `"public"`                                                                                                                                                                                                                         |                                           |
| `wake.ts`     | 무료 서버를 깨우는 동안 다시 묻기 규칙 한 벌(D-123) — `WAKE`(6번 · 끊김 뒤 10초 · 시간 초과 뒤 2초) · `isWaking`(network · timeout) · `wakingNow` · `wakeRetry` · `wakeDelay`. 로그인 전 첫 요청(web · admin 데모 계정 · 키오스크 체험 시작 · 모바일 로그인)만 씀                                   |
| `index.ts`    | 진입점 `.` — 위를 다시 내보냄 · 뼈대 자리(`describeApi` · `apiKeys`) — 앱이 아직 부름                                                                                                                                                                                                               | React 가져오기                            |
| `hooks.ts`    | 진입점 `./hooks` — 조회 훅 · 명령 훅(`submit` · `retry`) · 끝나면(성공 · 실패 모두) 그 조회 키 무효                                                                                                                                                                                                 |                                           |

## 계약 바꾸기

계약을 고치면 한 커밋에: `contract/openapi.yaml`(판 `info.version`) · `pnpm --filter @vso/api contract:types` · `contract/CHANGELOG.md`에 `| CR-NN |` 줄 · `pnpm lock:update` · 연산을 더하거나 빼면 `docs/키오스크-자격.md` 1절 표에 그 연산의 문 앞 · 층 입구 줄(simulator `kiosk.test.ts` KI-20이 표에 없는 연산을 빨강으로 막음). `pnpm check:contract`(생성 타입이 계약과 같음) · `pnpm check:lock`(잠금)이 게이트에서 본다. 서식은 레포 루트에서 돌린다 — 이 폴더에서 `prettier`를 돌리면 루트 `.prettierignore`를 읽지 않아 `schema.d.ts`를 고친다

## 시험

- Vitest 단위 · 가짜 fetch · 가짜 타이머: `client.test.ts`(A-6 · A-7 · A-8 · A-18 · 운영 기록 A-27) · `keys.test.ts`(A-12 · A-27) · `renewing.test.ts`(D-113 · AR-37) · `types.test.ts`(A-1c · A-4 — 형 검사가 판정)
- `hooks.test.ts`는 `// @vitest-environment happy-dom` · `@testing-library/react` `renderHook`(A-11 · A-18). 개발 의존 `@testing-library/react` · `@testing-library/dom` · `happy-dom` · `react-dom`(catalog `web`)
- 실제 서버에 붙이는 통합 시험은 apps/simulator `test/api-client.test.ts` · `test/contract.test.ts`
