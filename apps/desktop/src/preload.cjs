// preload — 샌드박스 안(require는 electron 일부만). 이름 하나(vsoDesktop) 아래 함수 셋만 내보낸다(판정 표 12 DT-17a · 정할 것 4번)
// ipcRenderer 원본 · 이벤트 객체를 내보내지 않는다. 입력은 그대로 메인에 넘기고 검사는 메인이 한다(DT-18a — 틀린 입력 · 인자 수도 메인이 거절)
// 채널 글은 src/values.js CHANNELS와 같아야 한다(샌드박스 preload는 앱 파일을 가져오지 못함 — test/policy.test.js가 맞춰 봄)
const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("vsoDesktop", {
  saveCredential: (/** @type {unknown[]} */ ...args) =>
    ipcRenderer.invoke("vso:credential:save", ...args),
  loadCredential: (/** @type {unknown[]} */ ...args) =>
    ipcRenderer.invoke("vso:credential:load", ...args),
  clearCredential: (/** @type {unknown[]} */ ...args) =>
    ipcRenderer.invoke("vso:credential:clear", ...args),
})
