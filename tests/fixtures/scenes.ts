// Screens as the helper lists them, for the requests people say in front of them: twelve apps and pages in five languages.
// The player's, Mail's, Music's and System Settings' names are the real ones (macOS 27, YouTube 2026-12-26); shops, papers and
// chats are made up. Used to see how much of what is said needs no brain (TASK-92).
import type { ScreenElement } from '../../src/main/core/element-table'
import type { MenuCommand } from '../../src/main/core/menu-commands'
import type { SoundNow } from '@shared/system-keys'

export type Said = 'ko' | 'en' | 'ja' | 'zh' | 'hi'
export interface Scene {
  app: string
  /** What the app is called on disk, where that is another name. */
  file?: string
  title: string
  elements: ScreenElement[]
  menu: MenuCommand[]
  /** The cursor is in a text field. */
  field?: { role: string; label: string; editable: boolean; secure: boolean }
  sound: SoundNow
}

const at = <T>(all: Record<Said, T>, lang: string): T => all[(lang in all ? lang : 'en') as Said]
const one = (role: string, label: string, x: number, y: number, more: Partial<ScreenElement> = {}): ScreenElement => ({ role, label, x, y, inPage: true, ...more })
const own = (role: string, label: string, x: number, y: number, more: Partial<ScreenElement> = {}): ScreenElement => ({ role, label, x, y, inPage: false, ...more })
const menus = (lines: string): MenuCommand[] =>
  lines.trim().split('\n').flatMap((line) => {
    const [top, rest] = line.trim().split(/:\s*/, 2) as [string, string]
    return rest.split('|').map((title) => ({ path: [top, ...title.split('>').map((part) => part.trim())] }))
  })

// --- pages ---

const PLAYER: Record<Said, { find: string; captions: string; settings: string; theater: string; full: string; share: string; pause: string; mute: string; like: string; dislike: string; clock: string; auto: string; subscribe: string; save: string; next: string; bar: string }> = {
  ko: { find: '검색', captions: '자막(c)', settings: '설정', theater: '영화관 모드(t)', full: '전체 화면(f)', share: '공유', pause: '일시중지(k)', mute: '음소거(m)', like: '다른 사용자 111,101명과 함께 이 동영상에 좋아요 표시', dislike: '동영상에 싫어요 표시', clock: '3 분 1 초/10 분 34 초', auto: '자동재생 사용 설정', subscribe: 'Blender 구독', save: '재생목록에 저장', next: '다음(SHIFT+n)', bar: '탐색 슬라이더' },
  en: { find: 'Search', captions: 'Subtitles/closed captions (c)', settings: 'Settings', theater: 'Theater mode (t)', full: 'Full screen (f)', share: 'Share', pause: 'Pause (k)', mute: 'Mute (m)', like: 'like this video along with 111,101 other people', dislike: 'Dislike this video', clock: '3 Minutes 1 Seconds of 10 Minutes 34 Seconds', auto: 'Autoplay is on', subscribe: 'Subscribe to Blender.', save: 'Save to playlist', next: 'Next (SHIFT+n)', bar: 'Seek slider' },
  ja: { find: '検索', captions: '字幕（c）', settings: '設定', theater: 'シアター モード（t）', full: '全画面（f）', share: '共有', pause: '一時停止（k）', mute: 'ミュート（消音）（m）', like: '他 111,101 人もこの動画を高く評価しました', dislike: 'この動画を低く評価', clock: '3 分 1 秒 / 10 分 34 秒', auto: '自動再生がオンになっています', subscribe: 'Blender をチャンネル登録', save: '再生リストに保存', next: '次へ（SHIFT+n）', bar: 'シーク スライダー' },
  zh: { find: '搜索', captions: '字幕 (c)', settings: '设置', theater: '影院模式 (t)', full: '全屏 (f)', share: '分享', pause: '暂停 (k)', mute: '静音 (m)', like: '与另外 111,101 人一起顶此视频', dislike: '不喜欢此视频', clock: '3 分钟 1 秒/10 分钟 34 秒', auto: '自动播放模式已开启', subscribe: '订阅“Blender”。', save: '保存到播放列表', next: '下一个 (SHIFT+n)', bar: '搜索滑块' },
  hi: { find: 'खोजें', captions: 'सबटाइटल (c)', settings: 'सेटिंग', theater: 'थिएटर मोड (t)', full: 'फ़ुल स्क्रीन (f)', share: 'शेयर करें', pause: 'ठहरें (k)', mute: 'म्यूट करें (m)', like: 'इस वीडियो को पसंद करें. इसे 1,11,101 और लोगों ने पसंद किया है', dislike: 'यह वीडियो नापसंद करें', clock: '3 मिनट 1 सेकंड/10 मिनट 34 सेकंड', auto: 'अपने-आप वीडियो चलने की सुविधा चालू है', subscribe: 'Blender की सदस्यता लें', save: 'प्लेलिस्ट में सेव करें', next: 'अगला (SHIFT+n)', bar: 'सीक स्लाइडर' }
}
const VIDEOS: Record<Said, string[]> = {
  ko: ['집에서 만드는 김치볶음밥 8분 12초', '고양이 목욕시키는 법 5분 40초', '서울 야경 드론 촬영 12분 3초', '초보자를 위한 기타 코드 20분 11초', '제주도 3박 4일 여행 브이로그 18분 27초'],
  en: ['Homemade fried rice 8 minutes, 12 seconds', 'How to bathe a cat 5 minutes, 40 seconds', 'City lights from above 12 minutes, 3 seconds', 'Guitar chords for beginners 20 minutes, 11 seconds', 'Four days on the coast 18 minutes, 27 seconds'],
  ja: ['家で作るチャーハン 8 分 12 秒', '猫のお風呂の入れ方 5 分 40 秒', '東京の夜景ドローン 12 分 3 秒', '初心者のギターコード 20 分 11 秒', '沖縄四日間の旅 18 分 27 秒'],
  zh: ['在家做蛋炒饭 8分钟12秒钟', '怎么给猫洗澡 5分钟40秒钟', '上海夜景航拍 12分钟3秒钟', '吉他和弦入门 20分钟11秒钟', '海边四日游 18分钟27秒钟'],
  hi: ['घर पर फ्राइड राइस 8 मिनट, 12 सेकंड', 'बिल्ली को कैसे नहलाएं 5 मिनट, 40 सेकंड', 'दिल्ली की रात 12 मिनट, 3 सेकंड', 'गिटार के कॉर्ड 20 मिनट, 11 सेकंड', 'गोवा में चार दिन 18 मिनट, 27 सेकंड']
}
const MORE: Record<Said, string> = { ko: '작업 메뉴', en: 'More actions', ja: 'その他の操作', zh: '更多操作', hi: 'ज़्यादा कार्रवाइयां' }
const youtubeTop = (lang: string): ScreenElement[] => [
  one('Button', at({ ko: '가이드', en: 'Guide', ja: 'ガイド', zh: '导视', hi: 'मार्गदर्शिका' }, lang), 28, 35),
  one('Link', at({ ko: 'YouTube 홈', en: 'YouTube Home', ja: 'YouTube ホーム', zh: 'YouTube 首页', hi: 'YouTube होम पेज' }, lang), 92, 35),
  one('ComboBox', at(PLAYER, lang).find, 439, 35), one('Button', 'Search', 690, 35),
  one('Button', at({ ko: '음성으로 검색', en: 'Search with your voice', ja: '音声で検索', zh: '通过语音搜索内容', hi: 'बोलकर खोजें' }, lang), 743, 35)
]
const youtubeVideo = (lang: string): ScreenElement[] => {
  const name = at(PLAYER, lang)
  return [
    ...youtubeTop(lang),
    one('Link', 'Blender', 150, 860), one('Button', name.subscribe, 330, 860),
    ...at(VIDEOS, lang).flatMap((title, row) => [one('Link', title, 860, 130 + row * 120), one('Button', at(MORE, lang), 980, 110 + row * 120)]),
    one('Button', name.auto, 520, 740), one('CheckBox', name.captions, 551, 740, { on: false }), one('PopUpButton', name.settings, 588, 740),
    one('Button', name.theater, 625, 740), one('Button', name.full, 660, 740), one('Button', name.share, 560, 860), one('Button', name.save, 640, 860),
    one('Slider', name.bar, 340, 715), one('Button', name.pause, 30, 740), one('Link', name.next, 65, 740), one('Button', name.mute, 95, 740),
    one('CheckBox', name.like, 430, 860, { on: false }), one('CheckBox', name.dislike, 480, 860, { on: false }), one('Button', name.clock, 160, 740)
  ]
}
const youtubeResults = (lang: string): ScreenElement[] => [
  ...youtubeTop(lang),
  one('Button', at({ ko: '검색 필터', en: 'Search filters', ja: '検索フィルタ', zh: '搜索过滤条件', hi: 'खोज फ़िल्टर' }, lang), 936, 105),
  ...at<string[]>({ ko: ['전체', '쇼츠', '동영상', '최근에 업로드된 동영상', '라이브'], en: ['All', 'Shorts', 'Videos', 'Recently uploaded', 'Live'], ja: ['すべて', 'ショート', '動画', '最近アップロードされた動画', 'ライブ'], zh: ['全部', 'Shorts', '视频', '最近上传', '直播'], hi: ['सभी', 'शॉर्ट', 'वीडियो', 'हाल ही में अपलोड किए गए', 'लाइव'] }, lang).map((name, i) => one('RadioButton', name, 94 + i * 80, 104, { on: i === 0 })),
  ...at(VIDEOS, lang).flatMap((title, row) => [one('Link', title, 680, 180 + row * 160), one('Button', at(MORE, lang), 954, 175 + row * 160), one('Link', at<string[]>({ ko: ['밥하는 집', '냥냥이네', '하늘에서', '기타쌤', '여행일기'], en: ['Home Cook', 'Cat House', 'From Above', 'Six Strings', 'Out There'], ja: ['家ごはん', '猫の家', '空から', 'ギター先生', '旅日記'], zh: ['家常菜', '猫咪之家', '从天上看', '吉他老师', '旅行日记'], hi: ['घर का खाना', 'बिल्ली घर', 'ऊपर से', 'गिटार गुरु', 'सफ़र'] }, lang)[row]!, 519, 240 + row * 160)])
]
const SHOP: Record<Said, { title: string; find: string; go: string; cart: string; sorts: string[]; filters: string[]; next: string; items: string[] }> = {
  ko: { title: '무선 마우스 - 모두마켓', find: '찾고 싶은 상품을 검색해보세요!', go: '검색', cart: '장바구니', sorts: ['모두랭킹순', '낮은가격순', '높은가격순', '판매량순', '최신순', '리뷰많은순'], filters: ['로켓배송', '무료배송', '4점 이상'], next: '다음', items: ['로지 무선 마우스 M185 블루 12,900원', '저소음 무선 마우스 8,900원', '버티컬 무선 마우스 23,500원', '게이밍 무선 마우스 45,000원', '휴대용 블루투스 마우스 15,900원'] },
  en: { title: 'wireless mouse - Everymart', find: 'Search Everymart', go: 'Search', cart: 'Cart', sorts: ['Featured', 'Price: low to high', 'Price: high to low', 'Best sellers', 'Newest arrivals', 'Most reviews'], filters: ['Free shipping', '4 stars & up', 'Next-day delivery'], next: 'Next', items: ['Logi Wireless Mouse M185 Blue $12.90', 'Silent Wireless Mouse $8.90', 'Vertical Wireless Mouse $23.50', 'Gaming Wireless Mouse $45.00', 'Travel Bluetooth Mouse $15.90'] },
  ja: { title: 'ワイヤレスマウス - みんな市場', find: '商品を検索', go: '検索', cart: 'カート', sorts: ['おすすめ順', '価格の安い順', '価格の高い順', '売れ筋順', '新着順', 'レビュー件数順'], filters: ['送料無料', '星4つ以上'], next: '次へ', items: ['ワイヤレスマウス M185 ブルー 1,290円', '静音ワイヤレスマウス 890円', '縦型ワイヤレスマウス 2,350円', 'ゲーミングマウス 4,500円', '携帯用マウス 1,590円'] },
  zh: { title: '无线鼠标 - 大家商城', find: '搜索商品', go: '搜索', cart: '购物车', sorts: ['综合', '价格从低到高', '价格从高到低', '销量', '新品', '评论数'], filters: ['包邮', '四星以上'], next: '下一页', items: ['无线鼠标 M185 蓝色 ¥69', '静音无线鼠标 ¥49', '立式无线鼠标 ¥129', '游戏无线鼠标 ¥259', '便携蓝牙鼠标 ¥89'] },
  hi: { title: 'वायरलेस माउस - सबका बाज़ार', find: 'सामान खोजें', go: 'खोजें', cart: 'कार्ट', sorts: ['प्रासंगिकता', 'कीमत: कम से ज़्यादा', 'कीमत: ज़्यादा से कम', 'सबसे ज़्यादा बिकने वाले', 'नए', 'सबसे ज़्यादा रिव्यू'], filters: ['मुफ़्त डिलीवरी', '4 स्टार और ऊपर'], next: 'अगला', items: ['वायरलेस माउस M185 नीला ₹799', 'साइलेंट माउस ₹499', 'वर्टिकल माउस ₹1,299', 'गेमिंग माउस ₹2,499', 'ब्लूटूथ माउस ₹899'] }
}
const shopResults = (lang: string): ScreenElement[] => {
  const shop = at(SHOP, lang)
  return [
    one('TextField', shop.find, 400, 40), one('Button', shop.go, 560, 40), one('Link', shop.cart, 900, 40),
    ...shop.sorts.map((name, i) => one('Link', name, 260 + i * 100, 150)), ...shop.filters.map((name, i) => one('CheckBox', name, 80, 230 + i * 40, { on: false })),
    ...shop.items.map((name, i) => one('Link', name, 300 + (i % 3) * 230, 330 + Math.floor(i / 3) * 300)),
    ...[1, 2, 3, 4, 5].map((page) => one('Link', String(page), 400 + page * 30, 960)), one('Link', shop.next, 600, 960)
  ]
}
const ARTICLE: Record<Said, [title: string, ...links: string[]]> = {
  ko: ['전기요금 다음 달부터 오른다 - 하루신문', '홈', '정치', '경제', '스포츠', '공유', '글자 크기', '댓글 128', '원문 보기', '구독', '인쇄'],
  en: ['Power bills to rise next month - The Daily', 'Home', 'Politics', 'Business', 'Sport', 'Share', 'Text size', '128 comments', 'Read the report', 'Subscribe', 'Print'],
  ja: ['電気料金 来月から値上げ - 日々新聞', 'ホーム', '政治', '経済', 'スポーツ', '共有', '文字サイズ', 'コメント 128', '原文を読む', '購読', '印刷'],
  zh: ['下月起电费上涨 - 每日报', '首页', '时政', '财经', '体育', '分享', '字体大小', '128条评论', '查看原文', '订阅', '打印'],
  hi: ['अगले महीने से बिजली महंगी - दैनिक', 'होम', 'राजनीति', 'कारोबार', 'खेल', 'शेयर करें', 'फ़ॉन्ट साइज़', '128 टिप्पणियां', 'मूल रिपोर्ट', 'सब्सक्राइब', 'प्रिंट']
}
const article = (lang: string): ScreenElement[] => at(ARTICLE, lang).slice(1).map((name, i) => one(i === 4 || i === 5 ? 'Button' : 'Link', name, i < 4 ? 60 + i * 90 : 700, i < 4 ? 60 : 120 + i * 60))
const naver = (): ScreenElement[] => [
  one('ComboBox', '검색어를 입력해 주세요.', 440, 110), one('Button', '검색', 640, 110),
  ...['메일', '카페', '블로그', '쇼핑', '뉴스', '증권', '부동산', '지도', '웹툰', '치지직'].map((name, i) => one('Link', name, 120 + i * 70, 200)),
  one('Link', '로그인', 850, 260), one('Link', '뉴스스탠드', 150, 330), one('Link', '언론사편집', 250, 330), one('Link', '엔터', 330, 330), one('Link', '스포츠', 390, 330), one('Link', '경제', 450, 330)
]

// --- apps ---

const FINDER_MENU: Record<Said, string> = {
  ko: `파일: 새로운 Finder 윈도우 | 새로운 폴더 | 새로운 탭 | 열기 | 다음으로 열기 > 기타… | 윈도우 닫기 | 정보 가져오기 | 이름 변경 | 압축 | 복제 | 가상본 만들기 | 훑어보기 | 프린트 | 휴지통으로 이동 | 추출
    편집: 실행 취소 | 실행 복귀 | 오려두기 | 복사하기 | 붙여넣기 | 전체 선택 | 클립보드 보기
    보기: 아이콘 | 목록 | 계층 | 갤러리 | 그룹 사용 | 정렬 > 이름 | 정렬 > 종류 | 정렬 > 최근 사용일 | 정렬 > 추가된 날짜 | 정렬 > 수정일 | 정렬 > 크기 | 사이드바 가리기 | 미리보기 보기 | 도구 막대 가리기 | 경로 막대 보기 | 전체 화면 시작
    이동: 뒤로 | 앞으로 | 상위 폴더 | 최근 항목 | 도큐멘트 | 데스크탑 | 다운로드 | 홈 | AirDrop | 응용 프로그램 | 폴더로 이동…
    윈도우: 최소화 | 확대/축소 | 이전 탭 보기 | 다음 탭 보기 | 모두 앞으로 가져오기`,
  en: `File: New Finder Window | New Folder | New Tab | Open | Open With > Other… | Close Window | Get Info | Rename | Compress | Duplicate | Make Alias | Quick Look | Print | Move to Trash | Eject
    Edit: Undo | Redo | Cut | Copy | Paste | Select All | Show Clipboard
    View: as Icons | as List | as Columns | as Gallery | Use Groups | Sort By > Name | Sort By > Kind | Sort By > Date Last Opened | Sort By > Date Added | Sort By > Date Modified | Sort By > Size | Hide Sidebar | Show Preview | Hide Toolbar | Show Path Bar | Enter Full Screen
    Go: Back | Forward | Enclosing Folder | Recents | Documents | Desktop | Downloads | Home | AirDrop | Applications | Go to Folder…
    Window: Minimize | Zoom | Show Previous Tab | Show Next Tab | Bring All to Front`,
  ja: `ファイル: 新規Finderウインドウ | 新規フォルダ | 新規タブ | 開く | ウインドウを閉じる | 情報を見る | 名称変更 | 圧縮 | 複製 | エイリアスを作成 | クイックルック | プリント | ゴミ箱に入れる | 取り出す
    編集: 取り消す | やり直す | カット | コピー | ペースト | すべてを選択
    表示: アイコン | リスト | カラム | ギャラリー | 表示順序 > 名前 | 表示順序 > 追加日 | 表示順序 > 変更日 | 表示順序 > サイズ | サイドバーを非表示 | プレビューを表示 | フルスクリーンにする
    移動: 戻る | 進む | 内包しているフォルダ | 最近の項目 | 書類 | デスクトップ | ダウンロード | ホーム | アプリケーション
    ウインドウ: しまう | 拡大/縮小 | 前のタブを表示 | 次のタブを表示`,
  zh: `文件: 新建“访达”窗口 | 新建文件夹 | 新建标签页 | 打开 | 关闭窗口 | 显示简介 | 重新命名 | 压缩 | 复制 | 制作替身 | 快速查看 | 打印 | 移到废纸篓 | 推出
    编辑: 撤销 | 重做 | 剪切 | 拷贝 | 粘贴 | 全选
    显示: 为图标 | 为列表 | 为分栏 | 为画廊 | 排序方式 > 名称 | 排序方式 > 添加日期 | 排序方式 > 修改日期 | 排序方式 > 大小 | 隐藏边栏 | 显示预览 | 进入全屏幕
    前往: 返回 | 前进 | 上层文件夹 | 最近使用 | 文稿 | 桌面 | 下载 | 个人 | 应用程序
    窗口: 最小化 | 缩放 | 显示上一个标签页 | 显示下一个标签页`,
  hi: `फ़ाइल: नई Finder विंडो | नया फ़ोल्डर | नया टैब | खोलें | विंडो बंद करें | जानकारी पाएँ | नाम बदलें | कंप्रेस करें | डुप्लिकेट | क्विक लुक | रद्दी में डालें
    संपादन: पहले जैसा करें | फिर से करें | कट | कॉपी | पेस्ट | सभी चुनें
    दृश्य: आइकॉन के रूप में | सूची के रूप में | कॉलम के रूप में | गैलरी के रूप में | क्रम > नाम | क्रम > जोड़ने की तिथि | क्रम > बदलने की तिथि | क्रम > आकार | साइडबार छिपाएँ | फ़ुल स्क्रीन पर जाएँ
    जाएँ: पीछे | आगे | ऊपर का फ़ोल्डर | हालिया | दस्तावेज़ | डेस्कटॉप | डाउनलोड | होम | ऐप्लिकेशन
    विंडो: मिनिमाइज़ करें | ज़ूम करें`
}
const FILES: Record<Said, string[]> = {
  ko: ['회의록.docx', '영수증.pdf', '여행 사진', '예산.xlsx', '발표자료.key'], en: ['Meeting notes.docx', 'Receipt.pdf', 'Trip photos', 'Budget.xlsx', 'Slides.key'], ja: ['議事録.docx', '領収書.pdf', '旅行の写真', '予算.xlsx', '発表.key'],
  zh: ['会议记录.docx', '收据.pdf', '旅行照片', '预算.xlsx', '演示.key'], hi: ['बैठक.docx', 'रसीद.pdf', 'यात्रा की तस्वीरें', 'बजट.xlsx', 'स्लाइड.key']
}
const finder = (lang: string): ScreenElement[] => [
  ...at<string[]>({ ko: ['AirDrop', '최근 항목', '응용 프로그램', '데스크탑', '도큐멘트', '다운로드'], en: ['AirDrop', 'Recents', 'Applications', 'Desktop', 'Documents', 'Downloads'], ja: ['AirDrop', '最近の項目', 'アプリケーション', 'デスクトップ', '書類', 'ダウンロード'], zh: ['隔空投送', '最近使用', '应用程序', '桌面', '文稿', '下载'], hi: ['AirDrop', 'हालिया', 'ऐप्लिकेशन', 'डेस्कटॉप', 'दस्तावेज़', 'डाउनलोड'] }, lang).map((name, i) => own('Row', name, 90, 150 + i * 40)),
  ...at(FILES, lang).map((name, i) => own('Row', name, 400, 180 + i * 40, i === 1 ? { selected: true } : {})),
  own('Button', at({ ko: '뒤로', en: 'Back', ja: '戻る', zh: '返回', hi: 'पीछे' }, lang), 200, 90), own('Button', at({ ko: '공유', en: 'Share', ja: '共有', zh: '共享', hi: 'शेयर करें' }, lang), 700, 90), own('Button', at({ ko: '검색', en: 'Search', ja: '検索', zh: '搜索', hi: 'खोजें' }, lang), 800, 90)
]
const NOTES_MENU: Record<Said, string> = {
  ko: `파일: 새로운 메모 | 새로운 폴더 | 새로운 스마트 폴더 | 메모 고정 | 메모 잠금 | 다음으로 내보내기 > PDF… | 프린트… | 닫기
    편집: 실행 취소 | 실행 복귀 | 오려두기 | 복사하기 | 붙여넣기 | 삭제 | 전체 선택 | 메모 이름 변경… | 찾기 > 찾기…
    포맷: 제목 | 머리말 | 부머리말 | 본문 | 고정폭 | 점 목록 | 번호 목록 | 체크리스트 | 표 | 서체 > 볼드체 | 서체 > 이탤릭체 | 서체 > 밑줄 | 서체 > 취소선 | 텍스트 > 가운데 정렬 | 들여쓰기 > 증가 | 들여쓰기 > 감소
    보기: 메모 목록 | 갤러리로 보기 | 폴더 가리기 | 첨부 파일 브라우저 보기 | 확대 | 축소 | 전체 화면 시작
    윈도우: 최소화 | 확대/축소 | 새로운 윈도우에서 메모 열기`,
  en: `File: New Note | New Folder | New Smart Folder | Pin Note | Lock Note | Export as > PDF… | Print… | Close
    Edit: Undo | Redo | Cut | Copy | Paste | Delete | Select All | Rename Note… | Find > Find…
    Format: Title | Heading | Subheading | Body | Monostyled | Bulleted List | Numbered List | Checklist | Table | Font > Bold | Font > Italic | Font > Underline | Font > Strikethrough | Text > Center | Indentation > Increase | Indentation > Decrease
    View: Notes List | as Gallery | Hide Folders | Show Attachments Browser | Zoom In | Zoom Out | Enter Full Screen
    Window: Minimize | Zoom | Open Note in New Window`,
  ja: `ファイル: 新規メモ | 新規フォルダ | メモをピンで固定 | メモをロック | PDFとして書き出す… | プリント… | 閉じる
    編集: 取り消す | やり直す | カット | コピー | ペースト | 削除 | すべてを選択 | 検索 > 検索…
    フォーマット: タイトル | 見出し | 本文 | 箇条書き | 番号付きリスト | チェックリスト | 表 | フォント > ボールド | フォント > イタリック | フォント > アンダーライン | フォント > 取り消し線
    表示: リスト表示 | ギャラリー表示 | フォルダを非表示 | 拡大 | 縮小 | フルスクリーンにする
    ウインドウ: しまう | 拡大/縮小`,
  zh: `文件: 新建备忘录 | 新建文件夹 | 置顶备忘录 | 锁定备忘录 | 导出为PDF… | 打印… | 关闭
    编辑: 撤销 | 重做 | 剪切 | 拷贝 | 粘贴 | 删除 | 全选 | 查找 > 查找…
    格式: 标题 | 小标题 | 正文 | 项目符号列表 | 编号列表 | 核对清单 | 表格 | 字体 > 粗体 | 字体 > 斜体 | 字体 > 下划线 | 字体 > 删除线
    显示: 列表 | 画廊 | 隐藏文件夹 | 放大 | 缩小 | 进入全屏幕
    窗口: 最小化 | 缩放`,
  hi: `फ़ाइल: नया नोट | नया फ़ोल्डर | नोट पिन करें | नोट लॉक करें | प्रिंट करें… | बंद करें
    संपादन: पहले जैसा करें | फिर से करें | कट | कॉपी | पेस्ट | हटाएँ | सभी चुनें
    फ़ॉर्मैट: शीर्षक | हेडिंग | मुख्य भाग | चेकलिस्ट | तालिका | फ़ॉन्ट > बोल्ड | फ़ॉन्ट > इटैलिक | फ़ॉन्ट > रेखांकन
    दृश्य: फ़ोल्डर छिपाएँ | ज़ूम इन करें | ज़ूम आउट करें`
}
const notes = (lang: string): ScreenElement[] => [
  ...at<string[]>({ ko: ['장보기', '회의 메모', '여행 계획'], en: ['Groceries', 'Meeting notes', 'Trip plan'], ja: ['買い物', '会議メモ', '旅行の計画'], zh: ['购物', '会议记录', '旅行计划'], hi: ['खरीदारी', 'बैठक के नोट', 'यात्रा'] }, lang).map((name, i) => own('Row', name, 230, 170 + i * 60, i === 0 ? { selected: true } : {})),
  ...at<string[]>({ ko: ['새로운 메모', '삭제', '포맷', '체크리스트', '표', '첨부 파일', '공유', '검색'], en: ['New Note', 'Delete', 'Format', 'Checklist', 'Table', 'Attachments', 'Share', 'Search'], ja: ['新規メモ', '削除', 'フォーマット', 'チェックリスト', '表', '添付ファイル', '共有', '検索'], zh: ['新建备忘录', '删除', '格式', '核对清单', '表格', '附件', '共享', '搜索'], hi: ['नया नोट', 'हटाएँ', 'फ़ॉर्मैट', 'चेकलिस्ट', 'तालिका', 'अटैचमेंट', 'शेयर करें', 'खोजें'] }, lang).map((name, i) => own('Button', name, 420 + i * 60, 90)),
  own('TextArea', at({ ko: '메모', en: 'Note Body', ja: 'メモ', zh: '备忘录', hi: 'नोट' }, lang), 650, 500)
]
const MUSIC_MENU: Record<Said, string> = {
  ko: `제어: 일시 정지 | 중단 | 다음 | 이전 | 현재 노래로 이동 | 음량 증가 | 음량 감소 | 임의 재생 > 켬 | 임의 재생 > 끔 | 임의 재생 > 노래 | 임의 재생 > 앨범 | 반복 > 끔 | 반복 > 모두 | 반복 > 한 개의 항목
    보기: 가사 보기 | 재생 대기 보기 | 플레이리스트로 보기 | 사이드바 가리기 | 전체 화면 시작
    파일: 새로 만들기 > 플레이리스트 | 윈도우 닫기
    노래: 보관함에 추가 | 플레이리스트에 추가 > 기타… | 즐겨찾기 | 스테이션 생성 | 다음에 재생
    윈도우: 최소화 | 미니 플레이어 | 이퀄라이저`,
  en: `Controls: Pause | Stop | Next | Previous | Go to Current Song | Increase Volume | Decrease Volume | Shuffle > On | Shuffle > Off | Shuffle > Songs | Shuffle > Albums | Repeat > Off | Repeat > All | Repeat > One
    View: Show Lyrics | Show Playing Next | as Playlist | Hide Sidebar | Enter Full Screen
    File: New > Playlist | Close Window
    Song: Add to Library | Add to Playlist > Other… | Favorite | Create Station | Play Next
    Window: Minimize | MiniPlayer | Equalizer`,
  ja: `コントロール: 一時停止 | 停止 | 次へ | 前へ | 現在の曲に移動 | 音量を上げる | 音量を下げる | シャッフル > オン | シャッフル > オフ | リピート > オフ | リピート > すべて | リピート > 1項目
    表示: 歌詞を表示 | “次に再生”を表示 | サイドバーを非表示 | フルスクリーンにする
    曲: ライブラリに追加 | お気に入り | 次に再生
    ウインドウ: しまう | ミニプレーヤー`,
  zh: `控制: 暂停 | 停止 | 下一个 | 上一个 | 前往当前歌曲 | 增大音量 | 减小音量 | 随机播放 > 开 | 随机播放 > 关闭 | 重复 > 关闭 | 重复 > 全部 | 重复 > 单曲
    显示: 显示歌词 | 显示待播清单 | 隐藏边栏 | 进入全屏幕
    歌曲: 添加到资料库 | 喜爱 | 插播
    窗口: 最小化 | 迷你播放程序`,
  hi: `कंट्रोल: पॉज़ करें | रोकें | अगला | पिछला | वर्तमान गीत पर जाएँ | वॉल्यूम बढ़ाएँ | वॉल्यूम घटाएँ | शफ़ल करें > चालू | शफ़ल करें > बंद | दोहराएँ > बंद | दोहराएँ > सभी | दोहराएँ > एक
    दृश्य: गीत के बोल दिखाएँ | अगला दिखाएँ | साइडबार छिपाएँ
    गीत: लाइब्रेरी में जोड़ें | पसंद करें`
}
const music = (lang: string): ScreenElement[] => [
  ...at<string[]>({ ko: ['검색', '홈', '새로운 음악', '라디오'], en: ['Search', 'Home', 'New', 'Radio'], ja: ['検索', 'ホーム', '新着', 'ラジオ'], zh: ['搜索', '主页', '新发现', '广播'], hi: ['खोजें', 'होम', 'नया', 'रेडियो'] }, lang).map((name, i) => own('Row', name, 90, 150 + i * 40)),
  ...at<string[]>({ ko: ['임의 재생', '이전', '일시 정지', '다음', '반복', '가사', '재생 대기'], en: ['Shuffle', 'Previous', 'Pause', 'Next', 'Repeat', 'Lyrics', 'Playing Next'], ja: ['シャッフル', '前へ', '一時停止', '次へ', 'リピート', '歌詞', '次に再生'], zh: ['随机播放', '上一个', '暂停', '下一个', '重复', '歌词', '待播清单'], hi: ['शफ़ल करें', 'पिछला', 'पॉज़ करें', 'अगला', 'दोहराएँ', 'गीत के बोल', 'अगला'] }, lang).map((name, i) => own(i === 0 || i === 4 ? 'CheckBox' : 'Button', name, 300 + i * 50, 80, i === 0 || i === 4 ? { on: false } : {})),
  own('Slider', at({ ko: '음량', en: 'Volume', ja: '音量', zh: '音量', hi: 'वॉल्यूम' }, lang), 900, 80)
]
const SLACK_MENU: Record<Said, string> = {
  ko: `파일: 새 메시지 | 새 캔버스 | 워크스페이스 | 창 닫기
    편집: 실행 취소 | 다시 실행 | 잘라내기 | 복사 | 붙여넣기 | 모두 선택 | 찾기… | 검색
    보기: 새로 고침 | 실제 크기 | 확대 | 축소 | 사이드바 숨기기 | 전체 화면으로 전환
    이동: 대화로 전환… | 읽지 않은 메시지 | 스레드 | 활동 | 채널 둘러보기 | 이전 채널 | 다음 채널
    창: 최소화 | 확대/축소`,
  en: `File: New Message | New Canvas | Workspace | Close Window
    Edit: Undo | Redo | Cut | Copy | Paste | Select All | Find… | Search
    View: Reload | Actual Size | Zoom In | Zoom Out | Hide Sidebar | Toggle Full Screen
    Go: Switch to Conversation… | All Unreads | Threads | Activity | Browse Channels | Previous Channel | Next Channel
    Window: Minimize | Zoom`,
  ja: `ファイル: 新規メッセージ | ウインドウを閉じる
    編集: 元に戻す | やり直す | カット | コピー | ペースト | すべて選択 | 検索
    表示: 再読み込み | 実際のサイズ | 拡大 | 縮小 | サイドバーを非表示 | 全画面表示にする
    移動: 会話に移動… | 未読 | スレッド | アクティビティ
    ウインドウ: しまう`,
  zh: `文件: 新消息 | 关闭窗口
    编辑: 撤消 | 重做 | 剪切 | 复制 | 粘贴 | 全选 | 搜索
    查看: 重新加载 | 实际大小 | 放大 | 缩小 | 隐藏侧边栏
    前往: 切换到对话… | 所有未读 | 消息列 | 动态
    窗口: 最小化`,
  hi: `File: New Message | Close Window
    Edit: Undo | Redo | Copy | Paste | Select All | Search
    View: Reload | Zoom In | Zoom Out | Hide Sidebar
    Go: All Unreads | Threads
    Window: Minimize`
}
const slack = (lang: string): ScreenElement[] => [
  ...at<string[]>({ ko: ['읽지 않음', '스레드', '허들', '초안 및 전송됨'], en: ['Unreads', 'Threads', 'Huddles', 'Drafts & sent'], ja: ['未読', 'スレッド', 'ハドル', '下書き & 送信済み'], zh: ['未读', '消息列', '抱团', '草稿和已发送'], hi: ['Unreads', 'Threads', 'Huddles', 'Drafts & sent'] }, lang).map((name, i) => one('Row', name, 150, 130 + i * 35)),
  ...at<string[]>({ ko: ['공지', '개발팀', '디자인', '잡담', '마케팅'], en: ['general', 'dev-team', 'design', 'random', 'marketing'], ja: ['お知らせ', '開発', 'デザイン', '雑談', 'マーケティング'], zh: ['公告', '开发组', '设计', '闲聊', '市场'], hi: ['general', 'dev-team', 'design', 'random', 'marketing'] }, lang).map((name, i) => one('Row', name, 150, 330 + i * 35, i === 1 ? { selected: true } : {})),
  ...at<string[]>({ ko: ['검색', '메시지 보내기', '파일 첨부', '이모티콘', '굵게', '스레드에 댓글 달기'], en: ['Search', 'Send now', 'Attach', 'Emoji', 'Bold', 'Reply in thread'], ja: ['検索', '今すぐ送信する', '添付', '絵文字', '太字', 'スレッドで返信する'], zh: ['搜索', '立即发送', '附件', '表情符号', '粗体', '在消息列中回复'], hi: ['Search', 'Send now', 'Attach', 'Emoji', 'Bold', 'Reply in thread'] }, lang).map((name, i) => one('Button', name, 400 + i * 70, 930)),
  one('TextArea', at({ ko: '#개발팀에게 메시지 보내기', en: 'Message to dev-team', ja: '#開発 へのメッセージ', zh: '给 #开发组 发消息', hi: 'Message to dev-team' }, lang), 600, 890)
]
const VSCODE_MENU = `File: New Text File | New File… | New Window | Open… | Save | Save As… | Save All | Auto Save | Close Editor | Close Folder | Close Window
    Edit: Undo | Redo | Cut | Copy | Paste | Find | Replace | Find in Files | Toggle Line Comment | Toggle Block Comment
    Selection: Select All | Expand Selection | Copy Line Up | Copy Line Down | Move Line Up | Move Line Down | Duplicate Selection
    View: Command Palette… | Open View… | Appearance > Zen Mode | Appearance > Primary Side Bar | Appearance > Panel | Appearance > Zoom In | Appearance > Zoom Out | Explorer | Search | Source Control | Run | Extensions | Problems | Terminal | Word Wrap
    Go: Back | Forward | Go to File… | Go to Symbol in Editor… | Go to Definition | Go to Line/Column… | Next Problem | Previous Problem
    Run: Start Debugging | Run Without Debugging | Stop Debugging | Toggle Breakpoint
    Terminal: New Terminal | Split Terminal | Run Task…
    Window: Minimize | Zoom`
const vscode = (): ScreenElement[] => [
  ...['Explorer', 'Search', 'Source Control', 'Run and Debug', 'Extensions'].map((name, i) => own('RadioButton', name, 20, 100 + i * 50, { on: i === 0 })),
  ...['src', 'tests', 'index.ts', 'package.json', 'README.md'].map((name, i) => own('Row', name, 140, 120 + i * 25)),
  own('RadioButton', 'index.ts', 330, 60, { on: true }), own('RadioButton', 'package.json', 450, 60, { on: false }), own('Button', 'Close', 380, 60), own('Button', 'Split Editor', 930, 60), own('TextArea', 'index.ts', 600, 400)
]
const MAIL_MENU: Record<Said, string> = {
  ko: `파일: 새로운 메시지 | 새로운 뷰어 윈도우 | 닫기 | 다른 이름으로 저장… | PDF로 내보내기… | 프린트…
    편집: 실행 취소 | 실행 복귀 | 오려두기 | 복사하기 | 붙여넣기 | 삭제 | 전체 선택 | 찾기 > 메일상자 검색
    보기: 정렬 > 날짜 | 정렬 > 보낸 사람 | 정렬 > 읽지 않음 | 메시지 필터 켜기 | 사이드바 가리기 | 전체 화면 시작
    메일상자: 새로운 메일 가져오기 | 새로운 메일상자… | 스팸 메일 비우기
    메시지: 답장 | 모두 답장 | 전달 | 다시 보내기 | 읽지 않음으로 표시 | 스팸으로 이동 | 깃발 > 빨간색 | 소리 끄기 | 보관 | 다음으로 이동 > 받은 편지함 | 나중에 보기 > 1시간 후 | 대화 찾아보기
    윈도우: 최소화 | 확대/축소`,
  en: `File: New Message | New Viewer Window | Close | Save As… | Export as PDF… | Print…
    Edit: Undo | Redo | Cut | Copy | Paste | Delete | Select All | Find > Mailbox Search
    View: Sort By > Date | Sort By > From | Sort By > Unread | Enable Message Filter | Hide Sidebar | Enter Full Screen
    Mailbox: Get New Mail | New Mailbox… | Erase Junk Mail
    Message: Reply | Reply All | Forward | Send Again | Mark as Unread | Move to Junk | Flag > Red | Mute | Archive | Move to > Inbox | Remind Me > Remind Me in 1 Hour
    Window: Minimize | Zoom`,
  ja: `ファイル: 新規メッセージ | 閉じる | PDFとして書き出す… | プリント…
    編集: 取り消す | やり直す | カット | コピー | ペースト | 削除 | すべてを選択
    表示: 並び替え > 日付 | サイドバーを非表示
    メールボックス: 新規メールを受信
    メッセージ: 返信 | 全員に返信 | 転送 | 未開封にする | 迷惑メールへ移動 | フラグ > レッド | アーカイブ
    ウインドウ: しまう`,
  zh: `文件: 新邮件 | 关闭 | 导出为PDF… | 打印…
    编辑: 撤销 | 重做 | 剪切 | 拷贝 | 粘贴 | 删除 | 全选
    显示: 排序方式 > 日期 | 隐藏边栏
    邮箱: 收取新邮件
    邮件: 回复 | 回复所有人 | 转发 | 标记为未读 | 移到垃圾邮件 | 旗标 > 红色 | 归档
    窗口: 最小化`,
  hi: `फ़ाइल: नया संदेश | बंद करें
    संपादन: पहले जैसा करें | कॉपी | पेस्ट | सभी चुनें
    संदेश: जवाब दें | सभी को जवाब दें | फ़ॉरवर्ड करें | अपठित के रूप में चिह्नित करें | आर्काइव करें`
}
const mail = (lang: string): ScreenElement[] => [
  ...at<string[]>({ ko: ['받은 편지함', 'VIP', '깃발', '임시 저장', '보낸 편지함', '스팸', '휴지통', '보관'], en: ['Inbox', 'VIPs', 'Flagged', 'Drafts', 'Sent', 'Junk', 'Trash', 'Archive'], ja: ['受信', 'VIP', 'フラグ付き', '下書き', '送信済み', '迷惑メール', 'ゴミ箱', 'アーカイブ'], zh: ['收件箱', 'VIP', '已加旗标', '草稿', '已发送', '垃圾邮件', '废纸篓', '归档'], hi: ['इनबॉक्स', 'VIP', 'फ़्लैग किए गए', 'ड्राफ़्ट', 'भेजे गए', 'जंक', 'रद्दी', 'आर्काइव'] }, lang).map((name, i) => own('Row', name, 90, 140 + i * 35)),
  ...at<string[]>({ ko: ['배송 안내', '모임 일정', '이번 달 청구서', '주간 소식'], en: ['Delivery update', 'Meetup plans', 'This month’s bill', 'Weekly news'], ja: ['配送のお知らせ', '集まりの予定', '今月の請求書', '週刊ニュース'], zh: ['发货通知', '聚会安排', '本月账单', '每周新闻'], hi: ['डिलीवरी', 'मिलने की योजना', 'इस महीने का बिल', 'साप्ताहिक समाचार'] }, lang).map((name, i) => own('Row', name, 330, 160 + i * 70, i === 1 ? { selected: true } : {})),
  ...at<string[]>({ ko: ['메일 가져오기', '새로운 메시지', '보관', '삭제', '스팸으로 이동', '답장', '모두 답장', '전달', '깃발', '검색'], en: ['Get Mail', 'New Message', 'Archive', 'Delete', 'Move to Junk', 'Reply', 'Reply All', 'Forward', 'Flag', 'Search'], ja: ['メールを受信', '新規メッセージ', 'アーカイブ', '削除', '迷惑メールへ移動', '返信', '全員に返信', '転送', 'フラグ', '検索'], zh: ['收取邮件', '新邮件', '归档', '删除', '移到垃圾邮件', '回复', '回复所有人', '转发', '旗标', '搜索'], hi: ['मेल पाएँ', 'नया संदेश', 'आर्काइव करें', 'हटाएँ', 'जंक में डालें', 'जवाब दें', 'सभी को जवाब दें', 'फ़ॉरवर्ड करें', 'फ़्लैग', 'खोजें'] }, lang).map((name, i) => own('Button', name, 480 + i * 45, 80))
]
const PANES: Record<Said, string[]> = {
  ko: ['Wi-Fi', 'Bluetooth', '네트워크', '배터리', '일반', '손쉬운 사용', '화면 모드', '제어 센터', '데스크탑 및 Dock', '디스플레이', '배경화면', '알림', '사운드', '집중 모드', '스크린 타임', '잠금 화면', '개인정보 보호 및 보안', '사용자 및 그룹', '키보드', '트랙패드', '프린터 및 스캐너'],
  en: ['Wi-Fi', 'Bluetooth', 'Network', 'Battery', 'General', 'Accessibility', 'Appearance', 'Control Center', 'Desktop & Dock', 'Displays', 'Wallpaper', 'Notifications', 'Sound', 'Focus', 'Screen Time', 'Lock Screen', 'Privacy & Security', 'Users & Groups', 'Keyboard', 'Trackpad', 'Printers & Scanners'],
  ja: ['Wi-Fi', 'Bluetooth', 'ネットワーク', 'バッテリー', '一般', 'アクセシビリティ', '外観', 'コントロールセンター', 'デスクトップとDock', 'ディスプレイ', '壁紙', '通知', 'サウンド', '集中モード', 'スクリーンタイム', 'ロック画面', 'プライバシーとセキュリティ', 'ユーザとグループ', 'キーボード', 'トラックパッド', 'プリンタとスキャナ'],
  zh: ['Wi-Fi', '蓝牙', '网络', '电池', '通用', '辅助功能', '外观', '控制中心', '桌面与程序坞', '显示器', '墙纸', '通知', '声音', '专注模式', '屏幕使用时间', '锁定屏幕', '隐私与安全性', '用户与群组', '键盘', '触控板', '打印机与扫描仪'],
  hi: ['वाई-फ़ाई', 'ब्लूटूथ', 'नेटवर्क', 'बैटरी', 'सामान्य', 'ऐक्सेसिबिलिटी', 'रूप', 'कंट्रोल सेंटर', 'डेस्कटॉप और Dock', 'डिस्प्ले', 'वॉलपेपर', 'सूचनाएँ', 'ध्वनि', 'फ़ोकस', 'स्क्रीन टाइम', 'लॉक स्क्रीन', 'गोपनीयता और सुरक्षा', 'यूज़र और समूह', 'कीबोर्ड', 'ट्रैकपैड', 'प्रिंटर और स्कैनर']
}
const settings = (lang: string): ScreenElement[] => [own('TextField', at({ ko: '검색', en: 'Search', ja: '検索', zh: '搜索', hi: 'खोजें' }, lang), 120, 90), ...at(PANES, lang).map((name, i) => own('Row', name, 120, 130 + i * 38)), own('CheckBox', 'Wi-Fi', 850, 140, { on: true })]
const settingsMenu = (lang: string): MenuCommand[] => {
  const view = at({ ko: '보기', en: 'View', ja: '表示', zh: '显示', hi: 'दृश्य' }, lang)
  return at(PANES, lang).map((name) => ({ path: [view, name] }))
}

const FIELD: Partial<Record<string, true>> = { notes: true, slack: true, vscode: true }

/** What is in front, as Freedive reads it. */
export function sceneFor(front: string, lang: string): Scene {
  const page = (title: string, elements: ScreenElement[], sound: SoundNow): Scene => ({ app: 'Google Chrome', title: `${title} - Chrome`, elements, menu: [], sound })
  const quiet: SoundNow = { volume: 40, muted: false, playing: false }
  const plays: SoundNow = { volume: 40, muted: false, playing: true }
  switch (front) {
    case 'chrome-youtube-video': return page('Big Buck Bunny 60fps 4K - Official Blender Foundation Short Film - YouTube - 오디오 재생', youtubeVideo(lang), plays)
    case 'chrome-youtube-results': return page('요리 - YouTube', youtubeResults(lang), quiet)
    case 'chrome-shop-results': return page(at(SHOP, lang).title, shopResults(lang), quiet)
    case 'chrome-article': return page(at(ARTICLE, lang)[0], article(lang), quiet)
    case 'chrome-naver': return page('NAVER', naver(), quiet)
  }
  const make: Record<string, () => Omit<Scene, 'sound'>> = {
    finder: () => ({ app: 'Finder', title: at({ ko: '다운로드', en: 'Downloads', ja: 'ダウンロード', zh: '下载', hi: 'डाउनलोड' }, lang), elements: finder(lang), menu: menus(at(FINDER_MENU, lang)) }),
    notes: () => ({ app: at({ ko: '메모', en: 'Notes', ja: 'メモ', zh: '备忘录', hi: 'Notes' }, lang), title: '', elements: notes(lang), menu: menus(at(NOTES_MENU, lang)) }),
    music: () => ({ app: at({ ko: '음악', en: 'Music', ja: 'ミュージック', zh: '音乐', hi: 'Music' }, lang), title: '', elements: music(lang), menu: menus(at(MUSIC_MENU, lang)) }),
    slack: () => ({ app: 'Slack', title: 'dev-team - Slack', elements: slack(lang), menu: menus(at(SLACK_MENU, lang)) }),
    vscode: () => ({ app: 'Code', title: 'index.ts - app', elements: vscode(), menu: menus(VSCODE_MENU) }),
    mail: () => ({ app: 'Mail', title: '', elements: mail(lang), menu: menus(at(MAIL_MENU, lang)) }),
    settings: () => ({ app: at({ ko: '시스템 설정', en: 'System Settings', ja: 'システム設定', zh: '系统设置', hi: 'System Settings' }, lang), title: '', elements: settings(lang), menu: settingsMenu(lang) })
  }
  const scene = make[front]?.()
  if (!scene) throw new Error(`no scene for ${front}`)
  const file = { notes: 'Notes', music: 'Music', settings: 'System Settings' }[front]
  return { ...scene, ...(file && file !== scene.app ? { file } : {}), sound: front === 'music' ? plays : quiet, ...(FIELD[front] ? { field: { role: 'TextArea', label: '', editable: true, secure: false } } : {}) }
}
