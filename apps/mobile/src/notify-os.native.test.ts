// 알림 파일(ios · android)은 거절 · 던짐을 밖으로 내지 않는다(D-068 — Expo Go Android 채널 NullPointerException · expo/expo#53907)
// 네이티브 모듈은 가짜로 바꾼다 — 실패 꼴은 에뮬레이터에서 잰 것과 같게(채널 읽기 · 쓰기 거절 · 권한 읽기는 됨)
// D-101: 채널이 거절돼도 권한은 묻고, 알림은 trigger null(라이브러리 기본 채널)로 낸다 — Expo Go 에뮬레이터에서 권한 창 · 알림이 뜸을 잼
import { beforeEach, describe, expect, test, vi } from "vitest"

const native = vi.hoisted(() => ({
  os: "android",
  channel: (): Promise<unknown> => Promise.resolve(null),
  get: (): Promise<unknown> =>
    Promise.resolve({ granted: true, status: "granted", canAskAgain: true }),
  ask: (): Promise<unknown> =>
    Promise.resolve({ granted: true, status: "granted", canAskAgain: true }),
  schedule: vi.fn<(x: unknown) => Promise<unknown>>(() =>
    Promise.resolve("id")
  ),
  settings: (): Promise<void> => Promise.resolve(),
  listen: (): { remove(): void } => ({ remove: () => {} }),
  last: (): unknown => null,
}))

vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return native.os
    },
  },
  Linking: { openSettings: () => native.settings() },
}))

vi.mock("expo-notifications", () => ({
  setNotificationHandler: () => {},
  AndroidImportance: { HIGH: 5 },
  setNotificationChannelAsync: () => native.channel(),
  getPermissionsAsync: () => native.get(),
  requestPermissionsAsync: () => native.ask(),
  scheduleNotificationAsync: (x: unknown) => native.schedule(x),
  addNotificationResponseReceivedListener: () => native.listen(),
  getLastNotificationResponse: () => native.last(),
  clearLastNotificationResponse: () => {},
}))

const NPE = () =>
  Promise.reject(
    new Error(
      "Call to function 'ExpoNotificationChannelManager.setNotificationChannelAsync' has been rejected. → Caused by: java.lang.NullPointerException"
    )
  )
const throws = () => {
  throw new Error("native")
}
const NOTE = { title: "제목", body: "본문", alertId: "a-1" }

/** 모듈마다 채널 기억이 있으므로 시험마다 새로 읽는다 */
async function load() {
  vi.resetModules()
  return (await import("./notify-os.native.ts")).notifyOs
}

beforeEach(() => {
  native.os = "android"
  native.channel = () => Promise.resolve(null)
  native.get = () =>
    Promise.resolve({ granted: true, status: "granted", canAskAgain: true })
  native.ask = native.get
  native.schedule.mockClear()
  native.schedule.mockImplementation(() => Promise.resolve("id"))
  native.settings = () => Promise.resolve()
  native.listen = () => ({ remove: () => {} })
  native.last = () => null
})

describe("notify-os.native — 거절을 밖으로 내지 않음(D-068)", () => {
  test("D-101 Expo Go Android — 채널이 거절돼도 권한을 묻고 알림을 기본 채널(trigger null)로 냄", async () => {
    native.channel = NPE
    const ask = vi.fn(native.ask)
    native.ask = ask
    const os = await load()
    await expect(os.permission()).resolves.toBe("granted")
    await expect(os.request()).resolves.toBe("granted")
    expect(ask).toHaveBeenCalledTimes(1)
    await expect(os.present(NOTE)).resolves.toBeUndefined()
    expect(native.schedule).toHaveBeenCalledWith(
      expect.objectContaining({ trigger: null })
    )
  })

  test("Android — 채널이 되면 그 채널로 냄", async () => {
    const os = await load()
    await expect(os.present(NOTE)).resolves.toBeUndefined()
    expect(native.schedule).toHaveBeenCalledWith(
      expect.objectContaining({ trigger: { channelId: "alerts" } })
    )
  })

  test("모든 네이티브 부름이 거절 · 던짐이어도 어느 함수도 거절하지 않음", async () => {
    native.channel = throws as () => Promise<unknown>
    native.get = NPE
    native.ask = NPE
    native.schedule.mockImplementation(NPE)
    native.settings = NPE as () => Promise<void>
    native.listen = throws as () => { remove(): void }
    native.last = throws
    const os = await load()
    await expect(os.permission()).resolves.toBe("unavailable")
    await expect(os.request()).resolves.toBe("unavailable")
    await expect(os.present(NOTE)).resolves.toBeUndefined()
    await expect(os.openSettings()).resolves.toBeUndefined()
    expect(os.takeLaunch()).toBeNull()
    expect(typeof os.onOpen(() => {})).toBe("function")
    // 채널은 되고 권한 읽기 · 알림 내기만 거절
    native.channel = () => Promise.resolve(null)
    await expect(os.permission()).resolves.toBe("unavailable")
    await expect(os.present(NOTE)).resolves.toBeUndefined()
  })

  test("채널 실패는 기억하지 않음 — 다음 부름에 다시 만들어 보고 되면 그 채널로", async () => {
    let calls = 0
    native.channel = () => (++calls === 1 ? NPE() : Promise.resolve(null))
    const os = await load()
    await expect(os.permission()).resolves.toBe("granted")
    await expect(os.present(NOTE)).resolves.toBeUndefined()
    expect(calls).toBe(2)
    expect(native.schedule).toHaveBeenCalledWith(
      expect.objectContaining({ trigger: { channelId: "alerts" } })
    )
  })

  test("채널이 되면 권한 꼴 그대로(undetermined · denied · granted)", async () => {
    native.get = () =>
      Promise.resolve({
        granted: false,
        status: "undetermined",
        canAskAgain: true,
      })
    native.ask = () =>
      Promise.resolve({ granted: false, status: "denied", canAskAgain: false })
    const os = await load()
    await expect(os.permission()).resolves.toBe("undetermined")
    await expect(os.request()).resolves.toBe("denied")
  })

  test("NT-15 android 13+ — 아직 묻지 않아 꺼짐(denied · 다시 물을 수 있음)이면 묻는 단추 · 더 물을 수 없으면 설정으로", async () => {
    native.get = () =>
      Promise.resolve({ granted: false, status: "denied", canAskAgain: true })
    native.ask = () =>
      Promise.resolve({ granted: false, status: "denied", canAskAgain: false })
    const os = await load()
    await expect(os.permission()).resolves.toBe("undetermined")
    await expect(os.request()).resolves.toBe("denied")
  })

  test("NT-15 ios — 거절(denied)은 canAskAgain과 관계없이 설정으로", async () => {
    native.os = "ios"
    native.get = () =>
      Promise.resolve({ granted: false, status: "denied", canAskAgain: true })
    const os = await load()
    await expect(os.permission()).resolves.toBe("denied")
  })

  test("ios — 채널을 만들지 않음", async () => {
    native.os = "ios"
    native.channel = NPE
    const os = await load()
    await expect(os.permission()).resolves.toBe("granted")
    await expect(os.present(NOTE)).resolves.toBeUndefined()
    expect(native.schedule).toHaveBeenCalledWith(
      expect.objectContaining({ trigger: null })
    )
  })
})
