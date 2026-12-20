// "마이크 버튼 눌러줘", "メールを開いてください": Korean and Japanese requests end on a verb ending that
// closes the sentence, so a short pause after it is the end, not a pause for thought (Opensky #376 is
// "open the… mail app": no closing ending, so it still waits the full 0.9 s). English "click Save"
// often goes on ("…and then type hi"), so English keeps the full wait.

// 해줘 · 열어줘 · 눌러 주세요 · 해 줄래? · 보여줘요 · 해봐 · 꺼 · 켜 · 가자 · 할래?
// Plain commands too: 눌러 · 열어 · 닫아 · 들어가 · (섹션으로) 이동 · 클릭. Measured 12-20: "글 올리기 눌러" and
// "역사 섹션으로 이동" waited the full 0.9 s.
const KOREAN_END =
  /(?:줘|줘요|주세요|주실래요|줄래|줄래요|봐|봐요|해|해요|세요|하자|가자|할래|켜|꺼|눌러|열어|닫아|들어가|이동|클릭)[.!?。！？\s]*$/
// 開いて · 押してください · 見せて · 止めて · 開けてくれ
// "について" / "として" / "によって" end in て but mean "about" / "as" / "by": the sentence goes on.
const JAPANESE_END = /(?:(?<!につい|とし|によっ)て|んで|ください|下さい|くれ|なさい)[.!?。！？\s]*$/
// Endings that join the next part: "열고", "누르고 나서", "그리고", "开…然后".
const JOINS_NEXT = /(?:고|면|서|는데|니까|그리고|然后|して(?:から)?、)[.,\s]*$/
// Chinese closing particles / polite command endings ("打开一下", "帮我看看吧").
const CHINESE_END = /(?:一下|吧|好吗|好嗎|可以吗|可以嗎|谢谢|謝謝)[.!?。！？\s]*$/
// Unambiguous closed English endings (polite closers or explicit multi-word questions):
// plain "open the mail app" / "click Save" still wait the full pause (Opensky #376).
const ENGLISH_END = /(?:\b(?:please|thanks|thank\s+you|for\s+me|right\s+now)\b[.!?\s]*$)|(?:(?:\S+\s+){2,}\S+\?\s*$)/i

/** The words heard so far close the sentence: a short pause after them ends it. */
export function soundsFinished(text: string): boolean {
  const said = text.trim()
  if (said.length < 3 || said.length > 80) return false
  if (JOINS_NEXT.test(said)) return false
  return KOREAN_END.test(said) || JAPANESE_END.test(said) || CHINESE_END.test(said) || ENGLISH_END.test(said)
}
