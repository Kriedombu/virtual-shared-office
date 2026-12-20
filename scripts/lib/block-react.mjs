// React를 막는 훅 — `node --import ./scripts/lib/block-react.mjs <스크립트>`로 걸면 그 실행에서 react · react-dom을 찾는 순간 던진다
// 쓰는 곳: check:tokens · tokens:build(판정 표 14 TK-2 — kriedombu-ui 테마 모듈을 Node에서 React 없이 부르는지 · 첫날 확인 9번의 꼴)
import { registerHooks } from "node:module"

registerHooks({
  resolve(specifier, context, next) {
    if (/^react(-dom)?(\/|$)/.test(specifier))
      throw new Error(
        `React를 불러왔습니다(${specifier}) — 이 실행은 React 없이 끝나야 합니다`
      )
    return next(specifier, context)
  },
})
