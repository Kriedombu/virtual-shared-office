import { base, noNodeBuiltins } from "@vso/config/eslint"

// React 없는 패키지 — src에서 Node 내장 모듈을 가져오지 않는다(D-004)
export default [...base(), noNodeBuiltins()]
