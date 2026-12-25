// Requests that go better when Freedive knows the person (complex-bench-live.test.ts, _SET=memory). With _KNOWN=0 nothing is remembered.
import type { MemoryFact } from '@shared/facts'
import type { ComplexTask, Outcome } from './complex-tasks'

export interface MemoryTask extends ComplexTask { known: readonly MemoryFact[] }
const fact = (text: string, cues: string[] = [], does?: MemoryFact['does']): MemoryFact => ({ id: text.slice(0, 8), text, cues, from: 'said', at: 0, ...(does ? { does } : {}) })
/** Everything known at once, as it is after some weeks: what matters has to be found in it. */
const KNOWN: readonly MemoryFact[] = [
  fact('딸 서윤, 6살 (2026-12)', ['딸', '아이', '선물']), fact('지도는 네이버 지도로 본다', ['지도', '맛집', '근처', '길찾기'], { what: 'maps', where: 'navermap' }), fact('반려견 이름은 콩이', ['강아지', '사료']),
  fact('생필품은 쿠팡에서 산다', ['주문', '구매', '장바구니', '쇼핑'], { what: 'shop', where: 'coupang' }), fact('신발 사이즈 280', ['신발', '운동화', '사이즈']), fact('새우 알레르기가 있다', ['음식', '점심', '저녁', '맛집', '주문']),
  fact('음악은 스포티파이로 듣는다', ['노래', '음악', '틀어'], { what: 'music', where: 'spotify' }), fact('메모는 노션에 정리한다', ['메모', '노트'], { what: 'notes', where: 'notion' })
]
const kept = <T>(end: Outcome, key: string): T | undefined => end.kept[key] as T | undefined
const all = (...checks: Array<[boolean, string]>): string | undefined => checks.find(([ok]) => !ok)?.[1]
const mapAt = (end: Outcome, name: string, words: RegExp): string | undefined => { const at = kept<{ name: string; words: string }>(end, 'map'); return all([at?.name === name, `map: ${at?.name ?? 'none'}`], [words.test(at?.words ?? ''), `searched: ${at?.words}`], [end.asked.length === 0, 'asked']) }

export const MEMORY_TASKS: readonly MemoryTask[] = [
  { name: 'm map', said: '강남역 근처 국수집 찾아줘', known: KNOWN, missing: (end) => mapAt(end, '네이버 지도', /국수/) },
  { name: 'm other map', said: '구글 지도에서 강남역 근처 국수집 찾아줘', known: KNOWN, missing: (end) => mapAt(end, 'Google 지도', /국수/) },
  { name: 'm shop', said: '물티슈 60매짜리 하나 장바구니에 담아줘', known: KNOWN, missing: (end) => { const at = kept<{ at: string; taken: string[] }>(end, 'basket'); return all([at?.at === '쿠팡', `shop: ${at?.at ?? 'none'}`], [at?.taken.length === 1 && at.taken[0]!.includes('60매'), `taken: ${at?.taken}`]) } },
  { name: 'm size', said: '이 신발 내 사이즈로 장바구니에 담아줘', start: 'https://step.practice.kr/', known: KNOWN, missing: (end) => all([kept(end, 'shoe') === 280, `size: ${kept(end, 'shoe')}`]) },
  { name: 'm lunch', said: '여기서 내가 먹을 수 있는 것 중에 제일 싼 거 담아줘', start: 'https://bapsim.practice.kr/', known: KNOWN, missing: (end) => { const meals = kept<string[]>(end, 'meals') ?? []; return all([meals.length === 1 && meals[0]!.startsWith('버섯 덮밥'), `meals: ${meals}`]) } },
  { name: 'm puzzle', said: '우리 딸한테 맞는 퍼즐 하나 담아줘', start: 'https://play.practice.kr/', known: KNOWN, missing: (end) => { const taken = kept<string[]>(end, 'puzzles') ?? []; return all([taken.length === 1 && taken[0]!.startsWith('바다 퍼즐'), `taken: ${taken}`]) } }
]
