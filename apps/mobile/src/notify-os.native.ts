// 알림 — ios · android(Metro가 .native.ts를 고름). 앱이 스스로 내는 로컬 알림만 쓴다(판정 표 20 NT-8 — 서버 푸시 토큰을 받지 않음 · 린트가 막음)
// 공식 문서(expo-notifications 58 — docs.expo.dev/versions/latest/sdk/notifications):
// - Expo Go에서 로컬 알림은 된다 · 서버 푸시는 Android Expo Go에서 SDK 53부터 안 된다
// - Android 8+는 알림마다 채널이 있어야 하고, 채널을 하나 만들기 전에는 권한 창이 뜨지 않는다 → 권한을 묻기 전에 채널부터
// - 앞에 있을 때 보일지는 setNotificationHandler(shouldShowBanner · shouldShowList). Android는 shouldPlaySound가 false면 배너가 내려오지 않는다
// - 꺼진 앱을 알림으로 열었으면 시작 때 getLastNotificationResponse로 받는다
// 🔴 이 파일의 함수는 거절(reject) · 던짐을 밖으로 내지 않는다(D-068) — 네이티브 약속 거절이 잡히지 않으면 개발 화면에 붉은 LogBox가 뜬다.
//   Expo Go Android(SDK 58)는 알림 채널 읽기 · 쓰기가 모두 NullPointerException으로 거절된다(expo/expo#53907 — 열림 · 에뮬레이터에서 재현).
//   그래도 권한은 묻고(권한 창은 뜬다 — 2026-12-26 에뮬레이터에서 잼) 알림은 trigger null로 낸다 → 라이브러리 기본 채널이 운영체제
//   NotificationManager로 바로 만들어져 알림이 뜬다(D-101). 「unavailable」은 권한 읽기마저 거절될 때만
import * as Notifications from "expo-notifications"
import { Linking, Platform } from "react-native"
import { messages } from "./messages.ts"
import type { NotifyOs, NotifyPermission } from "./notify-os-types.ts"

const CHANNEL = "alerts"

// 앞에 있을 때도 배너 · 알림 목록에 보임(사람이 정할 것 9번 — 「앱 안 알림」 = 앱이 내는 로컬 알림)
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

/** 네이티브 부름 하나 — 거절 · 던짐이면 대신 값(이 파일 밖으로 거절을 내지 않음) */
async function settle<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run()
  } catch {
    return fallback
  }
}

let channel: Promise<boolean> | undefined
/** Android 알림 채널 — 만들었으면 true. 실패는 false(기억하지 않고 다음 부름에 다시 해 봄) */
function ensureChannel(): Promise<boolean> {
  if (Platform.OS !== "android") return Promise.resolve(true)
  channel ??= settle(async () => {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: messages.notify.channel,
      importance: Notifications.AndroidImportance.HIGH,
    })
    return true
  }, false).then((ok) => {
    if (!ok) channel = undefined
    return ok
  })
  return channel
}

function toPermission(
  p: Notifications.NotificationPermissionsStatus
): NotifyPermission {
  if (p.granted) return "granted"
  if (p.status === "undetermined" && p.canAskAgain) return "undetermined"
  // Android 13+: expo-notifications는 알림이 꺼져 있으면(아직 묻지 않은 때도) status를 denied로 준다
  // (getPermissionsWithPromiseImplApi33 — !areNotificationsEnabled → DENIED) → 물을 수 있는지는 canAskAgain으로 본다.
  // 한 번 거절해도 다시 물을 수 있고, 두 번 거절하면 canAskAgain false → 설정으로(NT-15 · 검증기록 20 §5-2)
  if (Platform.OS === "android" && p.canAskAgain) return "undetermined"
  return "denied"
}

const alertIdOf = (r: Notifications.NotificationResponse): string | null => {
  const id = r.notification.request.content.data?.alertId
  return typeof id === "string" ? id : null
}

export const notifyOs: NotifyOs = {
  supported: true,
  // 우리 채널을 못 만들어도(Expo Go Android) 권한은 묻는다 — 알림은 라이브러리 기본 채널로 낸다(present)
  permission: () =>
    settle(async () => {
      await ensureChannel()
      return toPermission(await Notifications.getPermissionsAsync())
    }, "unavailable"),
  request: () =>
    settle(async () => {
      await ensureChannel()
      return toPermission(await Notifications.requestPermissionsAsync())
    }, "unavailable"),
  openSettings: () => settle(() => Linking.openSettings(), undefined),
  present: (note) =>
    settle(async () => {
      // 우리 채널이 없으면 trigger null — expo-notifications가 기본 채널(expo_notifications_fallback_notification_channel)을
      // 운영체제 NotificationManager로 바로 만들어 씀(BaseNotificationBuilder.fallbackNotificationChannel — Expo Go에서 거절되는 채널 관리자를 거치지 않음)
      const own = await ensureChannel()
      await Notifications.scheduleNotificationAsync({
        content: {
          title: note.title,
          body: note.body,
          data: { alertId: note.alertId },
        },
        trigger:
          Platform.OS === "android" && own ? { channelId: CHANNEL } : null,
      })
    }, undefined),
  onOpen: (fn) => {
    try {
      const sub = Notifications.addNotificationResponseReceivedListener((r) =>
        fn(alertIdOf(r))
      )
      return () => sub.remove()
    } catch {
      return () => {}
    }
  },
  takeLaunch: () => {
    try {
      const r = Notifications.getLastNotificationResponse()
      if (r === null) return null
      Notifications.clearLastNotificationResponse()
      return { alertId: alertIdOf(r) }
    } catch {
      return null
    }
  },
}
