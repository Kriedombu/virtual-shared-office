# packages/config — 공통 개발 설정

- 역할: ESLint 공통 설정(`eslint.js` · 웹은 `eslint-web.js`) · TypeScript 기본 설정(`tsconfig.*.json`) · 웹 앱 CSS 순서(`web.css`). 모든 앱 · 패키지가 **개발 의존**으로 쓴다(실행 의존 그림과 따로 센다)
- 가져다 써도 되는 것: 도구 패키지(eslint · typescript-eslint · globals)와 kriedombu-ui(웹 린트 · CSS 순서만)
- 건드리면 안 되는 곳: 다른 workspace 폴더. 여기를 바꾸면 모든 workspace가 영향을 받으므로 `pnpm gate` 전체를 다시 돈다
- `noNodeBuiltins()`는 React 없는 패키지(core · realtime · tokens · api)의 src에서 Node 내장 모듈을 막는다(D-004)
- `eslint-web.js`의 `appParts()`는 웹 앱 src에 두 규칙을 건다 — 색 · 크기 숫자 직접 금지(시험 파일 포함 · W1-15) · 한글 화면 문구는 `src/messages.ts` 한 파일에만(시험 파일 빼고 · W1-14). 같은 선택자를 ui 패키지(`uiValueSelectors` · `uiTextSelectors`)와 함께 쓴다
