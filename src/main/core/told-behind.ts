// "소리 좀 줄여 줘 응 너무 커", "go back ten seconds I missed it", "全画面にしてもうちょっと大きく見たい": the request is over, and what comes
// behind it tells why, how things are, or only nods. Of 150 requests nobody here had read, 36 were known but for such words, and a brain
// was asked for each (TASK-100). A sentence is taken off only when it is one: it has to end the way things are told in that language.
// Whatever in it asks, chooses, sets a time or wishes for something leaves all of it to the brain.

import { knownTarget } from './known-names'

/** The Korean syllables that end in one consonant: 4 is ㄴ, 8 ㄹ, 20 ㅆ. "볼게" is what I will do, "크게" is how. */
const ending = (at: number): string => Array.from({ length: 399 }, (_, one) => String.fromCharCode(0xac00 + one * 28 + at)).join('')
const [KO_N, KO_L, KO_SS] = [ending(4), ending(8), ending(20)]

/** How a word ends that asks for something. */
const KO_ASKS =
  /(?:줘|줘요|주세요|주라|주시고요?|줄래|줄래요|주실래요?|주시겠어요?|주시죠|봐라|봐요|보자|하자|놔|둬|해라|하세요|하십시오|열어|눌러|닫아|내려|올려|줄여|키워|높여|낮춰|멈춰|세워|넘겨|넘어가|돌려|틀어|들어가|돌아가|찾아|골라|바꿔|띄워|만들어|적어|지워|넣어|담아|보내|붙여|옮겨|펼쳐|감아|늘려|치워|걸어|맞춰|되돌려|숨겨|버려|건너뛰어|잡아|채워|보여|들려)(?:봐)?(?:요|라)?$|^(?:켜|꺼|써|쳐|가|해|봐)(?:줘|라|봐|봐요|봐라)?$/
/** And one that can end a request, though it tells as well: "음소거 해", "한 번만". */
const KO_ENDS = /(?:^|[가-힣])해(?:요)?$|부탁(?:해요?|드려요?|드립니다|합니다)$|번만$/
/** "너무 커", "눈이 침침해서요", "별로야". */
const KO_STATE =
  '(?:커|작아|많아|시끄러워|조용해|어두워|밝아|환해|추워|더워|뜨거워|졸려|아파|침침해|피곤해|힘들어|싫어|좋아|귀찮아|답답해|지겨워|지루해|재미없어|재밌어|심심해|급해|바빠|무서워|예뻐|멋져|짜증나|헷갈려|이상해|불편해|궁금해|몰라|같아|거슬려|눈부셔|정신없어|복잡해|길어|짧아|빨라|느려|낮아|높아|비싸|배고파|목말라|넘어|넘쳐|모자라|부족해|충분해|괜찮아|들어|어지러워|창피해|슬퍼|웃겨|지쳐|속상해|번거로워|흐려|똑같아|비슷해|아쉬워|그래|걸려)'
const KO_TELLS = new RegExp(
  `^(?:.*[${KO_SS}](?:어서|어|다|네|는데|거든|잖아|으니까|지|죠|음|더라|더니|던데)요?|.*[가-힣](?:네|거든|잖아|니까|더라|더라고|더라구|던데)요?|.*(?<![보마바])다|.*[${KO_N}]데요?|.*텐데요?|(?!.*(?:길|멀|가늘|둥글)게$).*[${KO_L}](?:게|걸)요?|(?:.*\\s)?(?:보|듣|읽|자|먹|놀|쉬|보이|들리)게요?|.*(?:전에|때문에|까봐서?|나봐요?|려고요?|느라고?|라서요?|[이니]라|별로|중이라)|.* .*(?<!에|검색해|찾아|눌러|열어|들어가|골라|켜|꺼|내려|올려|복사해|넘어가|바꿔|틀어|재생해|선택해|이어|계속해)서요?|.*(?:중이|거|별로|이)(?:야|예요|에요)|(?:.*\\s)?(?:너무|완전|진짜)?${KO_STATE}(?:서요?|서\\s?그래요?|요)?)$`
)
const KO_IS = new RegExp(`^${KO_STATE}요?$`)
/** Nothing but nods, sighs and "and …" with nothing behind it. */
const KO_NOD =
  /^(?:응+|어+|음+|네+|예|그래요?|그렇게|그렇지|그치|맞아요?|거기|그거|그거야|바로|딱|오케이|좋아요?|좋네요?|좋다|고마워요?|아+|오+|와+|헐|대박|휴+|에휴|어휴|아유|아이고|에이|으+|윽|참|진짜|정말|그냥|막|좀|제발|야|그|저|뭐|알지|알았지|이제|그리고|그런데|근데|그래서|그러면|그럼|또|뭐더라|있잖아|그러니까|그니까|아무튼|암튼|맞다|맞지|맞나|ㅋ+|하하)$/
/** Asked, wished for, chosen, or put right: then it is no remark. */
const KO_MORE = new RegExp(
  `[?？]|(?:^|\\s)(?:아니|아니다|아니야|아냐|됐어요?|됐다|됐고|취소)(?=[\\s,.]|$)|싶|좋겠|면\\s?(?:좋|돼|될|고맙|감사|해\\s|하)|필요|부탁|원해|바라|수\\s?있|다른\\s?(?:거|걸|것)|(?:말고|빼고|대신|(?<![${KO_L}]\\s?)만큼|까지|부터|정도|짜리|번째|쪽)(?:\\s|$)|(?:^|\\s)\\S*보다(?:\\s|$)|(?:거|게|건|것|걸)\\s?(?:있|없)(?!어서|거든|으니까)|[${KO_N}]\\s?(?:거|것)(?:야|예요|에요|이야|같|인데|\\s같)|\\d\\s?(?:초|분|배|번|퍼센트|%|단계|페이지)|(?:^|\\s)(?:몇|언제|누구|누가|얼마|무슨|어느|어떤|어떻게|뭔|뭘|왜(?!\\s?(?:이렇게|이리|자꾸|이래))|어디(?!\\s?(?:갔|있더라|뒀|놨))|뭐(?!라|더라|냐|$))|(?:^|\\s)(?:이?라고|이?라는|이?란|이?라면|하면|하는)(?:\\s|$)`
)
/** "크게 보고 싶어서", "다시 보고 싶어": how, of what is asked for already. */
const KO_BETTER = /(?:크게|다시|편하게|제대로|자세히|잘|천천히|또)\s?(?:한\s?번\s?)?(?:더\s?)?(?:보고|듣고|읽고)\s?싶/
/**
 * What is sent, written, found or chosen takes in the last sentence as well: "엄마한테 늦는다고 보내 줘 지금 회의 중이야", "맛집 찾아 줘 근데 나
 * 새우 알레르기 있어".
 */
const KO_WEIGHS = /보내|적어|(?:^|\s)써|입력|답장|댓글\s?(?:달|남)|문자|메시지\s?(?:남|써)|받아|찾아|검색|추천|알려|골라|잡아|예약|주문|담아|구매|정리해|요약|번역|비교|계산|설명|말해|읽어|(?:^|\s)사\s?(?:줘|주)/
/** The verb alone: what stands behind it is what is to be played or opened. "틀어 줘 난 행복해", "음악 틀어 줘 나 우울해". */
const KO_BARE = /^(?:좀\s?)?(?:(?:노래|음악|영상|뭐|아무거나|뭐라도)\s?(?:좀\s?)?)?(?:틀어|재생해?|들려|열어|보여|눌러)\s?(?:줘요?|주세요|줄래요?|봐요?)?$/

const bare = (word: string): string => word.replace(/[,.!~…]+$/u, '')
const PARTICLE = /(?:이요|으로|에서|이야|요|을|를|은|는|이|가|도|만|로|에|야)$/

/** "사진 폴더 열어 봐 그 그 그거 사진 폴더", "카카오톡 열어 줘 아 맞다 카톡": the same thing once more. */
function saidAgain(asked: string, told: readonly string[]): boolean {
  const [solid, targets] = [asked.replace(/\s+/g, ''), asked.split(/\s+/).map(knownTarget)]
  const words = told.filter((word) => !KO_NOD.test(word) && !/^잠깐만?$/.test(word))
  return words.length > 0 && !/^(?:한|두|세|네|다섯|\d+)$|^(?:한|두|세|네|다섯|\d+)?번$/.test(words[0]!) && words.every((word) => {
    const [name, target] = [word.replace(PARTICLE, '') || word, knownTarget(word)]
    return solid.includes(word) || (name.length > 1 && solid.includes(name)) || (target !== undefined && targets.includes(target))
  })
}

function korean(said: string): string | undefined {
  // "해 줘 음 그래": run together it is heard as "해줘음".
  const words = said.replace(/(?<=[가-힣](?:줘|줄래|주세요|줘요))(?=(?:음|응|어|아|와)(?:\s|$))/g, ' ').replace(new RegExp(`(?<=[가-힣](?:나|까)|[${KO_N}]가)\\s(?=봐)`, 'g'), '').split(/\s+/)
  const plain = words.map(bare)
  // "안 보여", "잘 들려": how it is, in a word that asks elsewhere.
  const asks = (word: string, at: number): boolean => KO_ASKS.test(word) && !/^(?:안|못|잘)$/.test(plain[at - 1] ?? '')
  let end = plain.findLastIndex(asks)
  if (end < 0) end = plain.findIndex((word) => KO_ENDS.test(word) && !KO_IS.test(word))
  const told = plain.slice(end + 1)
  const asked = words.slice(0, end + 1).join(' ').replace(/[,.!…]+$/u, '')
  if (end < 0 || told.length === 0 || told.length > 9 || KO_BARE.test(asked)) return undefined
  if (told.every((word) => KO_NOD.test(word)) || saidAgain(asked, told)) return asked
  if (KO_WEIGHS.test(asked)) return undefined
  const rest = words.slice(end + 1).join(' ')
  if (KO_MORE.test(rest) && !KO_BETTER.test(rest)) return undefined
  return KO_BETTER.test(rest) || KO_TELLS.test(told.slice(0, told.findLastIndex((word) => !KO_NOD.test(word) || KO_IS.test(word)) + 1).join(' ')) || /^(?:안|못)$/.test(told.at(-2) ?? '') || /야\s?(?:돼|되거든|해|한다|된다)$/.test(told.join(' ')) ? asked : undefined
}

/** Where a request can be over in Japanese: nothing is written between it and what comes next. */
const JA_ENDS =
  /(?:(?<!く|なん|これっ|それっ|あれっ)て|(?<=[んい])(?<!ません)で)(?!(?:る|た[^い]|[いく][るたてまな]|きた|きて|しま|も(?!らえ|らって(?:も)?いい|う|っか|っと|の)|は|み[てるた]|お[いきく]|何|言|誰|どう))(?:ください(?:ね|よ)?|下さい(?:ね|よ)?|くれる(?:かな)?|くれない(?:かな)?|くんない(?:かな)?|くれ(?![るなたま])|もらえる(?:かな)?|もらえます?か|もらえない(?:かな)?|もらえませんか|もらって(?:も)?いい(?:ですか|かな|です)?|いただけますか|いただける(?:かな)?|ちょうだい|よ(?![うく])|ね(?:え|ー|ぇ)?|な(?=[、。\s]))?|お願い(?:します|できる)?/g
const JA_TELLS =
  /(?:から|ので|(?:[てで]る|[きしっん]た|んな|な|[くい]ない)の(?:よ|ね)?|もん|んだ(?:よ|よね|けど|もん|な)?|けど|たい(?:な|から|し|んだ|です)?|ない(?:や|わ|な|ね|よ|から|し|です|んだ)?|なくて|なさすぎ|くて|[てで]る(?:から|し|ね|よ|んだ)?|[しきちっいんえけせてねべめれ]た(?:な|よ|ね|から|し|わ|んだ|の)?|ちゃ(?:う|った)(?:から|し|よ)?|じゃ(?:う|った)(?:から|し|よ)?|そう(?:だ|だから)?|すぎ(?:る|た|て|だ|だよ|ます)?(?:から|し|よ|わ|な)?|かも|かな|みたい|っぽい|だ(?:よ|ね|な|わ|よね|もん)|です(?:ね|よ|よね|から|し)?|ます(?:ね|よ|から|し)|ません|[^\s]い(?:な|ね|よ|わ|や|なあ|なぁ|し|から|です)?|前に|うちに|なきゃ|ないと|[るうくむすつぬぶぐ](?:から|し|ね|よ|わ|んだ))[。.!！〜~ー]*$/
const JA_NOD = /^(?:(?:あー*|あっ|うん+|ああ|そう|それ|これ|はい|ええ|おっけー?|オッケー|オーケー|よし|えーと|えっと|うーん|ねえ?|もう|ほら|あれ|やばい?|まじ|マジ|ほんとに?|本当|はあ|ふう|ごめん|すみません)[、。,\s！!ー〜]*)+$/
const JA_MORE = /[?？]|やっぱ|違う|ちがう|いいや|もういい|やめ|キャンセル|ほしい|欲しい|ください|くれ|もらえ|番目|(?:最初|最後|次|前|上|下|別|他)の|じゃなく|ではなく|以外|だけ|方が|ほうが|(?:[何誰](?!か)|どこ(?!か)|いつ(?!も)|なぜ|どう|いくら)(?!.{0,3}(?:言った|言ってた|だっけ|行った))|[をが][^をが]{1,12}たい/
const JA_BETTER = /^(?:もう(?:一|いっ|いち)(?:回|かい|度|ど)|もっかい|もうちょっと|もう少し|もっと|ちゃんと|よく|ゆっくり|大きい画面で|静かに)?[、\s]*(?:もう一[回度]|もっかい|大きく|ちゃんと|よく|ゆっくり)?(?:見|聞き|聴き|読み)たい/
const JA_WEIGHS = /送っ|書い|入力|メモし|探し|検索|調べ|教え|選ん|予約|買っ|注文|おすすめ|まとめ|翻訳|比べ|計算/
/** A verb that goes on for how things are: "目が疲れて", "暗くて". */
const JA_BEING = /(?:く|疲れ|来|鳴っ|起き|寝|泣い|あっ|なっ|困っ|忘れ|始まっ|終わっ|飽き|間違え)[てで]/g

function japanese(said: string): string | undefined {
  for (const found of said.matchAll(JA_ENDS)) {
    const [asked, told] = [said.slice(0, found.index + found[0].length), said.slice(found.index + found[0].length).replace(/^[、。,.!！?？\s]+/, '')]
    if (asked.length < 3 || told.length < 2 || told.length > 40) continue
    if (JA_NOD.test(told)) return asked
    if (JA_WEIGHS.test(asked)) return undefined
    // "…して止めて": there is more to do. "見てる", "来てる" are only how it is.
    if (/(?:て|(?<=[んい])で)(?![るたいもはくきのす]|ない|しま|ちゃ|お[きく])/.test(told.replace(JA_BEING, '')) || (JA_MORE.test(told) && !JA_BETTER.test(told))) continue
    if (JA_TELLS.test(told) || JA_BETTER.test(told)) return asked
  }
  return undefined
}

/** In Chinese the verb comes first, so only the way a remark begins tells where the request is over, or a "吧" before it. */
const ZH_TOLD =
  /(?<=^.{2,})(?<![帮给让叫和跟对陪替像比把被教是])[，,。！!\s]*(?:(?:赶紧的|快点|哎|唉|呃|嗯|哦|啊)[，,\s]*)?(?:(?:(?:太|有点|有些|真|(?:我|他|她|它)(?!的|们的)|孩子|宝宝|老板|老婆|老公|妈妈|爸爸|听着|看着|看得|听得|看不|听不|不想|不喜欢|受不了|吓|(?<!麻)烦|无聊|没意思|眼睛|耳朵|时间|电话|有人|外面|刚才|刚刚|已经|(?<![闭开掉击到去关点放看听])(?:这|那)[个首段集部里边]?[^，,。]{0,6}?(?:太|好|真|有点|不)|这样|因为|不然|免得|省得|待会|等会|一会儿?|明天|今天|(?:贵|吵|亮|暗|大|小)的|好(?=[吵累困烦亮暗大小难无]))[^，,。]{0,14}?|(?<=(?:吧|好吗|行吗|可以吗|好不好))[^，,。]{2,14}?)(?:了|啊|呀|呢|累|疼|吵|清|楚|困|见|到|急|烦|班|觉|懂|行|会|暗|亮|大|小|慢|远|错|用|着|事|死|跳|早|聊|(?<=不喜欢)这[个首歌]?|(?<=(?:待会|等会|一会|明天|今天)儿?再?)[看听睡走说])|(?:慢慢来|不着急|别着急|不急|别急)+)(?:[，,\s]*(?:谢谢[你您啦了]?|谢啦|谢了|多谢|哎|唉|啊))*[。.!！]*$/u
const ZH_MORE = /[?？吗]|把|将|打开|关[掉上闭]|点[开击]|播放|放一|搜|调|切|(?<!吓[我了]?一)跳|回到|帮我|给我|再|然后|想[要看听]|第[一二三四五六七八九十\d]|哦?不(?=[十百\d])/
/** What is looked for, written or sent is in the person's own words, to the end. */
const ZH_FREE = /搜|查|找|播放(?![第下上这那])|放(?![大小第下上慢到])|写|输入|发(?:[个条]?(?:消息|短信|微信)|给|送)|记(?:下|一)|命名|叫|翻译|问|推荐|订|买|选(?!第)|告诉|说一|说他|说我/

function chinese(said: string): string | undefined {
  if (ZH_FREE.test(said)) return undefined
  const found = ZH_TOLD.exec(said)
  return found && !ZH_MORE.test(found[0]) ? said.slice(0, found.index) : undefined
}

const HI_ASKS = new RegExp(
  '^(?:दो|दीजिए|दीजिये|देना|दोगे|करो|करें|कीजिए|कीजिये|करना|लगाओ|खोलो|जाओ|जाइए|रोको|छोड़ो|बनाओ|बजाओ|चलाओ|हटाओ|दिखाओ|घटाओ|बढ़ाओ|भेजो|लिखो|ढूंढो|ढूँढो|बदलो|दबाओ|लाओ|सुनाओ|रखो)$'.normalize('NFC')
)
const HI_TELLS = new RegExp('^(?:hai|hain|ho+n?|hun|raha|rahi|rahe|gaya|gayi|gaye|tha|thi|nahin?|laga|lagi|lagta|है|हैं|हूँ|हूं|रहा|रही|रहे|गया|गई|गयी|गईं|गए|था|थी|थे|आया|आई|लगा|लगी|लगता|पाया|पाई|होगा|होगी|दिखता|नहीं|\\S*(?:ूँगा|ूंगा|ूँगी|ूंगी|ऊँगा|ऊंगा|ऊँगी|ऊंगी|ेगा|ेगी|ेंगे|एगा|एगी))$'.normalize('NFC'))
const HI_NOD = new RegExp('^(?:हाँ|हां|बस|ठीक|भई|भाई|यार|ना|जी|प्लीज़|प्लीज|अच्छा|ओह|अरे|वही)$'.normalize('NFC'))
const HI_MORE = new RegExp('[?]|चाहिए|चाहत|वाल[ाेी]|(?:^|\\s)(?:मत|कौन|कब|कहाँ|कितन\\S*|क्यों|क्या(?!\\s(?:कहा|बोल)))(?:\\s|$)'.normalize('NFC'))
const HI_WEIGHS = new RegExp('भेज|लिख|ढू|खोज|सर्च|बता|बुक|खरीद|ऑर्डर|चुन'.normalize('NFC'))

function hindi(said: string): string | undefined {
  const words = said.split(/\s+/)
  // In Latin letters the recognizer begins a word with a capital as it likes: "Hai".
  const plain = words.map((word) => word.replace(/[,।.!]+$/u, '').toLowerCase())
  const end = plain.findLastIndex((word) => HI_ASKS.test(word))
  const told = plain.slice(end + 1)
  const asked = words.slice(0, end + 1).join(' ').replace(/[,।.!]+$/u, '')
  if (end < 0 || told.length === 0 || told.length > 10) return undefined
  if (told.every((word) => HI_NOD.test(word))) return asked
  if (HI_WEIGHS.test(asked)) return undefined
  return HI_TELLS.test(told.findLast((word) => !HI_NOD.test(word)) ?? '') && !HI_MORE.test(told.join(' ')) ? asked : undefined
}

const EN_LEAD = "(?:(?:ugh|uh+|um+|oh|ah|hm+|sorry|oops|well|yeah|yes|because|'?cause|cuz|since|so|and|but|god|man|damn)[\\s,.!…]+)*"
const EN_BE = "(?:'s|'re|\\s+(?:is|are|was|were|isn'?t|aren'?t|wasn'?t|has|have|keeps?|won'?t|can'?t|doesn'?t|don'?t|didn'?t|just|really|sounds?|looks?|hurts?|sucks?|got|gets?|talks?|speaks?|sings?|goes|makes?|takes?|says?|said|feels?|ends?|starts?|came|comes|rang|froze|broke|needs?|wants?))"
const EN_APART = '(?:on|off|in|up|down|i|you|it|he|she|we|they|to|and|so|that|this|the|my|just|please|some\\w+|every\\w+)\\b'
const EN_NAMED = `(?:(?!${EN_APART})[\\w-]+\\s+){0,2}(?!${EN_APART})[\\w-]+`
/** A sentence with somebody or something in it that is or does something. */
const EN_TOLD = new RegExp(
  `^${EN_LEAD}(?:i(?:'m|'ve|'ll|'d)?\\s+\\S.*|(?:it|he|she|they|we|everyone|everybody|someone|somebody|nobody|people|there)${EN_BE}\\s+\\S.*|(?:this|that)(?:'s|\\s+(?:is|was|just|really|looks?|sounds?))\\s+(?:so|too|really|way|just|kinda|better|enough|perfect|fine|great|good|nice|annoying|loud|boring|driving|making|killing|hurting|awful|terrible)\\b.*|(?:my|the|this|these|those|his|her|our|their)\\s+${EN_NAMED}${EN_BE}\\s+\\S.*|before\\s+(?:i|it|we|he|she|they|my|the)\\s+\\S.*|where\\s+(?:did|do)\\s+i\\s+\\S.*|what\\s+(?:did|does|was|is)\\s+(?:he|she|they|that|it)\\b.*)$`,
  'i'
)
const EN_SORRY = /^(?:(?:uh+|um+|oh|ah|ugh)[\s,]+)*(?:sorry|oops|whoops|my\s+bad)(?:[\s,.!]+(?:about\s+that|wrong\s+\w+|my\s+(?:bad|mistake)|didn'?t\s+mean\s+(?:to|that)))*[.!]*$/i
const EN_THANKS = /^(?:thanks|thank\s+you|cheers|please)\b/i
/** "The page i was on", "the song i like": which one, and no reason. */
const EN_RELATIVE =
  /^(?:i|we|you|he|she|they)(?:'ve|'d|'m|\s+have|\s+had|\s+was|\s+were|\s+am)?\s+(?:just\s+|already\s+|really\s+|always\s+|never\s+)?(?!forgot$|agree$|know$|swear$)[\w']+(?:\s+(?:yesterday|today|tonight|earlier|before|recently|first|last\s+\w+|this\s+\w+|the\s+other\s+day|most|best|now))*(?:\s+(?:on|in|at|to|for|with|about|from|of|up|down))?$/i
const EN_THING = /\b(?:the|that|those|these|this|a|an|any|all|every|some|my|last|first|next)\s+(?:[\w'-]+\s+){0,2}[\w'-]+$|\b(?:one|ones|everything|anything|something|what|where|who)$/i
/** "… the", "… to": it is not over there. */
const EN_OPEN = /\b(?:the|a|an|to|of|in|on|at|for|from|with|and|or|my|your|his|her|what|how|that|if|when|where|who|which|is|are|not|don'?t|only|as|than|like|about|by|until|after|before|can|could|would|will|should|do|does|did|may|let|am|be|been|have|has|had|time|way|every|so|because|'?cause|cuz|since|but|sorry|oops|ugh+|uh+|um+|oh|ah|hm+)$/i
/** "Zoom in", "turn the captions on": over, though it ends with such a word. */
const EN_CLOSED = /\b(?:zoom|turn|switch|put|go|log|sign|scroll|move|keep)\s+(?:(?:it|this|that|(?:the\s+)?[\w-]+)\s+)?(?:in|on|off|up|down|out)$/i
const EN_MORE =
  /[?]$|\b(?:open|play|click|press|find|search|scroll|sort|turn|show\s+me|(?:pause|mute|unmute|skip|close|reload|refresh|undo|save|copy|paste|take|bring|make|put|stick|switch|start|resume|stop|move|leave|keep|get)\s+(?:it|this|that|these|those|the|me|him|her|them|back)|go\s+(?:back|to|up|down|forward)|want|wanna|wish|would\s+(?:like|love)|'d\s+(?:like|love)|need\s+(?:the|a|an|it|some|more|you)|i\s+mean(?:t)?|instead|except|only|until|other\s+one|not\s+(?:that|this|the))\b/i
const EN_FREE =
  /\b(?:search|look\s+(?:for|up)|find|google|play\s+(?!(?:it|this|that|the\s+(?:next|previous|first|second|third|last|video|song))\b)|put\s+on|type|write|name|call(?:ed)?|rename|titled?|message|text|tell|say|send|reply|remind|translate|summari[sz]e|recommend|suggest|order|buy|book|choose|pick|compare)\b/i

function english(said: string): string | undefined {
  if (EN_FREE.test(said)) return undefined
  // From the end: "turn it up I can't hear, it's too quiet" loses one sentence after the other.
  for (const gap of [...said.matchAll(/[\s,.!;…]+/g)].reverse()) {
    const [asked, told] = [said.slice(0, gap.index), said.slice(gap.index + gap[0].length)]
    if ((EN_OPEN.test(asked) && !EN_CLOSED.test(asked)) || told === '') continue
    if (EN_SORRY.test(told)) return asked
    if (told.split(/[.!;…]+\s+/).every((one) => EN_TOLD.test(one) || EN_SORRY.test(one) || EN_THANKS.test(one)) && !EN_MORE.test(told) && !(EN_THING.test(asked) && EN_RELATIVE.test(told))) return asked
    // "Second one please, sorry, the second one".
    const again = /^(?:(?:sorry|uh+|um+|yeah|yes|oh|okay)[\s,.]+)+(.+)$/i.exec(told)?.[1]
    if (again && again.toLowerCase().split(/[\s,.!]+/).every((word) => word === '' || asked.toLowerCase().split(/[\s,.!]+/).includes(word) || /^(?:the|that|one|please)$/.test(word))) return asked
  }
  return undefined
}

/** The request without what is only told behind it; undefined when there is nothing of the kind, or it may matter. */
export function withoutTold(text: string): string | undefined {
  const said = text.trim().normalize('NFC').replace(/’/g, "'")
  const first = onceLess(said)
  return first === undefined ? undefined : (onceLess(first) ?? first)
}

function onceLess(said: string): string | undefined {
  // A long account is the brain's: there a last sentence sets what is wanted.
  if (said.length < 4 || said.length > (/[ぁ-ヿ一-鿿]/.test(said) ? 45 : /[가-힣]/.test(said) ? 60 : 110)) return undefined
  if (/[가-힣]/.test(said)) return korean(said)
  if (/[ぁ-ヿ]/.test(said)) return japanese(said)
  if (/[ऀ-ॿ]/.test(said)) return hindi(said)
  if (/[一-鿿]/.test(said)) return chinese(said)
  return english(said)
}
