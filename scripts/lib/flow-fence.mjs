// 시간 초과로 끝난 흐름 모듈을 실제로 멈추게 하는 울타리(검증기록 11 · 화면 흐름 실행기 공용)
// Promise.race의 시간 초과는 기다림만 끝내고 모듈 함수는 계속 돈다 — 시간 초과 뒤에도 돌던 모듈이 서버를 되돌려
// 다음 모듈(kiosk 12)을 깼다(탐침: 시간 초과 40초 뒤 1초마다 reset → 12 「맞춤 끝」 20초 시간 초과).
// 그래서 ① 시간 초과 때 신호를 끊어 그 모듈의 ctx 도우미 · ctx.api 부름이 곧바로 던지게 하고(협조적 취소)
// ② 문맥을 닫은 뒤 모듈이 정말 끝날 때까지 기다려, 정한 시간 안에 끝나지 않으면 그 쌍을 더 쓰지 않는다
// (Playwright Test가 실패 뒤 워커를 새로 띄워 뒤 시험의 환경을 깨끗이 두는 것과 같은 뜻)

/** 신호가 끊긴 뒤 부르면 던지는 ctx — 함수 부름만 막고 값 읽기 · new는 그대로. api 묶음도 같이 막는다 */
export function fence(target, signal, where, nested = ["api"]) {
  const cache = new WeakMap()
  const stop = () => {
    if (signal.aborted)
      throw new Error(`모듈 시간 초과 뒤 부름 — 멈춤(${where})`)
  }
  return new Proxy(target, {
    get(t, key, receiver) {
      const value = Reflect.get(t, key, t)
      if (typeof value === "function") {
        if (!cache.has(value))
          cache.set(
            value,
            new Proxy(value, {
              apply(f, self, args) {
                stop()
                return Reflect.apply(f, self === receiver ? t : self, args)
              },
            })
          )
        return cache.get(value)
      }
      if (nested.includes(key) && value !== null && typeof value === "object") {
        if (!cache.has(value)) cache.set(value, fence(value, signal, where, []))
        return cache.get(value)
      }
      return value
    },
  })
}

/** 약속이 graceMs 안에 끝나는가(성공 · 실패 모두 끝남) — 끝나면 true */
export async function settlesWithin(promise, graceMs) {
  let timer
  const done = await Promise.race([
    promise.then(
      () => true,
      () => true
    ),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(false), graceMs)
    }),
  ])
  clearTimeout(timer)
  return done
}
