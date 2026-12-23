# apps/hub — 데모 허브(H-1)

앱 다섯(입주자 웹 · 관리자 웹 · 키오스크 · 모바일 · 데스크톱)을 한 입구에서 여는 한 쪽짜리 웹 앱이다. 근거: 업계 대조 4-1절 · 화면 정리 H-1 · 와이어프레임 ⑲ · 시안 대장 10절.

## 역할

- 보는 법만 맡는다(어느 앱을 · 어느 기기로 · 어느 역할로). 만든 법(구조 · 결정 · 검증)은 README
- 서버에는 열 때 한 번 `GET /api/demo-accounts`(로그인 없음 — 헬스체크와 같은 경로)만 보낸다. 주기 요청을 두지 않는다(`check:wake`). 1초 타이머는 화면의 지난 초 세기뿐
- 역할 단추는 앱 주소에 `?demo=<user | operator | admin | trial>`을 붙인다 — 받는 쪽은 각 앱의 로그인 화면(업계 대조 H2)

## 가져다 써도 되는 것

- kriedombu-ui(부품 · 템플릿 — `SiteFrame` · `OverviewPage`) · `@vso/config`(린트 · TypeScript · 웹 CSS 순서)
- 다른 앱 · `@vso/api` · `@vso/core`는 쓰지 않는다(요청 하나라 fetch로 충분)

## 건드리지 말 것

- 앱 CSS로 패키지 부품을 덮지 않는다(`src/css/app.css`는 비어 있다). 크기 · 색 숫자를 코드에 쓰지 않는다(린트)
- 주소는 `src/config.ts` 한 곳. 출처는 `scripts/deploy/targets.mjs` · README 모바일 길
- 문구는 `src/messages.ts` 한 곳(합니다체)

## 시안

- `src/sian/`(B · C)는 디자인 판정용이다. 개발 서버에서만 `?sian=b | c`로 보이고, 판정이 끝나면 지운다(협업 요청 C-85)
