# apps/kiosk — 입구 사이니지 · 키오스크 화면

- 역할: 입구 사이니지 · 키오스크 화면. React 19.2.8 · Vite · Tailwind 4.3.3 · kriedombu-ui v0.14.0. 판정 표 `docs/judgement/11-kiosk.md`(KI-1-KI-77)
  - 화면 넷(주소 이동 없음 — 단말 자격 하나에 화면 하나): K-1 시작 · 단말 등록(등록 코드 칸 · 체험 단말 단추 둘) · K-2 문 앞 현황판(1280×800) · K-3 대화상자(즉시 예약 · 연장 · 취소 · 체크인 · 지금 끝내기) · K-4 층 입구 안내(1920×1080 · 읽기 전용)
  - 라이트 고정 · `roomy` · `data-radius` base. 숨긴 탭 규칙을 쓰지 않는다(늘 보이는 화면 — KI-6)
- 가져다 써도 되는 것: packages/ui · api(`.`) · realtime(`./browser` · `./sim`) · core · kriedombu-ui(개발 의존: packages/config). api `./hooks`는 쓰지 않는다(키오스크는 사람 세션이 없음)
- 건드리면 안 되는 곳: 다른 apps/\* · packages/\*(바꿀 것이 있으면 packages를 먼저 고친다). admin의 꼴(실시간 연결 · 401 다시 보내기 · 연결 표시)은 가져오지 않고 이 앱 안에 옮겨 둔다
- 단말 자격: 단말 토큰 · 단말 정보는 메모리에만, 갱신 자격은 sessionStorage(`vso-kiosk-refresh`) 한 칸에만(KI-23 · KI-24). Electron(apps/desktop) 안에서는 preload `vsoDesktop`의 운영체제 보안 저장소에 두고 sessionStorage를 쓰지 않는다 — 고르는 곳은 `terminal.ts` `credentialStore` 하나(판정 표 12 DT-30a · DT-31a). 만료 2분 전 갱신 · REST 401이면 갱신한 뒤 같은 키로 한 번 다시. 체험 단말은 아무것도 두지 않는다
- 화면 문구는 `src/messages.ts` 한 파일에 합니다체로(린트가 그 밖의 한글 글을 막는다). 범위는 하이픈. 색 · 크기 숫자를 앱 코드에 직접 쓰지 않는다
- CSS 순서는 `src/css/index.css`(공통 앞부분 → 테마 → 앱 CSS). 앱 CSS는 앱이 만든 감쌈 `div`의 배치만 — 패키지 부품을 덮지 않는다. 모자란 부품은 지금 판 부품으로 근사하고 `docs/kriedombu-ui-요청.md`에 적는다

## 파일

| 파일                                    | 역할                                                                                                                                                                                                                              |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main.tsx` · `App.tsx`                  | 글꼴 · CSS · 라이트 고정 · 단말 자격이 없으면 K-1, 있으면 단말 꼴대로 K-2 · K-4                                                                                                                                                   |
| `csp.ts`                                | 콘텐츠 보안 정책 글 한 함수(`contentSecurityPolicy`) — `vite.config.ts`가 vite preview 응답 머리글에 싣는다(인라인 스크립트는 해시) · Electron은 이 머리글이 없는 문서를 띄우지 않는다(판정 표 12 DT-19a · `csp.test.ts`)         |
| `config.ts` · `values.ts`               | 서버 · 다른 앱 주소 · 저장 키 / 승인 값(예약 길이 · 연장 · 토큰 · 손대지 않음 · 일정 줄 수 — 근거 D-010 5번 · 사람이 정할 것)                                                                                                     |
| `terminal.ts`                           | 단말 자격 받기(등록 코드 · 체험) · 새로고침에서 잇기 · 갱신 · 거절 → K-1 / 단말 토큰 REST의 401 → 갱신 뒤 같은 인자로 한 번 다시(감싸기는 `@vso/api` `renewing` — D-113)                                                          |
| `live.ts` · `view.ts` · `connection.ts` | realtime 클라이언트 감싸기(숨긴 탭 규칙 끔 · 갱신 뒤 연결 갈아 끼우기) · K-2 · K-4가 함께 읽는 상태 · 연결 모드 글과 잠금 원인(`connection.test.ts`)                                                                              |
| `stores.ts`                             | 화면이 앱 저장소를 읽는 훅 `useLiveState` · `useTerminalState`(Zustand `useStore` — D-119). 화면은 저장소를 `useSyncExternalStore`로 바로 붙이지 않는다(린트)                                                                     |
| `poll-order.ts`                         | 예약 목록 다시 받기의 차례(D-087) — 명령 뒤 다시 받기가 받는 도중에 와도 버리지 않음(떠나 있던 목록은 쓰지 않고 곧바로 다시 · `poll-order.test.ts`). 즉시 예약 응답(mine 포함)은 `Live.acceptReservation`으로 다시 받기 전에 얹음 |
| `model.ts` · `show.ts` · `status.ts`    | 화면 없는 계산(띠 · 지금 · 다음 예약 · 단추 · 연장 막힘 · 취소 대상 · 오늘 일정 줄 — `model.test.ts`) · 값 → 글 · 꼴 · 상태 → tone 한 곳                                                                                          |
| `idle.ts` · `types.ts`                  | 60초 손대지 않으면 처음 화면 · 입력 지움 · 앱 안 타입                                                                                                                                                                             |
| `frame/Frame.tsx` · `frame/guide.ts`    | K-2 · K-4 공통 틀(맨 위 줄 · 연결 모드 · 시계 · 맨 아래 줄) · 데모 시나리오 안내(Drawer — 판정 표 링크 · 「확인할 것」 머리말 없음 · D-065)                                                                                       |
| `start/Start.tsx`                       | K-1 — 등록 코드 칸 · 체험 단말 단추 둘 · 처리 중 · 거절 글                                                                                                                                                                        |
| `door/Door.tsx` · `door/dialogs.tsx`    | K-2 — 상태 띠 · 방 이름 · 지금 예약 · 재실 · 방 환경 · 단추 줄 · 오늘 일정(넘치면 「그 뒤 n건」) / K-3 — FormDialog · ConfirmDialog(응답 꼴 검사 · 잠금 글)                                                                       |
| `floor/Floor.tsx`                       | K-4 — 도면 칠하기 + 방 목록 · 로딩 · 빈 · 오류 · 끊김 · 로컬(재실 숨김)                                                                                                                                                           |

- 배포(판정 표 13): 앱 뿌리 `vercel.json`(공개 판 응답 머리글 — `csp.ts`와 같은 정책에 Render 출처 https · wss · 보안 머리글 여섯 · noindex · 모든 주소를 `index.html`로 — 세 앱이 같은 글 · 루트 `scripts/deploy/vercel-config.mjs`가 정한 꼴과 견줌). Electron은 이 머리글이 실린 문서만 띄운다(DT-19). 공개 꼴 빌드는 `dist-deploy/`(git이 무시)

## 시험

- 단위: `pnpm --filter @vso/kiosk test`(vitest — 문구 · 모델 · 연결 모드)
- 화면 흐름 E2E: `e2e/NN-*.mjs`(판정 표 11 줄 번호를 머리에) — 루트 `pnpm check:flow:kiosk:<엔진>`(`APP=kiosk` · 실행기는 web · admin과 한 벌 `scripts/check-flow-engines.mjs` · 도우미 `scripts/lib/flow-kiosk.mjs` — 고정 크기 · 200% · axe `fixedSize` · MQTT 손잡이 `kioskSocket`). kiosk · admin · web 빌드가 먼저 있어야 한다
- 게이트: 빌드 · 번들 한 벌 · 진입점 경계 · `kriedombu-ui check` · `render` · 번들 단말 비밀 꼴(`pnpm check:kiosk-secrets` — KI-22)
