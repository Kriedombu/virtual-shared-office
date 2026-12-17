# packages/realtime — 실시간 연결

- 역할: 연결 인터페이스 · 다시 붙기 · 구독 관리 · 다시 맞추기. 어댑터를 진입점으로 나눈다: `./browser`(웹) · `./native`(React Native) · `./sim`(브라우저 안 시뮬레이터). `.`의 조건 순서는 types → react-native → browser → default. 지금은 자리만 있다
- 가져다 써도 되는 것: packages/core만(React · Node 내장 모듈 금지)
- 건드리면 안 되는 곳: apps/* · core 밖의 packages/*
- 웹 번들에 `./native`가 섞이면 `pnpm check:boundary`가 막는다
