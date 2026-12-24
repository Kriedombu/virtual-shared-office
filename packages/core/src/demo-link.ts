// 데모 역할 주소 — 허브(apps/hub) 역할 단추가 앱을 `?demo=<역할>`로 연다(업계 대조 H2 · 화면 정리 H-1 「바뀌는 다른 화면」)
// 앱(S-1 web · admin · M-0 mobile · K-1 kiosk)은 받는 값이면 그 데모 로그인(K-1은 체험 단말 시작)을 바로 하고 매개변수를 주소에서 지운다
// 주소 다루기(URLSearchParams)는 DOM 형이라 core(ES2022)에 없다 — 쿼리 글을 & · =로 나눠 본다. 주소를 읽고 바꾸는 일은 앱 몫

export const DEMO_PARAM = "demo"

const partsOf = (search: string): string[] =>
  search
    .replace(/^\?/, "")
    .split("&")
    .filter((p) => p !== "")

const decode = (text: string): string | undefined => {
  try {
    return decodeURIComponent(text.replace(/\+/g, " "))
  } catch {
    return undefined
  }
}

const split = (part: string): readonly [string, string] => {
  const i = part.indexOf("=")
  return i < 0 ? [part, ""] : [part.slice(0, i), part.slice(i + 1)]
}

const isDemo = (part: string): boolean => decode(split(part)[0]) === DEMO_PARAM

/** 쿼리(「?demo=user」 꼴 · 앞 「?」는 없어도 됨)의 `demo` 값 — 받는 값(allowed) 밖 · 없음 · 깨진 글이면 undefined. 여럿이면 처음 것(URLSearchParams.get과 같음) */
export function demoRoleOf<R extends string>(
  search: string,
  allowed: readonly R[]
): R | undefined {
  const part = partsOf(search).find(isDemo)
  if (part === undefined) return undefined
  const value = decode(split(part)[1])
  return value !== undefined && (allowed as readonly string[]).includes(value)
    ? (value as R)
    : undefined
}

/** `demo`만 뺀 쿼리 — 다른 매개변수는 글 그대로 · 남는 것이 없으면 "" · `demo`가 없으면 받은 그대로 */
export function withoutDemo(search: string): string {
  const all = partsOf(search)
  const rest = all.filter((p) => !isDemo(p))
  if (rest.length === all.length) return search
  return rest.length === 0 ? "" : `?${rest.join("&")}`
}
