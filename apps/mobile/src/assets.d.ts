// 자산 파일 가져오기 — Metro가 자산 번호(number)로 바꾼다(expo-font useFonts가 받는 꼴)
declare module "*.otf" {
  const asset: number
  export default asset
}
