// 출처: create-expo-app blank-typescript@sdk-58 템플릿 App.tsx — 글을 messages로 바꾸고 색 값을 뺐다(5-2절 4번 — 값은 tokens에서만)
import { describeApi } from "@vso/api"
import { packageName as corePackageName } from "@vso/core"
import { createTransport } from "@vso/realtime"
import { StatusBar } from "expo-status-bar"
import { useEffect, useState } from "react"
import { StyleSheet, Text, View } from "react-native"
import { messages } from "./src/messages"

// React Native 어댑터 — package.json exports의 react-native 조건으로 골라진다
const transport = createTransport()

export default function App() {
  // api는 React 없는 진입점만 쓴다 — 훅 진입점(./hooks)은 웹 앱 셋 몫(D-002)
  const [api, setApi] = useState("")
  useEffect(() => {
    void describeApi().then((info) => setApi(info.api))
  }, [])
  return (
    <View
      style={styles.container}
      testID={`${transport.kind}:${api}:${corePackageName}`}
    >
      <Text accessibilityRole="header">{messages.appName}</Text>
      <Text>{messages.demoNotice}</Text>
      <StatusBar style="auto" />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center" },
})
