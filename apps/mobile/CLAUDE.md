# apps/mobile — 모바일 앱(Expo SDK 58)

- 역할: 모바일 앱. React Native · React 판은 Expo SDK 58이 고른 것(`npx expo install`로 올린다 — D-009). Metro 설정 파일 없이 workspace 패키지를 가져다 쓴다
- 가져다 써도 되는 것: packages/core · realtime(`react-native` 조건 → `./native`) · tokens · api의 `.` 진입점만(개발 의존: packages/config)
- 가져다 쓰면 안 되는 것: api `./hooks`(React 판이 다르다 — 훅은 이 폴더 안에서 만든다) · packages/ui · kriedombu-ui
- 건드리면 안 되는 곳: 다른 apps/* · packages/*
- 색 · 크기 숫자를 코드에 바로 쓰지 않는다 — 값은 packages/tokens에서만. 화면 문구는 `src/messages.ts`에 합니다체로
- 게이트: `expo export`(ios · android · web — 출력 `dist-*`) 뒤 번들 한 벌 검사 · 경계 검사
