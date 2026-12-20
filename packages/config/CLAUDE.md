# packages/config — 공통 개발 설정

- 역할: ESLint 공통 설정(`eslint.js` · 웹은 `eslint-web.js`) · TypeScript 기본 설정(`tsconfig.*.json`) · 웹 앱 CSS 순서(`web.css`). 모든 앱 · 패키지가 **개발 의존**으로 쓴다(실행 의존 그림과 따로 센다)
- 가져다 써도 되는 것: 도구 패키지(eslint · typescript-eslint · globals)와 kriedombu-ui(웹 린트 · CSS 순서만)
- 건드리면 안 되는 곳: 다른 workspace 폴더. 여기를 바꾸면 모든 workspace가 영향을 받으므로 `pnpm gate` 전체를 다시 돈다
- `eslint-parts.js`는 웹(`eslint-web.js`)과 모바일이 함께 쓰는 선택자다 — 색 · 크기 숫자 · 한글 문구 꼴과 `mobileParts()`(모바일 앱 src: 색 · 크기 숫자 금지 · 한글 문구는 `src/messages.ts`만 · 판정 표 15 MB-11 · MB-12). kriedombu-ui에 기대지 않는다(모바일이 쓰지 않음)
- `noNodeBuiltins()`는 React 없는 패키지(core · realtime · tokens · api)의 src에서 Node 내장 모듈을 막는다(D-004)
- `eslint-web.js`의 `appParts()`는 웹 앱 src에 두 규칙을 건다 — 색 · 크기 숫자 직접 금지(시험 파일 포함 · W1-15) · 한글 화면 문구는 `src/messages.ts` 한 파일에만(시험 파일 빼고 · W1-14). 같은 선택자를 ui 패키지(`uiValueSelectors` · `uiTextSelectors`)와 함께 쓴다
- `appParts()`는 REST 주기 요청을 앱의 `src/poll.ts`(`useServerPoll`) 한 곳에만 둔다 — 그 밖 `setInterval` 안의 `refetch…()`를 막는다(`pollHookSelectors` — 숨겨 실시간 연결을 놓은 동안 멈추게 · realtime `mayPoll` · 판정 표 13 DR-14 · 검증기록 13 §11-2)
- `appParts()`는 앱 src에 하나 더 — 주기(`setInterval`) 안의 인자 없는 `refetch…()`를 막는다(`pollSelectors` — 기본 `cancelRefetch: true`가 진행 중인 조회를 끊어 응답이 주기보다 늦으면 표시가 밀림 · 검증기록 07 §13). `e2eParts()`는 e2e에서 닫힘(detached)을 기다린 바로 다음의 키 누름을 막는다(`e2eFocusSelectors` — 초점은 한 박자 늦게 돌아옴 · 검증기록 09 §7-3)
