# packages/tokens — 모바일용 값 파일

- 역할: kriedombu-ui의 크기 · 모션 토큰과 테마 색을 값으로 낸다(React Native 화면이 이 값만 쓴다). `src/values.ts`는 만든 파일이다 — 손으로 고치지 않는다. 다시 만들기 `pnpm tokens:build` · 검사 `pnpm check:tokens`(레포 루트 · D-050)
- 가져다 써도 되는 것: 없음(React · Node 내장 모듈 금지). 값을 뽑는 스크립트(`scripts/checks/check-tokens.mjs`)는 kriedombu-ui의 공개 진입점(`kriedombu-ui/theme` · `kriedombu-ui/tokens.json`)만 쓰고 apps/web 폴더에서 찾는다 — 이 패키지에 kriedombu-ui · React 의존을 넣지 않는다(D-002)
- 시드 · 역할 옮기기는 `packages/config/theme.json` 한 곳이다. 바꾸면 `pnpm theme:css`와 `pnpm tokens:build`를 둘 다 돌린다
- 건드리면 안 되는 곳: apps/* · 다른 packages/*
