# packages/api — REST 클라이언트와 훅

- 역할: 진입점 둘 — `.`(React 없는 REST 클라이언트 · 조회 키 · 불러오는 함수: 웹 앱 셋과 모바일) · `./hooks`(TanStack Query 훅: 웹 앱 셋만). 지금은 자리만 있다
- 가져다 써도 되는 것: packages/core. React · TanStack Query는 peer로만 선언하고 개발 의존은 catalog `web` 판(D-002). `.` 진입점은 React · Node 내장 모듈 금지
- 건드리면 안 되는 곳: apps/* · core 밖의 packages/*
- 모바일 번들에 `./hooks`가 들어가면 `pnpm check:boundary`가 막는다
