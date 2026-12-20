// 부품 치수 한 벌 — 모바일 웹 내보내기(check-mobile-web)와 kriedombu-ui 짝 쪽(capture-mobile-pairs)이 같은 함수로 잰다(판정 표 15 MB-16)
// page.evaluate로 브라우저에서 돈다: 높이 · 안쪽 여백 · 모서리 · 글자 크기(글을 가진 첫 잎 요소 — 아이콘 칸 · 빈 칸을 건너뜀)
export function partSize(el) {
  const s = getComputedStyle(el)
  const text =
    [el, ...el.querySelectorAll("*")].find(
      (c) =>
        c.childElementCount === 0 &&
        c.textContent?.trim() &&
        c.getBoundingClientRect().height > 1
    ) ?? el
  return {
    height: Math.round(el.getBoundingClientRect().height),
    padding: `${s.paddingTop} ${s.paddingRight} ${s.paddingBottom} ${s.paddingLeft}`,
    radius: s.borderTopLeftRadius,
    fontSize: getComputedStyle(text).fontSize,
  }
}

/**
 * 시트 꼴 — 시트 왼쪽 위 기준 자리 · 크기(손잡이 · 닫기 × · 제목) · 제목 글자 · 시트 모서리
 * sel: { handle, close, title } — 모바일은 testID · kriedombu-ui는 클래스
 */
export function sheetParts(dialog, sel) {
  const box = dialog.getBoundingClientRect()
  const at = (q) => {
    const el = dialog.querySelector(q)
    if (el === null) return null
    const r = el.getBoundingClientRect()
    return {
      x: Math.round(r.left - box.left),
      y: Math.round(r.top - box.top),
      w: Math.round(r.width),
      h: Math.round(r.height),
    }
  }
  const title = dialog.querySelector(sel.title)
  const ts = title === null ? null : getComputedStyle(title)
  return {
    radius: getComputedStyle(dialog).borderTopLeftRadius,
    handle: at(sel.handle),
    close: at(sel.close),
    title: at(sel.title),
    titleFont: ts === null ? null : `${ts.fontSize} ${ts.fontWeight}`,
  }
}
