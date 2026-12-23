// "마이크 버튼 눌러줘", "メールを開いてください": Korean and Japanese requests end on a verb ending that
// closes the sentence, so a short pause after it is the end, not a pause for thought (Opensky #376 is
// "open the… mail app": no closing ending, so it still waits the full 0.9 s). English "click Save"
// often goes on ("…and then type hi"), so English keeps the full wait.

// 해줘 · 열어줘 · 눌러 주세요 · 해 줄래? · 보여줘요 · 해봐 · 꺼 · 켜 · 가자 · 할래?
// Plain commands too: 눌러 · 열어 · 닫아 · 들어가 · (섹션으로) 이동 · 클릭. Measured 12-20: "글 올리기 눌러" and
// "역사 섹션으로 이동" waited the full 0.9 s.
const KOREAN_END =
  /(?:줘|줘요|주세요|주실래요|줄래|줄래요|봐|봐요|해|해요|세요|하자|가자|할래|켜|꺼|눌러|열어|닫아|들어가|이동|클릭)[.!?。！？\s]*$/
// The other plain commands ("제목 바꿔", "위로 올려"): two syllables and more, so that no noun or stem ends alike ("써" does in "애써").
const KOREAN_COMMAND_END =
  /(?:^|\s)(?:(?:다시|좀|더|빨리|바로|전부|모두|다)\s*)?(?:내려|올려|지워|바꿔|골라|찾아|보내|옮겨|넘겨|돌려|멈춰|틀어|띄워|만들어|적어|넣어|채워|고쳐|읽어|들려|보여|알려|풀어|묶어|붙여넣어|써넣어|올라가|내려가|돌아가|넘어가|나가|가져와|불러와|시작해|그만해|그만|됐어|아니야|취소)(?:라|요|봐)?[.!?。！？\s]*$/
// Questions. The recogniser writes the mark itself; without one, only words that end nothing but a question ("회의 언제야", "저장됐어").
const KOREAN_QUESTION_END =
  /[가-힣]\s*\?\s*$|(?:(?:뭐|누구|어디|언제|얼마|몇\s*[가-힣]{1,2}|무슨\s*[가-힣]{1,3})(?:야|예요|에요|이야|인가요|인지|지|죠)|어때요?|인가요|나요|까요|습니까|있어요?|없어요?|(?:됐|했|왔|갔)(?:어|어요|나))[.!?。！？\s]*$/
// 開いて · 押してください · 見せて · 止めて · 開けてくれ
// "について" / "として" / "によって" end in て but mean "about" / "as" / "by": the sentence goes on.
const JAPANESE_END = /(?:(?<!につい|とし|によっ)て|んで|ください|下さい|くれ|なさい|ますか|ですか|でしょうか|ましょう|くれる|もらえる|ちょうだい|お願い(?:します)?)[.!?。！？\s]*$/
// Endings that join the next part: "열고", "누르고 나서", "그리고", "开…然后".
const JOINS_NEXT = /(?:고|면|서|는데|니까|그리고|然后|して(?:から)?、)[.,\s]*$/
// Chinese closing particles / polite command endings ("打开一下", "帮我看看吧").
const CHINESE_END = /(?:一下|吧|吗|嗎|呢|谢谢|謝謝|是什么|是什麼|在哪(?:里|裡|儿)?|多少钱|多少錢|几点|幾點)[.!?。！？\s]*$/
// Hindi closes on the verb: खोलो · दिखाओ · कर दो · कीजिए · "क्या है". Not "को" and "तो", which go on.
const HINDI_END =
  /(?:^|\s)(?:करो|करें|कीजिए|कीजिये|खोलो|खोलें|खोलिए|दो|दें|दीजिए|दीजिये|बताओ|बताइए|दिखाओ|दिखाइए|जाओ|जाइए|लिखो|लिखें|लिखिए|ढूंढो|ढूँढो|खोजो|चलाओ|दबाओ|हटाओ|भेजो|बनाओ|बदलो|रोको|है|हैं)[.!?।\s]*$/
// Unambiguous closed English endings (polite closers or explicit multi-word questions):
// plain "open the mail app" / "click Save" still wait the full pause (Opensky #376).
const ENGLISH_END = /(?:\b(?:please|thanks|thank\s+you|for\s+me|right\s+now|right\s+away|instead)\b[.!?\s]*$)|(?:(?:\S+\s+){2,}\S+\?\s*$)/i

// Words that promise more: "open Notes and", "search for", "메일 열고", "지민이한테", "設定を". Nouns that end alike
// ("광고", "전체 화면", "turn it on") are left out: waiting on those would only be slow.
const ENGLISH_OPEN = /\b(?:and|then|and then|to|the|an?|of|for|with|from|or|but|my|your|called|named|saying|um+|uh+)[.,…\s]*$/i
const KOREAN_OPEN =
  /(?:(?:하|열|닫|누르|켜|끄|보내|쓰|적|찾|가|넣|바꾸|복사하|고르)고(?:\s*나서)?|그리고(?:\s*나서)?|(?:한|연|켠|누른|찾은|고른|닫은)\s*(?:다음|뒤|후)에?|(?:해|열어|눌러|찾아|골라|띄워|들어가|켜)서|(?:^|\s|으?로|에)가서|는데|니까|(?:하|누르|열리|되|끝나)면|에서|한테|에게|이랑|[을를]|음+|어+)[.,…\s]*$/
const JAPANESE_OPEN = /(?:それから|そして|[をに])[、,.…\s]*$/
const CHINESE_OPEN = /(?:然后|然後|还有|還有|把|和)[，,.…\s]*$/

/**
 * The words heard so far are cut in the middle: the person is thinking of the rest. Ending there ran the first
 * half and let the second half interrupt it (open-skydive holds "…and" and "search for" for the next words).
 */
export function soundsUnfinished(text: string): boolean {
  const said = text.trim()
  if (said.length < 2 || said.length > 400) return false
  return ENGLISH_OPEN.test(said) || KOREAN_OPEN.test(said) || JAPANESE_OPEN.test(said) || CHINESE_OPEN.test(said)
}

/** The words heard so far close the sentence: a short pause after them ends it. */
export function soundsFinished(text: string): boolean {
  const said = text.trim()
  if (said.length < 3 || said.length > 80) return false
  if (JOINS_NEXT.test(said)) return false
  return [KOREAN_END, KOREAN_COMMAND_END, KOREAN_QUESTION_END, JAPANESE_END, CHINESE_END, HINDI_END, ENGLISH_END].some((end) => end.test(said))
}
