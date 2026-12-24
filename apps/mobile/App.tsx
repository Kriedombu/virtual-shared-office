// 모바일 앱 뿌리 — 글꼴(Pretendard · 못 불러도 시스템 글꼴로 — MB-14) · 서버 상태(TanStack Query) · 세션(메모리 — MB-20) → 로그인 또는 아래 탭 셋(MB-9)
// 세션 하나에 REST 클라이언트 하나 · 실시간 연결 하나. 로그아웃 · 만료 · 세대 바뀜이면 연결을 닫고 캐시를 비운 뒤 로그인 화면으로(MB-21)
import {
  createBottomTabNavigator,
  type BottomTabBarButtonProps,
} from "@react-navigation/bottom-tabs"
import { PlatformPressable } from "@react-navigation/elements"
import {
  createNavigationContainerRef,
  DefaultTheme,
  NavigationContainer,
  type Theme,
} from "@react-navigation/native"
import { QueryClientProvider } from "@tanstack/react-query"
import { useFonts } from "expo-font"
// 글꼴 파일 — Metro가 자산 번호로 바꾼다(MB-14 · 정할 것 8 · 사용권 SIL OFL 1.1 — pretendard 패키지 dist/LICENSE.txt)
import pretendardBold from "pretendard/dist/public/static/Pretendard-Bold.otf"
import pretendardMedium from "pretendard/dist/public/static/Pretendard-Medium.otf"
import pretendardRegular from "pretendard/dist/public/static/Pretendard-Regular.otf"
import pretendardSemiBold from "pretendard/dist/public/static/Pretendard-SemiBold.otf"
import { StatusBar } from "expo-status-bar"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { Platform, StyleSheet, View } from "react-native"
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context"
import { httpUrl, wsUrl } from "./src/config.ts"
import { AppContext, type AppCtx } from "./src/context.tsx"
import { Live } from "./src/live.ts"
import { messages } from "./src/messages.ts"
import type { TabParams } from "./src/nav.ts"
import { tabBarBottom } from "./src/model/tab-bar.ts"
import { notifyOs } from "./src/notify-os"
import { anonymousApi, createQueryClient, sessionApi } from "./src/query.ts"
import { AlertsScreen } from "./src/screens/Alerts.tsx"
import { ControlScreen } from "./src/screens/Control.tsx"
import { LoginScreen } from "./src/screens/Login.tsx"
import { RoomsScreen } from "./src/screens/Rooms.tsx"
import {
  createSessionStore,
  type Session,
  type SessionStore,
} from "./src/session.ts"
import { FONT, gap, ink, size } from "./src/theme.ts"
import { TabIcon, type IconName } from "./src/ui/icons.tsx"
import { FontsReady, WORD_BREAK } from "./src/ui/parts.tsx"
import { ReleaseProvider } from "./src/ui/release.tsx"
import { TourProvider } from "./src/ui/tour.tsx"

const Tab = createBottomTabNavigator<TabParams>()

const navTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: ink.accent,
    background: ink.background,
    card: ink.surface,
    text: ink.foreground,
    border: ink.border,
    notification: ink.danger,
  },
}

// 고른 탭 표시 — 칸 전체 바탕이 아니라 아이콘 뒤 알약(Material 3 내비게이션 막대 꼴 · D-068). 칸 바탕은 홈 표시줄 안전 영역 위에서 끊겨
// 아이패드에서 고른 칸 아래 흰 띠가 보였다(사용자 「하단에 버튼 반절만한 흰색 줄」)
const PILL = { width: size["c-h"] * 2, height: size["c-h"] } as const
const TAB_ITEM = {
  padding: 0,
  paddingHorizontal: gap["space-1"],
  justifyContent: "center",
} as const

const icon =
  (name: IconName) =>
  ({
    color,
    focused,
  }: {
    readonly color: string
    readonly focused: boolean
  }) => (
    <View
      style={[s.pill, focused && s.pillOn]}
      testID={focused ? `tab-pill-${name}` : undefined}
    >
      <TabIcon name={name} color={color} size={size["s-lh"]} />
    </View>
  )

/**
 * 탭 단추 — 기본(PlatformPressable)에 Android 물결을 탭 칸 안에 가둠(D-068 — 라이브러리 기본 `android_ripple: { borderless: true }`가
 * 칸 밖으로 크게 퍼졌다 · 사용자 「하단 탭 클릭 시 생기는 동심원이 무식하게 커」). 문서: tabBarButton은 기본 PlatformPressable을 바꾸는 자리
 */
const tabButton = (props: BottomTabBarButtonProps) => (
  <PlatformPressable
    {...props}
    // 라이브러리가 단추에 주는 여백 5 · 위로 붙임 대신 BottomNav 링크 꼴(위아래 0 · 좌우 space-1 · 가운데 — 짝 v0.13.0 K-19 · D-072)
    style={[props.style, TAB_ITEM]}
    pressColor={ink.press}
    android_ripple={{ ...props.android_ripple, borderless: false }}
  />
)

function Tabs({ fonts }: { readonly fonts: boolean }) {
  // 막대 높이를 정하면 라이브러리가 안전 영역을 더하지 않는다 — 탭 칸 높이 위에 홈 표시줄 몫을 더한다.
  // 탭 칸은 kriedombu-ui BottomNav 링크와 같게 잰 값(최소 높이 space-8 + space-2 = 56 · 칸 위아래 여백 0 · 좌우 space-1 — 짝 v0.13.0 K-19 · D-072)
  const insets = useSafeAreaInsets()
  // 홈 표시줄 몫 — iOS는 반만(탭 이름 밑 흰 띠 · model/tab-bar.ts). 라이브러리가 주는 아래 여백(안전 영역 통째)을 덮어 씀
  const bottom = tabBarBottom(Platform.OS, insets.bottom)
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        // kriedombu-ui 내비게이션과 같게 — 고른 탭은 nav-active 알약 · nav-foreground 글(MB-57 axe color-contrast)
        tabBarActiveTintColor: ink["nav-foreground"],
        // 글자에는 muted(nav-icon은 아이콘 대비 몫 — MB-57 axe color-contrast)
        tabBarInactiveTintColor: ink.muted,
        tabBarButton: tabButton,
        tabBarIconStyle: PILL,
        tabBarStyle: {
          backgroundColor: ink.surface,
          borderTopColor: ink.border,
          // 막대 위 선(라이브러리 기본 hairline)은 높이 안에 든다 — 칸 56을 지키려고 선 두께를 더함(BottomNav는 링크 56 + 위 선)
          height:
            gap["space-8"] + gap["space-2"] + StyleSheet.hairlineWidth + bottom,
          paddingBottom: bottom,
        },
        tabBarLabelStyle: {
          // 낱말 단위 줄바꿈(MB-81 — 부품 Txt와 같은 값 · 웹 내보내기만)
          ...WORD_BREAK,
          fontSize: size.x,
          lineHeight: size["x-lh"],
          ...(fonts ? { fontFamily: FONT.control } : {}),
        },
      }}
    >
      <Tab.Screen
        name="control"
        component={ControlScreen}
        options={{
          title: messages.tabs.control,
          tabBarIcon: icon("control"),
          tabBarButtonTestID: "tab-control",
        }}
      />
      <Tab.Screen
        name="alerts"
        component={AlertsScreen}
        options={{
          title: messages.tabs.alerts,
          tabBarIcon: icon("alerts"),
          tabBarButtonTestID: "tab-alerts",
        }}
      />
      <Tab.Screen
        name="rooms"
        component={RoomsScreen}
        options={{
          title: messages.tabs.rooms,
          tabBarIcon: icon("rooms"),
          tabBarButtonTestID: "tab-rooms",
        }}
      />
    </Tab.Navigator>
  )
}

/** 알림을 눌러 M-2로 — 같은 알림을 다시 눌러도 옮기도록 누른 때를 함께 */
function openParams(alertId: string | null): TabParams["alerts"] {
  return { ...(alertId === null ? {} : { alertId }), at: Date.now() }
}

/** 로그인 뒤 — 세션마다 REST 클라이언트 · 실시간 연결을 새로(앞 세션 것을 이어 쓰지 않음) */
function SignedIn({
  session,
  sessions,
  fonts,
}: {
  readonly session: Session
  readonly sessions: SessionStore
  readonly fonts: boolean
}) {
  const ctx = useMemo<AppCtx | null>(() => {
    if (httpUrl === null || wsUrl === null) return null
    return {
      session,
      sessions,
      api: sessionApi(httpUrl, session, sessions),
      live: new Live({
        httpUrl,
        wsUrl,
        sessions,
        // 운영체제 알림(M-4) — 권한이 없으면 운영체제가 보이지 않는다(실패는 화면을 막지 않음)
        notify: (note) => void notifyOs.present(note).catch(() => {}),
      }),
    }
  }, [session, sessions])
  const [nav] = useState(() => createNavigationContainerRef<TabParams>())
  useEffect(() => {
    if (ctx === null) return
    ctx.live.start()
    return () => ctx.live.stop()
  }, [ctx])
  // 알림을 누르면 M-2의 그 알림(판정 표 20 NT-7) — 앱이 뒤에 있던 때
  useEffect(
    () =>
      notifyOs.onOpen((alertId) => {
        if (nav.isReady()) nav.navigate("alerts", openParams(alertId))
      }),
    [nav]
  )
  if (ctx === null) return null
  return (
    <AppContext.Provider value={ctx}>
      {/* 풀리기 전 앱 안 알림(B13 — MB-77) — 세션 하나에 한 벌 · 세 탭 위 줄에 같은 알림 */}
      <ReleaseProvider>
        {/* 데모 안내 둘러보기(D-081) — 탭을 옮길 때 이 내비게이션을 씀 · 막은 탭 화면 위에 */}
        <TourProvider
          role={session.account.role}
          userId={session.account.userId}
          navigate={(tab) => {
            if (nav.isReady()) nav.navigate(tab)
          }}
        >
          <NavigationContainer
            theme={navTheme}
            ref={nav}
            // 앱이 꺼져 있다가 알림을 눌러 열린 때(로그인 뒤 처음 그릴 때 한 번)
            onReady={() => {
              const launch = notifyOs.takeLaunch()
              if (launch !== null)
                nav.navigate("alerts", openParams(launch.alertId))
            }}
          >
            <Tabs fonts={fonts} />
          </NavigationContainer>
        </TourProvider>
      </ReleaseProvider>
    </AppContext.Provider>
  )
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    [FONT.regular]: pretendardRegular,
    [FONT.control]: pretendardMedium,
    [FONT.strong]: pretendardSemiBold,
    [FONT.title]: pretendardBold,
  })
  const fonts = fontsLoaded && fontError === null
  const [queryClient] = useState(createQueryClient)
  // 로그아웃 · 만료 · 세대 바뀜 — 앞 계정의 조회 캐시를 그 길에서 동기로 비운다(로그인 화면이 붙기 전 · D-068)
  const [sessions] = useState(() =>
    createSessionStore({ beforeSignOut: () => queryClient.clear() })
  )
  const state = useSyncExternalStore(
    sessions.subscribe,
    sessions.get,
    sessions.get
  )
  const anon = useMemo(
    () => (httpUrl === null ? null : anonymousApi(httpUrl)),
    []
  )

  // 글꼴을 기다리는 동안 — 오류면 시스템 글꼴로 바로 그린다
  if (!fontsLoaded && fontError === null) return null

  return (
    <SafeAreaProvider>
      {/* 화면 전체가 본문 하나(웹 내보내기의 main 영역 — MB-57 axe landmark-one-main · region) */}
      <View role="main" style={s.root}>
        <QueryClientProvider client={queryClient}>
          <FontsReady.Provider value={fonts}>
            {state.kind === "in" ? (
              <SignedIn
                session={state.session}
                sessions={sessions}
                fonts={fonts}
              />
            ) : (
              <LoginScreen
                api={anon}
                sessions={sessions}
                reason={state.reason}
              />
            )}
            <StatusBar style="dark" />
          </FontsReady.Provider>
        </QueryClientProvider>
      </View>
    </SafeAreaProvider>
  )
}

const s = StyleSheet.create({
  root: { flex: 1 },
  pill: {
    ...PILL,
    borderRadius: PILL.height / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  pillOn: { backgroundColor: ink["nav-active"] },
})
