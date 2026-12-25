// 열린 고르기 목록(React Aria Select · ComboBox · Menu 팝오버) 밖 누름은 그 목록만 닫는다 — 겹친 층에서 바깥 누름은
// 맨 위 층 하나만 닫는 것이 React Aria 기본(useInteractOutside · 겹친 오버레이). kriedombu-ui 비모달 Popover(CloseOnOutsidePress)는
// document 캡처 pointerdown으로 닫으며 그 위에 열린 목록 층을 보지 않아, 기기 카드 「장애 주입」 고르기 칸을 연 채 바깥을 누르면
// 목록과 기기 카드가 함께 닫혔다(사용자 2026-12-25 「팝업은 닫히면 안되고, 드랍다운만 닫혔어야하는거 아닌가?」 · D-096 · 요청 장부 K-32).
// window 캡처는 document 캡처보다 먼저 돈다 → 그 누름을 페이지로 보내지 않고 목록에 Escape를 보내 닫는다(React Aria 팝오버가 Escape로
// 닫고 전파를 멈춤 — 기기 카드는 남음). 이어 오는 click도 먹는다(눌린 자리의 링크 · 단추가 움직이지 않게 — 맨 위 층 닫기만).
// kriedombu-ui 회신 판(K-32)을 올리면 지운다

const LAYER =
  '[data-trigger="Select"],[data-trigger="ComboBox"],[data-trigger="MenuTrigger"]'
const LIST = '[role="listbox"],[role="menu"]'
/** 눌린 뒤 click이 이 안에 오지 않으면 먹기를 그만둔다(끌기 등) */
const CLICK_WAIT_MS = 800

/** 맨 위에 열린 목록 층 — 닫히는 중(data-exiting)은 뺀다 */
export function topListLayer(doc: Document): Element | undefined {
  return [...doc.querySelectorAll(LAYER)]
    .filter((e) => !e.hasAttribute("data-exiting"))
    .at(-1)
}

/** 이 누름이 열린 목록을 닫기만 해야 하는가 — 목록 안 · 연 단추(React Aria가 닫음)는 아님 */
export function dismissesOnly(layer: Element, target: EventTarget | null) {
  if (!(target instanceof Element) || layer.contains(target)) return false
  const id = layer.querySelector(LIST)?.id
  return !(id && target.closest(`[aria-controls="${CSS.escape(id)}"]`))
}

export function installListDismiss(win: Window): () => void {
  const doc = win.document
  let eat: ((e: Event) => void) | undefined
  const stopEating = () => {
    if (eat !== undefined) win.removeEventListener("click", eat, true)
    eat = undefined
  }
  const onDown = (e: PointerEvent) => {
    const layer = topListLayer(doc)
    if (layer === undefined || !dismissesOnly(layer, e.target)) return
    e.stopImmediatePropagation()
    e.preventDefault()
    const active = doc.activeElement
    const to =
      active !== null && layer.contains(active)
        ? active
        : (layer.querySelector(LIST) ?? layer)
    to.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        code: "Escape",
        bubbles: true,
        cancelable: true,
      })
    )
    stopEating()
    const once = (c: Event) => {
      c.stopImmediatePropagation()
      c.preventDefault()
      stopEating()
    }
    eat = once
    win.addEventListener("click", once, true)
    win.setTimeout(() => {
      if (eat === once) stopEating()
    }, CLICK_WAIT_MS)
  }
  win.addEventListener("pointerdown", onDown, true)
  return () => {
    win.removeEventListener("pointerdown", onDown, true)
    stopEating()
  }
}
