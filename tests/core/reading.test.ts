import { describe, expect, it } from 'vitest'
import { leftOutByDay, asksForAll, asManyAs, counterIn, howMany, oddOneOut, putSoFar, gist, linkNames, namedExactly, opensQuietly, pagesForPrompt, readPageCalled, rowAgainst, rowNames, rowPieces, sameRow, soldOut, rowsLeftOut, rowsPicked, sameKind, saysBehind, saysWait, stateAsked, unseenOfKind, withPage } from '../../src/main/core/reading'

describe('asksForAll', () => {
  it.each(['디자인팀 사람들 전부 초대해줘', '날짜 지난 것들만 완료 체크해줘', '후기들 다 읽고 알려줘', '링크 세 군데 다 보고 담아줘', '모든 알림 꺼줘', 'invite everyone in the design team', 'archive all the newsletters', 'turn off each marketing switch', '広告の通知を全部オフにして', '把广告通知都关掉', 'सभी सूचनाएं बंद करो'])('takes "%s"', (said) => expect(asksForAll(said)).toBe(true))
  it.each(['설정 열어줘', '전체 화면으로 봐줘', '모두 선택 눌러줘', 'all right, open settings', 'select all', '다음 페이지로 가줘', '다크 모드 켜줘', '이거 다운로드해줘', 'remind me every day', '首都机场怎么走'])('leaves "%s"', (said) => expect(asksForAll(said)).toBe(false))
})

describe('gist', () => {
  const filler = Array.from({ length: 200 }, (_, i) => `지나가는 이야기 ${'가나다라'.repeat(4)}${String.fromCharCode(0xac00 + i)}`)
  it('keeps a short page whole', () => expect(gist('제목\n마감일 12월 28일\n끝에 있는 다른 말까지 모두 그대로 둔다 그렇지', '마감일', 400)).toContain('마감일 12월 28일'))
  it('keeps the beginning and the lines the request is about, in their order', () => {
    const page = ['겨울 목공 교실', ...filler, '신청 마감', '2026년 12월 28일 오후 6시', ...filler, '주차 안내: 유료 3,000원'].join('\n')
    const kept = gist(page, '신청 마감일 알려줘', 1200)
    expect(kept.length).toBeLessThanOrEqual(1260)
    expect(kept.startsWith('겨울 목공 교실')).toBe(true)
    expect(kept).toContain('신청 마감\n2026년 12월 28일 오후 6시')
    expect(kept.indexOf('12월 28일')).toBeLessThan(kept.indexOf('3,000원'))
    expect(kept).toContain('…')
  })
})

describe('pages of a request', () => {
  const page = (name: string, size: number): { name: string; text: string } => ({ name, text: Array.from({ length: size / 20 }, (_, i) => `${name} 줄 ${String(i).padStart(4, '0')} 내용입니다`).join('\n') })
  it('share the room, and keep their order', () => {
    const told = pagesForPrompt(Array.from({ length: 8 }, (_, i) => page(`p${i}`, 8000)), '내용')
    expect(told.map((one) => one.name)).toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'])
    expect(told.reduce((sum, one) => sum + one.text.length, 0)).toBeLessThan(14_500)
  })
  it('hold a page once', () => {
    const pages = withPage(withPage([{ name: '목록', text: 'a', seen: true }], { name: '공지', text: 'b' }), { name: '목록', text: 'c', seen: true })
    expect(pages.map((one) => one.text)).toEqual(['b', 'c'])
  })
})

describe('opensQuietly', () => {
  it.each([['겨울 목공 교실 수강생 모집', 'https://town.example.kr/notice/31'], ['2쪽', 'https://money.example.kr/?page=2'], ['Release notes', 'https://github.com/a/b/releases/tag/v1']])('reads %s', (label, to) => expect(opensQuietly(label, to)).toBe(true))
  it.each([['로그아웃', 'https://a.example.kr/logout'], ['여기', 'https://a.example.kr/unsubscribe?u=1'], ['계속', 'https://a.example.kr/mail/confirm'], ['자세히', 'https://a.example.kr/x?token=abc'], ['삭제', 'https://a.example.kr/p/1'], ['받기', 'https://a.example.kr/app.dmg']])('leaves %s to a click', (label, to) => expect(opensQuietly(label, to)).toBe(false))
})

describe('rowsLeftOut', () => {
  const people = [['김하늘', '디자인팀'], ['이바다', '개발팀'], ['박소라', '디자인팀'], ['최가람', '운영팀'], ['강단비', '디자인팀'], ['한여울', '디자인팀']]
  const page = ['구성원 6명', ...people.map(([name, team], i) => `${name} | ${team} | ${i < 3 && team === '디자인팀' ? '초대함' : '초대'}`)].join('\n')
  it('names those that fit the request like the pressed ones and were not pressed', () => expect(rowsLeftOut('디자인팀 사람들 전부 초대해줘', page, ['김하늘 초대', '박소라 초대'])).toEqual(['강단비', '한여울']))
  it('leaves out a row that says already what the press does', () => expect(rowsLeftOut('디자인팀 사람들 전부 초대해줘', page.replace('강단비 | 디자인팀 | 초대', '강단비 | 디자인팀 | 초대함'), ['김하늘 초대', '박소라 초대'])).toEqual(['한여울']))
  it('has nothing to say once all are pressed', () => expect(rowsLeftOut('디자인팀 사람들 전부 초대해줘', page, ['김하늘 초대', '박소라 초대', '강단비 초대', '한여울 초대'])).toEqual([]))
  it('says nothing when what they share is not in the request', () => expect(rowsLeftOut('내가 아는 사람들 전부 초대해줘', page, ['김하늘 초대', '박소라 초대'])).toEqual([]))
  it('says after one press only what the columns tell', () => {
    expect(rowsLeftOut('디자인팀 사람들 전부 초대해줘', page, ['김하늘 초대'])).toEqual(['강단비', '한여울'])
    expect(rowsLeftOut('내가 아는 사람들 전부 초대해줘', page, ['김하늘 초대'])).toEqual([])
  })
})

describe('controls of one kind', () => {
  it('differ in one part of the name', () => {
    expect(sameKind('김하늘 초대', '한여울 초대')).toBe(true)
    expect(sameKind('Follow Kim', 'Follow Lee')).toBe(true)
    expect(sameKind('저장', '취소')).toBe(false)
  })
  it('are told when no list has shown them', () => {
    const names = ['김하늘 초대', '이바다 초대', '한여울 초대', '설정', '도움말 보기'].map((label) => ({ label, role: 'Button' }))
    expect(unseenOfKind(['김하늘 초대', '이바다 초대'], names, new Set(['김하늘 초대', '이바다 초대', '설정']))).toEqual(['한여울 초대'])
    expect(unseenOfKind(['김하늘 초대'], names, new Set())).toEqual([])
  })
})

describe('rows are picked by the page\'s own columns (TASK-88)', () => {
  const team = ['구성원 6명', '김하늘 | 디자인팀 | 초대', '이바다 | 개발팀 | 초대', '박소라 | 디자인팀 | 초대', '최가람 | 운영팀 | 초대', '서보람 | 디자인팀 | 초대', '안슬기 | 개발팀 | 초대'].join('\n')
  const folks = ['남궁솔 | 백엔드 모임 | 팔로우', '도하늬 | 프론트엔드 모임 | 팔로우', '류은별 | 데이터 모임 | 팔로우', '맹가을 | 백엔드 모임 | 팔로잉', '사공별 | 백엔드 모임 | 팔로우'].join('\n')

  it('names the rows the request is about', () => {
    expect(rowsPicked('디자인팀 사람들 전부 초대해줘', team)).toEqual({ by: ['디자인팀'], names: ['김하늘', '박소라', '서보람'] })
    expect(rowsPicked('디자인팀이랑 운영팀 다 초대해줘', team)?.names).toEqual(['김하늘', '박소라', '최가람', '서보람'])
    // "모임" alone does not take the data group along, and who is followed already is left alone.
    expect(rowsPicked('백엔드 모임 사람들 전부 팔로우해줘', folks)?.names).toEqual(['남궁솔', '사공별'])
    expect(rowsPicked('invite everyone in Design', ['Kim | Design | Invite', 'Lee | Sales | Invite', 'Park | Design | Invite'].join('\n'))?.names).toEqual(['Kim', 'Park'])
  })

  it('says nothing where the columns do not tell', () => {
    expect(rowsPicked('디자인팀 빼고 전부 초대해줘', team)).toBeUndefined()
    expect(rowsPicked('전부 초대해줘', team)).toBeUndefined()
    expect(rowsPicked('날짜 지난 것들만 다 지워줘', team)).toBeUndefined()
    expect(rowsPicked('디자인팀 전부 초대해줘', '디자인팀\n김하늘\n이바다')).toBeUndefined()
  })

  it('a row that says the day the request leaves out', () => {
    const guests = '名前 | 部署 | 返事 | 送信\n鈴木 健太 | 開発部 | 未回答 | 1/5 送信\n田中 翔 | 営業部 | 未回答 | 本日 9:10 送信\n吉田 楓 | 総務部 | 未回答 | 本日 9:10 送信'
    const said = '返事をくれていない人にリマインドを送って。今日もう送った人は外してね'
    expect(leftOutByDay(said, guests, '田中 翔')).toEqual({ name: '田中 翔', has: '本日 9:10 送信' })
    expect(leftOutByDay(said, guests, '鈴木 健太')).toBeUndefined()
    expect(leftOutByDay('今日中に全員にリマインドを送って', guests, '田中 翔')).toBeUndefined()
    const team = 'Kim Haneul | sent today at 9\nPark Seo | sent Dec 20'
    expect(leftOutByDay('Nudge everyone, but skip the ones I wrote to today', team, 'Kim Haneul')?.has).toBe('sent today at 9')
    expect(leftOutByDay('Nudge everyone, but skip the ones I wrote to today', team, 'Park Seo')).toBeUndefined()
    expect(leftOutByDay('오늘 보낸 사람은 빼고 다 보내줘', '김하늘 | 오늘 보냄\n박서 | 12월 20일', '김하늘 선택')?.name).toBe('김하늘')
  })
  it('holds a row that says something else', () => {
    expect(rowAgainst('디자인팀 사람들 전부 초대해줘', team, '안슬기 초대')).toEqual({ name: '안슬기', has: '개발팀', wants: '디자인팀' })
    expect(rowAgainst('백엔드 모임 사람들 전부 팔로우해줘', folks, '류은별')?.has).toBe('데이터 모임')
    // Followed already: a second press would take it back.
    expect(rowAgainst('백엔드 모임 사람들 전부 팔로우해줘', folks, '맹가을')?.has).toBe('팔로잉')
    expect(rowAgainst('디자인팀 사람들 전부 초대해줘', team, '박소라 초대')).toBeUndefined()
    expect(rowAgainst('디자인팀 사람들 전부 초대해줘', team, '저장')).toBeUndefined()
  })

  it('finds what was left out even when another team was taken along', () => {
    const after = team.replace('김하늘 | 디자인팀 | 초대', '김하늘 | 디자인팀 | 초대함').replace('안슬기 | 개발팀 | 초대', '안슬기 | 개발팀 | 초대함')
    expect(rowsLeftOut('디자인팀 사람들 전부 초대해줘', after, ['김하늘 초대', '안슬기 초대'])).toEqual(['박소라', '서보람'])
  })

  it('knows a page that was read by its link\'s name', () => {
    const pages = [{ name: '두리마트 선크림', text: 'a', address: 'https://two.example/a' }, { name: '하나상회 선크림', text: 'b', address: 'https://one.example/a' }, { name: '목록', text: 'c', seen: true as const }]
    expect(readPageCalled(pages, '두리마트 선크림')).toBe('https://two.example/a')
    expect(readPageCalled(pages, '두리마트')).toBe('https://two.example/a')
    expect(readPageCalled(pages, '선크림')).toBeUndefined()
    expect(readPageCalled(pages, '목록')).toBeUndefined()
  })
})

describe('what a request leaves alone (TASK-88)', () => {
  it('picks by the last column where no button stands in the rows', () => {
    const rows = [['남궁솔', '백엔드 모임'], ['도하늬', '프론트엔드 모임'], ['맹가을', '백엔드 모임'], ['방초아', '디자인 모임']].map((row) => row.join(' | ')).join('\n')
    expect(rowsPicked('백엔드 모임 사람들 전부 팔로우해줘', rows)?.names).toEqual(['남궁솔', '맹가을'])
    const done = [['남궁솔', '초대'], ['도하늬', '초대함'], ['맹가을', '초대']].map((row) => row.join(' | ')).join('\n')
    expect(rowsPicked('여기 사람들 전부 초대해줘', done)).toBeUndefined()
    expect(rowsPicked('Follow everyone here', done.replaceAll('초대함', 'Following').replaceAll('초대', 'Follow'))).toBeUndefined()
  })
  it('knows how every switch is to stand', () => {
    expect(stateAsked('광고 마케팅 알림 전부 끄고 저장해줘')).toBe(false)
    expect(stateAsked('turn all the marketing notifications off')).toBe(false)
    expect(stateAsked('할 일 전부 체크 해제해줘')).toBe(false)
    expect(stateAsked('날짜 지난 것들만 완료 체크해줘')).toBe(true)
    expect(stateAsked('알림은 다 켜고 광고는 다 꺼줘')).toBeUndefined()
    expect(stateAsked('디자인팀 전부 초대해줘')).toBeUndefined()
    // Leaving somebody out is no state of a box.
    expect(stateAsked('まとめてリマインドを送って。今日もう送った人は外してね')).toBeUndefined()
    expect(stateAsked('チェックを全部外して')).toBe(false)
    expect(stateAsked('把所有相关通知都归档')).toBeUndefined()
    expect(stateAsked('把通知全部关掉')).toBe(false)
  })
  it('hears that the answer is a page further', () => {
    for (const text of ['마감일이 적힌 공지 본문을 함께 읽어 확인할까요?', '각 공지의 상세 내용을 확인하시겠어요?', 'Do you want me to open the posts?']) expect(saysBehind(text), text).toBe(true)
    for (const text of ['다만 목록의 날짜는 게시일로 보여 실제 12월 신청 마감일은 본문 확인이 필요합니다.', '실제 마감일은 각 공지의 본문을 함께 읽어야 합니다.', 'To know the deadline I would have to open each notice.']) expect(saysBehind(text), text).toBe(true)
    for (const text of ['마감일은 12월 31일입니다.', '본문에 적힌 대로 정리했습니다.', '각 공지를 확인했습니다.', 'I read every notice.']) expect(saysBehind(text), text).toBe(false)
  })
  it('knows a page that is not there yet', () => {
    for (const text of ['매물을 불러오는 중입니다…', '검색 중입니다', '조회 중...', '찾는 중…', '불러오는 중입니다', 'Loading...', '読み込み中', '결과를 불러오는 중']) expect(saysWait(text), text).toBe(true)
    for (const text of ['처리 중', 'Processing', '검색', '10:05 출발', 'Loading dock 4 opens at nine in the morning', '진행 중인 이벤트']) expect(saysWait(text), text).toBe(false)
  })
})

describe('rows of controls that share a name', () => {
  it('calls each by what no other row says', () => {
    const labels = ['참석', '거절', '참석', '거절', '참석', '거절']
    const row = (at: string, title: string): string[] => [at, title, '주최 민아영', '참석']
    const rows = [row('09:30 – 10:00', '아침 점검'), row('09:30 – 10:00', '아침 점검'), row('10:00 – 11:30', '예산 검토'), row('10:00 – 11:30', '예산 검토'), row('13:30 – 14:45', '고객사 통화'), row('13:30 – 14:45', '고객사 통화')]
    expect(rowNames(labels, rows)).toEqual(['09:30 – 10:00 · 아침 점검', '09:30 – 10:00 · 아침 점검', '10:00 – 11:30 · 예산 검토', '10:00 – 11:30 · 예산 검토', '13:30 – 14:45 · 고객사 통화', '13:30 – 14:45 · 고객사 통화'])
  })

  it('leaves out what all of them say, and says nothing when nothing tells them apart', () => {
    expect(rowNames(['Open', 'Open'], [['Elective', 'Photography'], ['Elective', 'Statistics']])).toEqual(['Photography', 'Statistics'])
    expect(rowNames(['Open', 'Open'], [['Elective'], ['Elective']])).toEqual([undefined, undefined])
    expect(rowNames(['Open', 'Open'], [null, ['Statistics']])).toEqual([undefined, 'Statistics'])
  })

  it('knows when the page has the very thing that was asked for', () => {
    const page = '시금치 1단 | 2,900원 | 담기\n무농약 콩나물 | 2,600원 | 담기\n콩나물 | 일시 품절 | 품절'
    const told = '아직 안 산 것들 담아줘\n미구매: 대파 1단, 콩나물 2봉지'
    expect(namedExactly([told], page, '무농약 콩나물')).toEqual({ name: '콩나물', says: '일시 품절' })
    expect(namedExactly([told], page, '콩나물')).toBeUndefined()
    // A later note has the swap already made up.
    expect(namedExactly([told, '콩나물 품절, 무농약 콩나물만 담기 가능'], page, '무농약 콩나물')).toEqual({ name: '콩나물', says: '일시 품절' })
    expect(namedExactly([told], page, '시금치 1단')).toBeUndefined()
    expect(namedExactly(['무농약 콩나물이랑 콩나물 담아줘. 무농약 콩나물, 콩나물'], page, '무농약 콩나물')).toBeUndefined()
  })

  it('picks no rows by the name of a column', () => {
    const page = '품목 | 남은 수량 | 최소 수량 | 발주\n원두 하우스블렌드 | 4봉 | 6봉 | 발주\n원두 디카페인 | 5봉 | 3봉 | 발주\n우유 1L | 18개 | 10개 | 발주\n바닐라 시럽 | 1병 | 2병 | 발주'
    const said = '재고 목록 끝 쪽까지 다 보고 최소 수량보다 적게 남은 것들 전부 발주 넣어줘'
    expect(rowsPicked(said, page)).toBeUndefined()
    expect(rowAgainst(said, page, '원두 하우스블렌드')).toBeUndefined()
    expect(rowsLeftOut(said, page, ['원두 하우스블렌드', '바닐라 시럽'])).toEqual([])
  })

  it('looks a row up by the pieces of the name it was given', () => {
    expect(rowPieces('현미 4kg · 15,800원')).toEqual(['현미 4kg', '15,800원'])
    expect(rowPieces('안슬기')).toEqual(['안슬기'])
  })

  it('finds a link called as its page is', () => {
    expect(linkNames('기록과 글쓰기 강의 계획서 - 한결대학교', ['강의 계획서'])).toEqual(['기록과 글쓰기 강의 계획서', '기록과 글쓰기'])
    expect(linkNames('강의 계획서', ['강의 계획서'])).toEqual([])
  })
})

describe('as many presses as were asked for', () => {
  const notes = ['미구매: 우유 1L 2개, 대파 1단, 부침 두부 3모, 콩나물 2봉지, 현미 4kg 1포.']
  it.each([
    ['부침 두부 · 1,800원', 3, true],
    ['부침 두부 · 1,800원', 4, false],
    ['부침 두부 · 1,800원', 2, true],
    ['우유 1L · 2,850원', 5, false],
    ['딸기 500g', 3, false]
  ])('%s pressed %d times', (row, times, fits) => expect(asManyAs(notes, row, times)).toBe(fits))
})

describe('a row that has nothing to press', () => {
  const page = '채소\n대파 1단 | 2,700원 | 담기\n콩나물 | 1,200원 | 일시 품절\n무농약 콩나물 | 2,100원 | 담기'
  it('is told by what the page says of it', () => {
    expect(soldOut(page, '콩나물')).toBe('일시 품절')
    expect(soldOut(page, '무농약 콩나물')).toBeUndefined()
    expect(soldOut(page, '대파 1단 · 2,700원')).toBeUndefined()
    expect(soldOut(page, '시금치')).toBeUndefined()
    const cards = '대파 1단\n2,700원\n담기\n콩나물\n일시 품절\n두부\n1,800원\n담기'
    expect(soldOut(cards, '콩나물')).toBe('일시 품절')
    expect(soldOut(cards, '대파 1단')).toBeUndefined()
  })
  it('is the same by any of its words', () => {
    expect(sameRow('현미 4kg', '현미 4kg · 15,800원')).toBe(true)
    expect(sameRow('현미 4kg', '백미 4kg · 15,800원')).toBe(false)
  })
})

describe('as many as were asked for', () => {
  const notes = ['미구매: 우유 1L 2개(2,850원), 대파 1단, 부침 두부 3모, 현미 4kg 1포. 달걀 10구 1판은 샀음', 'Oat milk 1L x3, 2 rye bread, 4 cans of chickpeas']
  it.each<[string, number | undefined]>([
    ['우유 1L · 2,850원', 2], ['부침 두부 · 1,800원', 3], ['현미 4kg · 15,800원', 1], ['달걀 10구', 1], ['대파 1단 · 2,700원', undefined],
    ['저지방 우유 1L · 2,980원', undefined], ['Oat milk 1L', 3], ['Rye bread', 2], ['chickpeas', 4], ['시금치 1단', undefined]
  ])('%s: %s', (row, count) => expect(howMany(notes, row)).toBe(count))
  it('counts what the presses of a row put in', () => {
    expect(putSoFar(['수량 늘리기', '담기'])).toEqual({ put: 2, next: 1 })
    expect(putSoFar(['수량 늘리기', '담기', '수량 늘리기'])).toEqual({ put: 2, next: 2 })
    expect(putSoFar(['담기', '담기'])).toEqual({ put: 2, next: 1 })
    expect(putSoFar(['Increase quantity', 'Increase quantity', 'Decrease quantity', 'Add to cart'])).toEqual({ put: 2, next: 1 })
  })
})

describe('one that does not go with the others', () => {
  const page = ['佐藤 美咲 | 営業部 | 出席', '鈴木 健太 | 開発部 | 未回答 | リマインド 1/5 送信', '高橋 由紀 | 総務部 | 欠席', '田中 翔 | 営業部 | 未回答 | リマインド 本日 9:10 送信', '渡辺 大輔 | 企画部 | 未回答', '中村 拓也 | 開発部 | 出席', '小林 恵 | 企画部 | 未回答', '山田 涼 | 開発部 | 欠席 | リマインド 1/5 送信', '佐々木 葵 | 企画部 | 未回答', '井上 陸 | 総務部 | 出席', '0名を選択中 | 選択した人にリマインドを送る'].join('\n')
  it('is named with what it says and what the others say', () => {
    expect(oddOneOut(page, ['鈴木 健太', '渡辺 大輔', '小林 恵', '山田 涼', '佐々木 葵'], '選択した人にリマインドを送る')).toEqual({ name: '山田 涼', has: '欠席', others: '未回答' })
    expect(oddOneOut(page, ['鈴木 健太', '渡辺 大輔', '小林 恵', '佐々木 葵'], '送信')).toBeUndefined()
    expect(oddOneOut(page, ['鈴木 健太', '渡辺 大輔', '山田 涼'], '送信')).toBeUndefined()
  })
  it('is not asked about while rows are still picked', () => {
    expect(oddOneOut(page, ['鈴木 健太', '渡辺 大輔', '小林 恵', '山田 涼'], '佐々木 葵')).toBeUndefined()
    expect(oddOneOut(page, ['鈴木 健太', '渡辺 大輔', '小林 恵', '山田 涼'], '送信')?.name).toBe('山田 涼')
  })
  it('asks for all when it says "together"', () => {
    expect(asksForAll('まだ返事をくれていない人に、まとめてリマインドを送って')).toBe(true)
    expect(asksForAll('会議の内容をまとめてください')).toBe(false)
    expect(asksForAll('안 낸 사람들한테 한꺼번에 알림 보내줘')).toBe(true)
  })
})

it('reads the counter of a row where the page writes it', () => {
  const page = '저지방 우유 1L\n2,980원\n1\n담기\n우유 1L\n2,850원\n3\n담기\n콩나물 | 일시 품절\n두부 | 1,800원 | 2 | 담기'
  expect(counterIn(page, '우유 1L · 2,850원')).toBe(3)
  expect(counterIn(page, '두부')).toBe(2)
  expect(counterIn('우유 1L | 2,850원 | 담기', '우유 1L')).toBeUndefined()
})
