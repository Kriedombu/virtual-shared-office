// 알림 — ios · android(Metro가 .native.ts를 고름). 앱이 스스로 내는 로컬 알림만 쓴다(판정 표 20 NT-8 — 서버 푸시 토큰을 받지 않음 · 린트가 막음)
// 공식 문서(expo-notifications 58 — docs.expo.dev/versions/latest/sdk/notifications):
// - Expo Go에서 로컬 알림은 된다 · 서버 푸시는 Android Expo Go에서 SDK 53부터 안 된다
// - Android 8+는 알림마다 채널이 있어야 하고, 채널을 하나 만들기 전에는 권한 창이 뜨지 않는다 → 권한을 묻기 전에 채널부터
// - 앞에 있을 때 보일지는 setNotificationHandler(shouldShowBanner · shouldShowList). Android는 shouldPlaySound가 false면 배너가 내려오지 않는다
// - 꺼진 앱을 알림으로 열었으면 시작 때 getLastNotificationResponse로 받는다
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

let channel: Promise<unknown> | undefined
function ensureChannel(): Promise<unknown> {
  if (Platform.OS !== "android") return Promise.resolve()
  channel ??= Notifications.setNotificationChannelAsync(CHANNEL, {
    name: messages.notify.channel,
    importance: Notifications.AndroidImportance.HIGH,
  })
  return channel
}

function toPermission(
  p: Notifications.NotificationPermissionsStatus
): NotifyPermission {
  if (p.granted) return "granted"
  if (p.status === "undetermined" && p.canAskAgain) return "undetermined"
  return "denied"
}

const alertIdOf = (r: Notifications.NotificationResponse): string | null => {
  const id = r.notification.request.content.data?.alertId
  return typeof id === "string" ? id : null
}

export const notifyOs: NotifyOs = {
  supported: true,
  permission: async () => {
    await ensureChannel()
    return toPermission(await Notifications.getPermissionsAsync())
  },
  request: async () => {
    await ensureChannel()
    return toPermission(await Notifications.requestPermissionsAsync())
  },
  openSettings: () => Linking.openSettings(),
  present: async (note) => {
    await ensureChannel()
    await Notifications.scheduleNotificationAsync({
      content: {
        title: note.title,
        body: note.body,
        data: { alertId: note.alertId },
      },
      trigger: Platform.OS === "android" ? { channelId: CHANNEL } : null,
    })
  },
  onOpen: (fn) => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) =>
      fn(alertIdOf(r))
    )
    return () => sub.remove()
  },
  takeLaunch: () => {
    const r = Notifications.getLastNotificationResponse()
    if (r === null) return null
    Notifications.clearLastNotificationResponse()
    return { alertId: alertIdOf(r) }
  },
}
