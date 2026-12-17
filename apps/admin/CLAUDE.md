# apps/admin — 관리자 웹(서버 · 권한 · 단말 관리)

- 역할: 관리자 웹(서버 · 권한 · 단말 관리). React 19.2.8 · Vite · Tailwind 4.3.3 · kriedombu-ui v0.9.1. 지금은 PlainFrame 한 장에 앱 이름과 「지원자 개인 데모」 표시만 있다
- 가져다 써도 되는 것: packages/ui · api(`.` · `./hooks`) · realtime(`./browser` · `./sim`) · core · kriedombu-ui(개발 의존: packages/config)
- 건드리면 안 되는 곳: 다른 apps/* · packages/*(바꿀 것이 있으면 packages를 먼저 고친다)
- 화면 문구는 `src/messages.ts` 한 파일에 합니다체로. CSS 순서는 `src/css/index.css`(공통 앞부분 → 테마 → 앱 CSS)
- 게이트: 빌드 · 번들 검사 · `kriedombu-ui check` · `render`(빌드 결과를 띄워서)
