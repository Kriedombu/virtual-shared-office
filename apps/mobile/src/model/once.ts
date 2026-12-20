// 처리 중이면 다시 부름을 받지 않는다 — 다시 그리기 전의 빠른 두 번 누름도 한 번만 보낸다(판정 표 15 MB-19 · MB-44)
// 단추 잠금(isPending)은 다시 그린 뒤에야 걸리므로, 같은 그림 안의 두 번째 누름은 이 깃발이 막는다

/** 깃발(useRef 등)이 서 있으면 부르지 않고 undefined · 아니면 세우고 부른 뒤(성공 · 실패 모두) 내린다 */
export async function once<R>(
  flag: { current: boolean },
  run: () => Promise<R>
): Promise<R | undefined> {
  if (flag.current) return undefined
  flag.current = true
  try {
    return await run()
  } finally {
    flag.current = false
  }
}
