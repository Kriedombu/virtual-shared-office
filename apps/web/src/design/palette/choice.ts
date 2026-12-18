// 팔레트 판정 — 주소 쿼리(p · mode · s)
import { palettes, RECOMMENDED_PALETTE, type PaletteId } from "./messages.ts"

export const PALETTE_IDS = Object.keys(palettes) as PaletteId[]

export function readPalette(params: URLSearchParams): PaletteId {
  const p = params.get("p")
  return p !== null && Object.hasOwn(palettes, p)
    ? (p as PaletteId)
    : RECOMMENDED_PALETTE
}
