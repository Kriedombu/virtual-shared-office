# 검증 기록 — 먼저 순서 14: packages/tokens(모바일용 값 파일)

> 판정 표 `14-tokens.md`의 검증 기록 · 추적표 문서. 절마다 AI 첫 구현 → 첫 시험 결과 → 틀린 원인 → 사람의 결정 → 고친 구현 → 재시험 차례로 적는다. 판정 표의 증거 칸은 고치지 않고 증거를 이 문서에 둔다(12 · 13과 같음).
> 「사람이 정할 것」 1-6은 판정 표 승인 때 모두 권고대로 정해졌다(D-029). 그 값대로 만들었고 결정은 D-050에 적었다.
> 도구: Node 26 · `node --test` · vitest · Prettier 서식기 API · kriedombu-ui v0.10.0(apps/web이 고정한 태그).

## 1. 첫 구현

- 뽑는 스크립트 `scripts/checks/check-tokens.mjs` — `--write`(`pnpm tokens:build`) · 없으면 검사(`pnpm check:tokens` — `pnpm gate:checks`에서 `check:theme` 바로 뒤 · CI는 `gate:checks`를 도므로 CI에서도 돈다 — 정할 것 6번)
- kriedombu-ui는 apps/web 폴더에서 공개 진입점 둘(`kriedombu-ui/tokens.json` · `kriedombu-ui/theme`)로만 찾는다(정할 것 3번). packages/tokens는 의존이 늘지 않았다(잠금 파일 바뀜 없음 — TK-18)
- 색: 웹 테마 CSS(`check-theme.mjs`)의 역할 옮기기 · 기운 주기 계산을 `scripts/lib/theme-roles.mjs`로 떼어 두 스크립트가 같이 쓴다. 모바일 색 = `createTheme({ seed, overrides })` — 시드와 역할은 `packages/config/theme.json` 한 곳(TK-4)
- 입력을 인자로 받는 순수 함수 `buildValues({ tokens, theme, version, seed })` · 글로 바꾸는 `renderValues` · 서식기 `formatValues` · 다른 값 이름 `diffValues` · 정적 검사 `staticFindings`(스크립트가 자기 글에 돌림)
- 값 파일 `packages/tokens/src/values.ts`(만든 파일 · 333줄) — `source` · `density` · `radius` · `space` · `display` · `motion` · `color{light, dark}` · 모두 `as const` · 이름은 `tokens.json` · 테마 모듈 그대로
- React를 막는 훅 `scripts/lib/block-react.mjs`(`node:module` `registerHooks` — react · react-dom을 찾는 순간 던짐)를 두 명령에 `--import`로 건다(TK-2)
- `@vso/tokens`의 `.`은 `export * from "./values.ts"` · 자리 `packageName`과 자리 시험을 지웠다(TK-10)

## 2. 첫 시험 결과 · 틀린 원인 · 고친 구현

| 사례                       | 첫 결과                                                                                    | 틀린 원인                                                                                        | 고친 구현 · 재시험                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 정적 검사가 자기 글을 잡음 | `--write` 1 — 「공개 진입점 밖 경로 「kriedombu-ui」 · node_modules 안 kriedombu-ui 경로」 | 따옴표 안 낱말을 모두 경로로 셈 — 의존 이름(`dependencies["kriedombu-ui"]`)과 검사 정규식 자체   | 경로를 받는 자리(`from` · `import(` · `require(` · `resolve(` · `readFileSync(` · `readFile(`)의 글만 본다 → 0 · 주입 I3 · I5 빨강 그대로                |
| 색 역할 꼴 시험(vitest)    | 3/4 — 「expected 'rgb(0 0 0 / 0.5)' to match /^#[0-9a-f]{6}$/」                            | 시험의 가정이 틀림 — 84역할 중 둘은 여섯 자리 색이 아님(막 `backdrop` · 그림자 `overlay-shadow`) | 값은 테마 모듈 그대로 두고(바꾸면 웹과 갈라짐 — TK-5) 시험을 원본 꼴에 맞춤: 막은 `rgb(r g b / a)` · `…-shadow`는 CSS 그림자 글 · 나머지 여섯 자리 → 4/4 |

React Native가 이 두 꼴(공백으로 가른 `rgb()` · `boxShadow` 글)을 받는지는 이 항목이 재지 않았다 — 쓰는 쪽(먼저 순서 15 mobile)이 화면에서 잰다(§5).

## 3. 위반 주입 — 판정 줄마다(사본 cp로 되돌림)

| 주입   | 줄    | 넣은 것                                                                    | 결과                                                                                       |
| ------ | ----- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| I1     | TK-13 | `values.ts`의 `"c-h": 32` 하나를 33으로                                    | `check:tokens` 1 · 「다른 값 1: density.compact.c-h」                                      |
| I2     | TK-14 | `theme.json` 시드만 바꾸고 `theme:css`(0)만 돌림                           | `check:tokens` 1 · 「다른 값 104: source.seed · color.light.background …」                 |
| I3     | TK-1  | 스크립트가 `kriedombu-ui/dist/theme/darren-values.json`을 찾게             | `check:tokens` 1 · 「공개 진입점 밖 경로」                                                 |
| I4     | TK-2  | 스크립트 끝에 `await import("react")`(React가 있는 apps/web 폴더에서 실행) | 1 · 「React를 불러왔습니다(react)」                                                        |
| I5     | TK-4  | 스크립트에 시드 색을 손으로 적음                                           | `check:tokens` 1 · 「색 값을 손으로 적음」                                                 |
| I6     | TK-17 | `packages/tokens/src/index.ts`에 `import "node:fs"`                        | tokens 린트 1 · `no-restricted-imports`(D-004)                                             |
| I7     | TK-8  | 견본 입력의 `space-1`을 `rem`으로(스크립트 시험)                           | `buildValues`가 「tokens.json space.space-1: dimension는 px 숫자만」으로 멈춤              |
| I8     | TK-15 | 견본 입력의 밀도 값 하나 · 다크 `accent` 하나를 바꿈(스크립트 시험)        | `diffValues`가 `density.regular.c-h` · `color.dark.accent` 하나씩 알림                     |
| 되돌림 | —     | 사본으로 되돌림 · `theme:css` 다시                                         | `check:tokens` 0 · `check:theme` 0 · 다섯 파일 해시가 주입 전과 같음 · 잠금 파일 바뀜 없음 |

I7 · I8은 실제 판을 올리지 않고 입력을 바꾼 견본으로 본다(정할 것 5번). 이 둘과 TK-1 · TK-2 · TK-4 · TK-11 · TK-16은 `scripts/checks/check-tokens.test.mjs`(6건 · `pnpm test`)가 늘 돈다.

## 4. CLI와 모듈이 같은 값을 내는가(TK-5 · TK-21)

웹 `packages/config/theme.css`는 CLI(`kriedombu-ui theme --seed … --override …`)로, 모바일 `values.ts`는 모듈(`createTheme({ seed, overrides })`)로 만든다. theme.css의 라이트 · 다크 블록 변수를 모듈 결과와 이름마다 견줬다 — 84역할 × 2 모두 같음 · 남는 변수 0 · 모자란 변수 0. 판정 표가 「미확인」으로 둔 것이 같은 값으로 확인됐다. 늘 도는 견줌은 견본 `accent` 라이트 · 다크(TK-11)와 `check:tokens`(웹과 같은 계산을 쓰는지 — I2)다.

## 5. 판정 표의 방법과 달라진 것 · 못 밝힌 것

- TK-16의 「기계에 따라 바뀌지 않음」은 CI 리눅스 `gate:checks`의 `check:tokens` 결과로 본다(맥에서 만든 파일과 CI에서 다시 만든 것이 같으면 0) — 이 커밋의 CI 결과를 §6에 적는다
- 색 역할 둘(막 · 그림자)은 CSS 꼴 글이다 — React Native가 받는지는 먼저 순서 15가 잰다(이 항목은 값을 바꾸지 않음)
- 판 태그는 apps/web의 의존 적기(`#v0.10.0`)에서 읽는다 — 패키지의 `package.json`을 읽지 않는다(TK-1 공개 진입점 둘만)

## 6. 사람의 결정

- 정할 것 1-6: 승인 때 권고대로(D-029) → D-050
- TK-21 알림: 「CLI와 모듈이 같은 값」은 이 레포 몫 협업 요청 장부에 적어 끝 묶음에서 알린다(C-39)
- CI(TK-16 · §5): gate.yml 실행 51975700536(main · 커밋 4ad4840 · 2026-12-26) `checks` 작업(ubuntu-24.04 · 작업 160700443129) 통과 — 그 안의 `pnpm gate:checks`가 `check:tokens`를 돌려 「토큰 검사 통과 — v0.14.0 · 시드 #28b8c5 · 색 역할 84 × 라이트 · 다크」(맥에서 만든 값 파일 = CI 리눅스에서 다시 만든 것). 그 실행 전체 결론은 실패(흐름 작업 몫 — `checks`와 따로)
- 사람 확인 · 면접 노트 한 칸(TK-23): 사람 — 협업 요청에 묶음

## 7. 추적표 — 요구 → 시험(층) → 증거

| ID    | 요구                | 시험(층)                                                    | 증거                                                                                                   |
| ----- | ------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| TK-1  | 공개 진입점 둘만    | 게이트 `check:tokens` 정적 검사 · 스크립트 시험             | 0 · I3 1                                                                                               |
| TK-2  | React 없이 부름     | 게이트 두 명령에 `--import block-react.mjs` · 스크립트 시험 | 0 · I4 1                                                                                               |
| TK-3  | 안쪽 파일 갈래 없음 | 문서                                                        | D-050                                                                                                  |
| TK-4  | 시드 한 곳          | 게이트 정적 검사 · 단위                                     | `source.seed` = theme.json · I5 1                                                                      |
| TK-5  | 웹과 같은 색        | 게이트 · §4                                                 | 84 × 2 같음 · I2 1                                                                                     |
| TK-6  | 크기 토큰           | 단위 vitest                                                 | density 셋 · radius base · up × 셋 · space · display · motion                                          |
| TK-7  | 색 역할             | 단위 vitest                                                 | 라이트 · 다크 84 같은 이름 · 값 꼴                                                                     |
| TK-8  | 단위 바꾸기         | 단위 · 스크립트 시험                                        | 길이 · 시간 숫자 · 곡선 네 수 · I7                                                                     |
| TK-9  | 값 파일 꼴          | 게이트 `format:check` · `check:tokens`                      | 머리말 · `as const` · 서식기 결과 그대로(바이트 견줌)                                                  |
| TK-10 | 진입점              | 단위 vitest                                                 | 낸 이름 일곱 · 자리 지움                                                                               |
| TK-11 | 견본 값             | 스크립트 시험                                               | `space-1` · `c-h` · `motion-fast-01` · `accent` 라이트 · 다크를 원본에서 읽어 견줌                     |
| TK-12 | 게이트가 다시 뽑음  | 게이트 `gate:checks`                                        | `check:tokens` 0                                                                                       |
| TK-13 | 손으로 고침         | 주입                                                        | I1                                                                                                     |
| TK-14 | 시드만 바꿈         | 주입                                                        | I2                                                                                                     |
| TK-15 | 판이 바뀜           | 스크립트 시험                                               | I8                                                                                                     |
| TK-16 | 같은 입력 같은 결과 | 스크립트 시험 · CI                                          | 두 번 같은 바이트 · CI 51975700536(커밋 4ad4840) `checks` 통과 — `check:tokens` 「토큰 검사 통과」(§6) |
| TK-17 | src 의존 없음       | 린트 · 주입                                                 | src 가져오기는 `./values.ts`뿐 · I6 1                                                                  |
| TK-18 | 잠금 파일           | 게이트 `check:single` · git                                 | `pnpm-lock.yaml` 바뀜 없음                                                                             |
| TK-19 | 쓰는 쪽             | 문서 · 아래 층                                              | 지금 tokens를 가져오는 앱 · 패키지 0 · mobile은 순서 15                                                |
| TK-20 | 결정 기록           | 문서                                                        | D-050                                                                                                  |
| TK-21 | 다른 데모에 알림    | 사람                                                        | §4 · 협업 요청 C-39                                                                                    |
| TK-22 | 추적표 · 검증 기록  | 문서                                                        | 이 문서                                                                                                |
| TK-23 | 면접 노트           | 사람                                                        | 초안 `14-tokens-모바일-값-파일.md`(레포 밖 비공개 노트) — 사람 — 협업 요청에 묶음                      |
