/**
 * Which of the offered answers was meant (affectUI Decision Card: numbered rows). "두 번째", "2번", "the first one", "2",
 * or the words of the answer itself. Settled here, so the brain gets the answer in full and not a "2" to look up.
 */
const ORDINALS: readonly (readonly RegExp[])[] = [
  [/^(?:첫|1)\s*(?:번째|번)/, /^(?:the\s+)?(?:first|1st)\b/, /^(?:一|1)(?:番|つ)目?/, /^第?一个|^第1个|^一$/, /^(?:पहल[ाीे]|1)(?:\s|$)/],
  [/^(?:두|둘|2)\s*(?:번째|번|째)/, /^(?:the\s+)?(?:second|2nd)\b/, /^(?:二|2)(?:番|つ)目?/, /^第?[二两]个|^第2个|^二$/, /^(?:दूसर[ाीे]|2)(?:\s|$)/],
  [/^(?:세|셋|3)\s*(?:번째|번|째)/, /^(?:the\s+)?(?:third|3rd)\b/, /^(?:三|3)(?:番|つ)目?/, /^第?三个|^第3个|^三$/, /^(?:तीसर[ाीे]|3)(?:\s|$)/],
  [/^(?:네|넷|4)\s*(?:번째|번|째)/, /^(?:the\s+)?(?:fourth|4th)\b/, /^(?:四|4)(?:番|つ)目?/, /^第?四个|^第4个|^四$/, /^(?:चौथ[ाीे]|4)(?:\s|$)/]
]
const LAST = /^(?:마지막|the\s+last|last\s+one|最後|最后|आख़?िरी)/
/** More than "that one, please" after the number is an answer of its own: "두 번째 메일은 지우고 첫 번째 열어줘". */
const JUST_THAT = /^(?:\s|[.,!~。、]|거|것|걸로|것으로|으로|로|이요|요|할게|해\s?줘|해\s?주세요|부탁해|the|one|option|please|のもの|の|で|お願いします|です|吧|的|वाला|वाली|वाले)*$/i

const plain = (text: string): string => text.normalize('NFC').toLowerCase().replace(/[\s.,!?'"“”‘’。、！？]+/g, ' ').trim()

export function chosenAnswer(options: readonly string[] | undefined, said: string): string | undefined {
  if (!options || options.length === 0) return undefined
  const text = plain(said).replace(/^(?:number|option|no)\s+(?=\d)/, '')
  if (!text) return undefined
  if (/^[1-4]$/.test(text)) return options[Number(text) - 1]
  const whole = options.find((option) => plain(option) === text)
  if (whole) return whole
  for (const [index, forms] of ORDINALS.entries()) {
    const form = forms.find((one) => one.test(text))
    if (form && JUST_THAT.test(text.replace(form, ''))) return options[index]
  }
  if (LAST.test(text) && JUST_THAT.test(text.replace(LAST, ''))) return options.at(-1)
  // "개인 계정으로", "the work one": the words of one answer and of no other.
  const named = options.filter((option) => text.startsWith(plain(option)) && JUST_THAT.test(text.slice(plain(option).length)))
  return named.length === 1 ? named[0] : undefined
}

/** Read aloud with its answers, unless the question names them already: whoever only listens has to know them too. */
export function spokenQuestion({ question, options }: { question: string; options?: readonly string[] }): string {
  const asked = plain(question)
  return !options || options.every((option) => asked.includes(plain(option))) ? question : `${question} ${options.join(', ')}.`
}
