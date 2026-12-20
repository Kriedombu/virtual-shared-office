// 화면 알림 차례 — 앱의 live.ts(web · admin · kiosk · 모바일)가 스냅숏이 바뀔 때마다 부르고, 화면 구독자에게는 여기서 정한 때 한 번 알린다
// - 조용할 때: 다음 그림 차례(requestAnimationFrame)에 곧바로 — 화면 사이 반영 측정(W1-48 · W2-41)의 「받음 → 그려짐」을 늘리지 않음
// - 몰릴 때: 앞 알림에서 minGapMs가 지난 뒤 첫 그림 차례로 미룸 — 그 사이 바뀐 것은 한 번에
// 까닭: 기기 60대가 1초마다 따로 보고해 그림 차례마다 새 메시지가 있었다 → 화면 전체를 초당 수십 번 다시 그려 느린 기계 · firefox의
// 주 스레드가 막히고 명령 응답 처리 · 타이머가 밀렸다(CI firefox 흐름 시간 초과 · 측정 「기계 바쁨」 — 검증기록 13 §11-4)
// 업계 꼴: 실시간 대시보드는 메시지마다가 아니라 정한 간격으로 화면을 갱신한다(스로틀 · 묶음)
// 시계 · 그림 차례 · 지연 타이머는 주입한다(시험은 가짜 시계 — 패키지 「지킬 것」)

export type PaintEnv = {
  readonly now: () => number
  /** 그림 차례 — 없으면(시험 · 그림 함수 없는 환경) 지연 0으로 */
  readonly frame?: (run: () => void) => unknown
  readonly delay: (run: () => void, ms: number) => unknown
}

/**
 * 알림 차례를 하나 만든다 — 돌려준 함수를 바뀔 때마다 부른다.
 * `now`가 참이면(사람이 누른 명령 — 판정 표 08 W2-3 「누른 뒤 다음 그림 안에 『보냄』」) 간격을 건너뛰고 다음 그림 차례에 알린다
 */
export function createPaintScheduler(
  flush: () => void,
  minGapMs: number,
  env: PaintEnv
): (now?: boolean) => void {
  /** idle: 기다리는 알림 없음 · gap: 간격이 지나기를 기다림 · frame: 그림 차례를 기다림 */
  let waiting: "idle" | "gap" | "frame" = "idle"
  let last = Number.NEGATIVE_INFINITY
  let gapSeq = 0
  const run = () => {
    waiting = "idle"
    last = env.now()
    flush()
  }
  const toFrame = () => {
    waiting = "frame"
    if (env.frame === undefined) env.delay(run, 0)
    else env.frame(run)
  }
  return (now = false) => {
    if (waiting === "frame") return
    if (waiting === "gap") {
      // 미뤄 둔 알림을 앞당김 — 간격 타이머가 나중에 깨도 아무것도 하지 않는다(waiting이 gap이 아님)
      if (now) toFrame()
      return
    }
    const wait = last + minGapMs - env.now()
    if (now || wait <= 0) {
      toFrame()
      return
    }
    waiting = "gap"
    // 앞당겨 끝난 옛 간격 타이머가 다음 간격을 일찍 끝내지 않게 차례 번호로 가린다
    const seq = ++gapSeq
    env.delay(() => {
      if (waiting === "gap" && seq === gapSeq) toFrame()
    }, wait)
  }
}

/** 브라우저 · React Native 전역의 시계 · 그림 차례 · 타이머 */
export function globalPaintEnv(): PaintEnv {
  // 이 패키지는 DOM · Node 형을 쓰지 않는다 — 전역에서 쓰는 셋만 꼴을 적어 읽는다
  const g = globalThis as unknown as {
    requestAnimationFrame?: (cb: () => void) => unknown
    performance?: { now(): number }
    setTimeout: (cb: () => void, ms: number) => unknown
  }
  const raf = g.requestAnimationFrame
  return {
    now: () => g.performance?.now() ?? Date.now(),
    ...(typeof raf === "function" ? { frame: (cb) => raf(cb) } : {}),
    delay: (cb, ms) => g.setTimeout(cb, ms),
  }
}
