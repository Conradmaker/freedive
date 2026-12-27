import { describe, expect, it } from 'vitest'
import { countedOn, foundYet, itemBelow, pageItems, type Leads } from '../../src/main/core/page-items'
import { foundFor } from '../fixtures/living-desk'

// TASK-93: "첫 번째 거" on a page. The shapes are those of real pages (YouTube, shops, papers, boards; 2026-12-26), a few links of each.
type Row = readonly [label: string, x: number, y: number, width: number, height: number, to: string | null, role?: string]
function page(address: string, rows: readonly Row[], found?: boolean) {
  const elements = rows.map(([label, x, y, width, height, , role], at) => ({ role: role ?? 'Link', label, x, y, width, height, axHandle: `h${at}` }))
  const leads: Leads = { page: address, to: new Map(rows.flatMap(([, , , , , to], at) => (to ? [[`h${at}`, to] as const] : []))), ...(found === undefined ? {} : { found }) }
  return { elements, leads, names: pageItems(elements, leads)?.map((one) => one.label) }
}
const YT = 'https://www.youtube.com'
const SHOP = 'https://shop.example.com'

describe('a list that goes on below what is in view (TASK-94)', () => {
  const video = (id: string, y: number): Row => [`영상 ${id} 3분 2초`, 600, y, 400, 40, `${YT}/watch?v=${id.repeat(11)}${foundFor('x')}`]
  const seen = (...rows: Row[]) => page(`${YT}/results?search_query=x`, rows)
  const first = seen(video('a', 300), video('b', 670))
  const before = { keys: countedOn(first.elements, first.leads)!.keys }
  it('those that come up are counted after those seen before', () => {
    const next = seen(video('b', 190), video('c', 560), video('d', 930))
    const { keys, shown } = countedOn(next.elements, next.leads, before)!
    expect(keys).toEqual(['a', 'b', 'c', 'd'].map((id) => expect.stringContaining(id)))
    expect(shown.map((one) => one?.label.slice(3, 4))).toEqual([undefined, 'b', 'c', 'd'])
  })
  it('and none is, where some may have been jumped over or something else came between', () => {
    const gone = seen(video('d', 190), video('e', 560))
    expect(countedOn(gone.elements, gone.leads, before)).toBeUndefined()
    // Moved on by less than a window, with a shelf of Shorts between: none was.
    expect(countedOn(gone.elements, gone.leads, { ...before, joined: true })!.shown.map((one) => one?.label.slice(3, 4))).toEqual([undefined, undefined, 'd', 'e'])
    const between = seen(video('a', 100), video('x', 300), video('b', 670))
    expect(countedOn(between.elements, between.leads, before)).toBeUndefined()
    // Moved up past the end of what is in view: the ones below that are still known.
    const four = { keys: countedOn(seen(video('b', 190), video('c', 560)).elements, seen(video('b', 190), video('c', 560)).leads, before)!.keys }
    const up = seen(video('a', 300), video('b', 670))
    expect(countedOn(up.elements, up.leads, four)!.shown.map((one) => one !== undefined)).toEqual([true, true, false])
  })
})

describe('one that is further down, by the page\'s own order of its links (TASK-94)', () => {
  const link = (to: string, label = 'x'.repeat(12)) => ({ handle: to, to, label })
  const at = (address: string, inView: readonly Row[], all: ReturnType<typeof link>[], wanted: number, counted?: string[]) => {
    const { elements, leads } = page(address, inView)
    return itemBelow(countedOn(elements, leads, counted ? { keys: counted } : undefined), all, leads, wanted)?.link.to
  }
  const watch = (id: string): string => `${YT}/watch?v=${id.repeat(11)}${foundFor('x')}`
  const video = (id: string, y: number): Row => [`영상 ${id} 3분 2초`, 600, y, 400, 40, watch(id)]
  const results = `${YT}/results?search_query=x`
  const ad = 'https://www.googleadservices.com/pagead/aclk?sa=L'
  const all = [link(`${YT}/`), link(ad), link(watch('z'), '시청'), link(ad), link(watch('a')), link(`${YT}/@one`), link(watch('b')), link(`${YT}/shorts/abcdefghijk`), link(watch('c')), link(ad), link(watch('y'), '시청'), link(ad), link(watch('d'))]
  it('on YouTube: no advertisement, no Shorts, and none need be in view', () => {
    expect(at(results, [video('a', 300), video('b', 670)], all, 4)).toBe(watch('d'))
    expect(at(results, [video('b', 300)], all, 2)).toBe(watch('c'))
    expect(at(results, [['Shorts 하나', 300, 450, 120, 200, `${YT}/shorts/abcdefghijk`]], all, 1)).toBe(watch('a'))
    expect(at(results, [video('a', 300)], all, 5)).toBeUndefined()
    // One that is paid for and looks like the others: what was looked for does not stand in its address.
    const bought = watch('w').replace(foundFor('x'), '')
    expect(at(results, [], [link(bought), link(watch('a')), link(bought.replaceAll('w', 'v')), link(watch('b'))], 2)).toBe(watch('b'))
  })
  it('a mix with its songs below it is one, and known again once it is in view', () => {
    const mix = [link(`${watch('m')}&list=RDmmmm`, '믹스 - 재즈'), link(`${watch('n')}&list=RDmmmm`, '가장 긴 이름을 가진 노래 하나 3:20'), link(watch('a')), link(watch('b'))]
    const { elements, leads } = page(results, [['Shorts 하나', 300, 450, 120, 200, `${YT}/shorts/abcdefghijk`]])
    const { keys, link: up } = itemBelow(countedOn(elements, leads), mix, leads, 1)!
    expect(up.label).toBe('믹스 - 재즈')
    const now = page(results, [['믹스 - 재즈', 610, 300, 264, 34, mix[0]!.to], ['가장 긴 이름을 가진 노래 하나 3:20', 610, 350, 264, 18, mix[1]!.to], video('a', 700)])
    expect(countedOn(now.elements, now.leads, { keys })!.shown.map((one) => one?.label)).toEqual(['믹스 - 재즈', '영상 a 3분 2초', undefined])
  })
  const goods = (n: number, x: number, y: number): Row => [`무선 이어폰 ${n}호 블루투스 노이즈 캔슬링`, x, y, 200, 260, `${SHOP}/products/10${n}77`]
  const shown = [1, 2, 3, 4].map((n) => goods(n, 150 + (n - 1) * 230, 480))
  const row = (n: number) => link(`${SHOP}/products/10${n}77`)
  it('in a shop: the next of the same kind, unless something paid for or another order stands before it', () => {
    const shop = `${SHOP}/search?q=earbuds`
    expect(at(shop, shown, [1, 2, 3, 4, 5, 6, 7].map(row), 6)).toBe(`${SHOP}/products/10677`)
    expect(at(shop, shown, [row(1), row(2), row(3), row(4), link('https://ad.example.net/bid/click?to=1'), row(5), row(6)], 6)).toBeUndefined()
    expect(at(shop, shown, [row(1), row(9), row(2), row(3), row(4), row(5), row(6)], 6)).toBeUndefined()
    // Nothing on such a page tells its goods from the rest while none of them is in view.
    expect(at(shop, [['로그인', 900, 20, 60, 20, `${SHOP}/login`]], [1, 2, 3].map(row), 1)).toBeUndefined()
  })
})

describe('the things of the list a page is there for', () => {
  it('on YouTube: a live stream and a mix without a length too, but no advertisement, no songs of the mix, no shelf of Shorts', () => {
    const { names } = page(`${YT}/results?search_query=jazz`, [
      ['Turn music into videos', 624, 209, 292, 18, 'https://www.googleadservices.com/pagead/aclk?sa=L&ai=1'],
      ['시청', 538, 300, 119, 50, `${YT}/watch?v=Hv2rex-1qn4`],
      ['사이트 방문', 665, 300, 119, 50, 'https://www.googleadservices.com/pagead/aclk?sa=L&ai=2'],
      ['고양이 쇼츠', 300, 450, 120, 200, `${YT}/shorts/abcdefghijk`],
      ['Relaxing Jazz Piano Radio - 24/7 Live Stream', 705, 568, 454, 65, `${YT}/watch?v=Dx5qFachd3A${foundFor('jazz')}`],
      ['Cafe Music BGM channel', 556, 654, 105, 23, `${YT}/channel/UCJhjE7wbdYAae1G25m0tHAA`],
      ['믹스 - Jazz Piano', 610, 780, 264, 34, `${YT}/watch?v=IERxip3PERE&list=RDIERxip3PERE`],
      ['Autumn Leaves 3:20', 610, 830, 264, 18, `${YT}/watch?v=IERxip3PER2&list=RDIERxip3PERE`],
      ['Night Jazz 2시간 4분', 648, 920, 341, 33, `${YT}/watch?v=zMOcTKkGDMk${foundFor('Jazz')}`]
    ])
    expect(names).toEqual(['Relaxing Jazz Piano Radio - 24/7 Live Stream', '믹스 - Jazz Piano', 'Night Jazz 2시간 4분'])
  })
  it('what YouTube found has the search in its address; a video there without it is an advertisement', () => {
    const { names } = page(`${YT}/results?search_query=iu`, [
      ['단독 공연 라이브 클립', 688, 177, 420, 26, `${YT}/watch?v=ynCZr49ACmo`],
      ['YouTube 동영상 플레이어', 270, 336, 391, 353, `${YT}/watch?v=ynCZr49ACmo`],
      ['믹스', 357, 685, 68, 50, `${YT}/watch?v=JGwWNGJdvx8&list=RDEM79RRQ1&start_radio=1`]
    ], true)
    expect(names).toEqual(['믹스'])
    // Beside a video, what is next has no such sign, and is no advertisement.
    expect(page(`${YT}/watch?v=aqz-KE-bpKQ`, [['다음 영상 하나 3분 1초', 800, 200, 300, 40, `${YT}/watch?v=ynCZr49ACmo`], ['믹스 - 둘', 800, 400, 300, 40, `${YT}/watch?v=JGwWNGJdvx8&list=RDJGwWNGJdvx8`]]).names).toHaveLength(2)
  })
  it('what is left of the page before under the new address was not found for it', () => {
    const results = (words: string): string => `${YT}/results?search_query=${encodeURIComponent(words).replace(/%20/g, '+')}`
    const [other, beside, mix] = [`${YT}/watch?v=aaaaaaaaaaa${foundFor('재즈 피아노')}`, `${YT}/watch?v=bbbbbbbbbbb&pp=0gcJCdUJAYcqIYzv`, `${YT}/watch?v=ccccccccccc&list=RDccccccccccc`]
    const rows = [other, beside, mix].map((to, at): Row => [`영상 ${at} 3분 2초`, 600, 300 + at * 200, 400, 40, to])
    expect(page(results('요가'), rows, false).names).toBeUndefined()
    expect(foundYet({ page: results('요가'), to: new Map() }, [other, beside, mix])).toBe(false)
    expect(itemBelow(undefined, [other, beside, mix].map((to) => ({ handle: to, to, label: 'x' })), { page: results('요가'), to: new Map() }, 1)).toBeUndefined()
    // Spaces, capitals and a long sentence are the same words.
    for (const words of ['재즈  피아노 ', 'IU Good Day', '아주 긴 말 '.repeat(12)]) expect(foundYet({ page: results(words), to: new Map() }, [`${YT}/watch?v=ddddddddddd${foundFor(words.trim().toLowerCase().replace(/\s+/g, ' '))}`]), words).toBe(true)
    expect(foundYet({ page: `${YT}/watch?v=bbbbbbbbbbb`, to: new Map() }, [other])).toBeUndefined()
  })
  it('the "Mix" on the card of a singer and that mix below it are one', () => {
    const { names } = page(`${YT}/results?search_query=iu`, [
      ['채널 보기', 315, 330, 66, 50, `${YT}/@dlwlrma`],
      ['믹스', 388, 330, 68, 50, `${YT}/watch?v=IHIt9S2DWcQ&list=RDEM79RRQ1`],
      ['관련 재생목록 - 아이유', 159, 664, 130, 28, `${YT}/watch?v=IHIt9S2DWcQ&list=RDEM79RRQ1&start_radio=1`],
      ['Dear my crazy soulmate MV 3분 31초', 481, 664, 195, 28, `${YT}/watch?v=RdUV9Ms5GM4${foundFor('iu')}`],
      ['Merry Christmas ahead 4분 31초', 812, 678, 277, 55, `${YT}/watch?v=w14rSMl35ro${foundFor('iu')}`]
    ])
    expect(names).toEqual(['믹스', 'Dear my crazy soulmate MV 3분 31초', 'Merry Christmas ahead 4분 31초'])
  })
  it('in a shop: a picture, a title and the reviews of one thing are one thing, and a filter or another order is none', () => {
    const goods = [0, 1, 2].flatMap((at): Row[] => [
      ['', 200 + at * 250, 450, 200, 200, `${SHOP}/products/10${at}77?from=list`],
      [`무선 이어폰 ${'가나다'[at]} 블루투스 노이즈 캔슬링`, 200 + at * 250, 580, 200, 40, `${SHOP}/products/10${at}77`],
      ['리뷰 1,204', 150 + at * 250, 620, 60, 18, `${SHOP}/products/10${at}77#reviews`]
    ])
    const filters = ['삼성', 'LG', '소니', '애플'].map((name, at): Row => [`${name} (1,204)`, 60, 300 + at * 40, 110, 24, `${SHOP}/search?q=earbuds&brand=${name}`])
    const { names } = page(`${SHOP}/search?q=earbuds`, [...filters, ...goods])
    expect(names).toEqual(['무선 이어폰 가 블루투스 노이즈 캔슬링', '무선 이어폰 나 블루투스 노이즈 캔슬링', '무선 이어폰 다 블루투스 노이즈 캔슬링'])
    // The words looked for are in the address of each thing as well (flipkart.com).
    const worded = goods.map((row): Row => [row[0], row[1], row[2], row[3], row[4], `${row[5]!.replace('#reviews', '')}${row[5]!.includes('?') ? '&' : '?'}q=earbuds`])
    expect(page(`${SHOP}/search?q=earbuds`, [...filters, ...worded]).names).toHaveLength(3)
  })
  it('which is the first where paid ones stand first, is for eyes', () => {
    const goods = [1, 2, 3, 4].map((at): Row => [`${at === 1 ? '[PR] ' : ''}무선 이어폰 ${at}호 블루투스 노이즈 캔슬링`, 100 + at * 180, 480, 160, 300, `${SHOP}/products/10${at}77`])
    expect(page(`${SHOP}/search?q=earbuds`, goods).names).toBeUndefined()
    const counted = goods.map((row, at): Row => [row[0].replace('[PR] ', ''), row[1], row[2], row[3], row[4], at === 0 ? 'https://ad.example.net/bid/click?to=1' : row[5]])
    expect(page(`${SHOP}/search?q=earbuds`, counted).names).toBeUndefined()
  })
  it('stories lead anywhere, and one that stays on the site is one of them', () => {
    const titles = ['Freenet 1.0', 'Happy Eyeballs in Firefox', 'Safe medical advice under resistance', 'Ask HN: What have you been reading?', 'End of an Era', 'Thin wires outperform copper']
    const rows = titles.flatMap((title, at): Row[] => [
      [title, 100 + title.length * 3, 64 + at * 45, title.length * 6, 21, title.startsWith('Ask') ? 'https://news.example.org/item?id=5105' : `https://site${at}.example/2026/story-${at}`],
      [`${at + 3} comments`, 260, 82 + at * 45, 60, 14, `https://news.example.org/item?id=51${at}5${title.startsWith('Ask') ? '' : '9'}`]
    ])
    // Which kind of goods, for the same words, is no list of goods.
    const brands = Array.from({ length: 14 }, (_, at): Row => [`브랜드 이름 ${at + 1}`, 100, 200 + at * 40, 170, 30, `${SHOP}/brand/maker-${'abcdefghijklmn'[at]}?q=earbuds`])
    expect(page(`${SHOP}/search?q=earbuds`, brands).names).toBeUndefined()
    const { names } = page('https://news.example.org/', [['new', 200, 25, 21, 20, 'https://news.example.org/newest'], ['past', 230, 25, 23, 20, 'https://news.example.org/front'], ...rows])
    expect(names).toEqual(titles)
  })
  it('in a paper: articles of one day and another, not the narrow column on the right nor the menu', () => {
    const rows: Row[] = [
      ...['경제', '사회', 'IT/과학', '연예'].map((name, at): Row => [name, 200 + at * 60, 120, 40, 40, `https://paper.example.kr/section/10${at}`]),
      ...[0, 1, 2, 3].map((at): Row => [`오늘의 큰 기사 ${at + 1}번 제목이 여기 길게 이어집니다`, 180 + (460 - at * 40) / 2, 260 + at * 130, 460 - at * 40, 100, `https://paper.example.kr/${['economy', 'society', 'tech', 'world'][at]}/2026/12/2${at}/a-long-title-${at}`]),
      ...[0, 1, 2, 3].map((at): Row => [`많이 본 뉴스 ${at + 1}위 제목`, 850, 260 + at * 60, 220, 40, `https://paper.example.kr/ranking/article/00${at}15`])
    ]
    expect(page('https://paper.example.kr/news', rows).names).toEqual([1, 2, 3, 4].map((at) => `오늘의 큰 기사 ${at}번 제목이 여기 길게 이어집니다`))
  })
  it('on a board: what is pinned for all to read is not the first', () => {
    const rows = ['공지', '공지', '유머', '정보', '유머', '이슈'].flatMap((kind, at): Row[] => [
      [kind, 413, 350 + at * 46, 773, 46, null, 'Row'],
      [`${kind} 글 제목이 이만큼 길게 적혀 있음 ${at}`, 300, 350 + at * 46, 280, 20, `https://board.example.net/hot/44${at}639`]
    ])
    expect(page('https://board.example.net/hot', rows).names?.[0]).toBe('유머 글 제목이 이만큼 길게 적혀 있음 2')
    // A board is told by a number: its posts are below that.
    const posts = rows.map((row): Row => [row[0], row[1], row[2], row[3], row[4], row[5]?.replace('/hot/', '/board/2097/') ?? null, row[6]])
    expect(page('https://board.example.net/board/2097', posts).names).toHaveLength(4)
  })
  it('the name of a thing, not of its picture', () => {
    const rows = [0, 1, 2].flatMap((at): Row[] => [
      [`서울역 ${at}호선의 섬네일`, 70, 400 + at * 140, 72, 116, `https://wiki.example.org/wiki/서울역_${at}호선`],
      [`서울역 ${at}호선`, 154, 360 + at * 140, 76, 20, `https://wiki.example.org/wiki/서울역_${at}호선`]
    ])
    expect(page('https://wiki.example.org/w/index.php?search=서울', rows).names).toEqual([0, 1, 2].map((at) => `서울역 ${at}호선`))
  })
  it('nothing where it is not clear: a search engine, two lists alike, only a menu, something larger before it, no addresses', () => {
    const list = (x: number, kind: string, width = 300): Row[] => [0, 1, 2, 3].map((at): Row => [`${kind} ${at}번의 긴 이름이 여기에 있습니다`, x, 300 + at * (width / 2.5), width, 90, `${SHOP}/${kind}/10${at}7`])
    expect(page(`${SHOP}/`, list(250, 'goods')).names).toHaveLength(4)
    expect(page('https://www.google.com/search?q=shop', list(250, 'goods')).names).toBeUndefined()
    expect(page(`${SHOP}/`, [...list(200, 'goods'), ...list(560, 'posts', 280)]).names).toBeUndefined()
    expect(page(`${SHOP}/`, ['홈', '베스트', '신상품', '세일'].map((name, at): Row => [name, 100 + at * 90, 45, 60, 80, `${SHOP}/menu/10${at}`])).names).toBeUndefined()
    expect(page(`${SHOP}/`, [['오늘만 특가: 아주 커다란 다른 무언가', 500, 200, 800, 150, `${SHOP}/event/9911`], ...list(250, 'goods')]).names).toBeUndefined()
    expect(page(`${SHOP}/`, [['이번 주 기획전: 아주 커다란 다른 무언가', 700, 480, 500, 260, `${SHOP}/event/9911`], ...list(250, 'goods')]).names).toBeUndefined()
    expect(page(`${SHOP}/`, ['패션', '뷰티', '식품', '가전', '도서', '완구', '여행'].map((name, at): Row => [name, 110 + at * 125, 300, 120, 115, `${SHOP}/menu/10${at}`])).names).toBeUndefined()
    expect(page('https://paper.example.kr/a/7788', Array.from({ length: 8 }, (_, at): Row => [`많이 본 뉴스 ${at + 1}위 제목이 여기에`, 850, 260 + at * 60, 260, 50, `https://paper.example.kr/ranking/article/00${at}15`])).names).toBeUndefined()
    expect(pageItems(page(`${SHOP}/`, list(250, 'goods')).elements, undefined)).toBeUndefined()
  })
})
