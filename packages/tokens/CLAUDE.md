# packages/tokens — 모바일용 값 파일

- 역할: kriedombu-ui의 크기 토큰과 테마 색을 값 파일로 뽑아 낸다(React Native 화면이 이 값만 쓴다). 지금은 자리만 있다
- 가져다 써도 되는 것: 없음(React · Node 내장 모듈 금지). 값을 뽑는 스크립트는 kriedombu-ui의 공개 진입점(`kriedombu-ui/theme` · `kriedombu-ui/tokens.json`)만 쓴다
- 건드리면 안 되는 곳: apps/* · 다른 packages/*
