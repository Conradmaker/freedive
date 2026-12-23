/**
 * Everyday words for common controls, across languages: "소리 설정" is the row called "사운드" on a Korean Mac and
 * "Sound" on an English one, "밝은 테마" is "Light". One line per meaning: English | Korean | Japanese | Chinese,
 * variants split by commas. Korean variants are written without spaces and match the start of a word, so "어둡"
 * covers "어둡게". A word may stand in two lines ("forward"): it then means either.
 * Only words that name the same control anywhere belong here. "Security" is not "Safety", "Sign up" is not "Sign in".
 */
const MEANINGS = `
sound, sounds, audio | 사운드, 소리, 음향, 오디오 | サウンド, 音声 | 声音, 聲音, 音频
volume, loudness | 음량, 볼륨, 소리크기 | 音量 | 音量
mute, silence | 음소거, 무음, 소리꺼, 소리끄 | ミュート, 消音 | 静音, 靜音
unmute | 음소거해제, 소리켜 | ミュート解除 | 取消静音
microphone, mic | 마이크 | マイク | 麦克风, 麥克風
camera, webcam | 카메라 | カメラ | 摄像头, 相机, 攝影機
video | 비디오, 동영상, 영상 | ビデオ, 動画 | 视频, 影片
display, monitor | 디스플레이, 모니터 | ディスプレイ | 显示器, 顯示器
brightness | 밝기 | 明るさ | 亮度
white | 화이트, 흰색, 하얀색, 하얀 | ホワイト, 白 | 白色
black | 블랙, 검은색, 검정, 까만 | ブラック, 黒 | 黑色
red | 레드, 빨간, 빨강 | レッド, 赤 | 红色, 紅色
blue | 블루, 파란, 파랑 | ブルー, 青 | 蓝色, 藍色
green | 그린, 초록, 녹색 | グリーン, 緑 | 绿色, 綠色
light, lighter, bright | 라이트, 밝은, 밝게, 환하게, 화이트 | ライト, 明るい, 明るく | 浅色, 淺色, 明亮
dark, darker, night, black | 다크, 어두운, 어둡, 야간, 블랙 | ダーク, 暗い, 暗く | 深色, 暗色, 黑色
appearance, theme, look | 화면모드, 테마, 외관 | 外観, テーマ | 外观, 外觀, 主题
notification, notifications, alerts | 알림 | 通知 | 通知
focus, do not disturb | 집중모드, 방해금지 | 集中モード, おやすみモード | 专注模式, 勿扰
wallpaper, desktop picture, desktop background | 배경화면, 바탕화면사진, 바탕화면그림 | 壁紙 | 墙纸, 桌布, 壁纸
desktop | 데스크탑, 데스크톱, 바탕화면 | デスクトップ | 桌面
dock | dock, 독, 도크 | dock | 程序坞
network | 네트워크, 인터넷연결, 인터넷 | ネットワーク | 网络, 網路
wifi, wi fi, wireless | 와이파이, 무선랜, 무선인터넷 | wifi | 无线局域网, 无线网络
bluetooth | 블루투스 | bluetooth, ブルートゥース | 蓝牙, 藍牙
battery, power | 배터리, 전원 | バッテリー | 电池, 電池
keyboard | 키보드, 자판 | キーボード | 键盘, 鍵盤
mouse | 마우스 | マウス | 鼠标, 滑鼠
trackpad, touchpad | 트랙패드, 터치패드 | トラックパッド | 触控板
printer, printers | 프린터 | プリンタ | 打印机, 印表機
print | 인쇄, 프린트 | 印刷, プリント | 打印, 列印
shortcut, shortcuts, hotkey, keyboard shortcuts | 단축키, 키보드단축키, 바로가기키 | ショートカット | 快捷键, 快速鍵
language | 언어 | 言語 | 语言, 語言
region | 지역 | 地域 | 地区, 地區
accessibility | 손쉬운사용, 접근성 | アクセシビリティ | 辅助功能, 輔助使用
privacy | 개인정보, 프라이버시, 사생활 | プライバシー | 隐私, 隱私權
security | 보안 | セキュリティ | 安全性, 安全
safety | 안전 | 安全 | 安全
touch id, fingerprint | touchid, 지문 | 指紋 | 指纹, 指紋
password, passwords, passcode | 암호, 비밀번호, 패스워드 | パスワード | 密码, 密碼
general | 일반 | 一般 | 通用, 一般
advanced | 고급 | 詳細, 高度 | 高级, 進階
account, accounts | 계정 | アカウント | 账户, 帳號, 账号
profile, my page | 프로필, 마이페이지, 내정보 | プロフィール | 个人资料, 個人檔案
login, log in, sign in, signin | 로그인 | ログイン, サインイン | 登录, 登入
logout, log out, sign out, signout | 로그아웃 | ログアウト, サインアウト | 退出登录, 登出
sign up, signup, register, create account | 회원가입, 가입 | 新規登録, 登録 | 注册, 註冊
lock screen | 잠금화면 | ロック画面 | 锁定屏幕
screen time | 스크린타임, 화면시간, 화면사용시간 | スクリーンタイム | 屏幕使用时间
storage, disk space | 저장공간, 용량 | ストレージ | 存储空间, 儲存空間
update, updates, software update | 업데이트 | アップデート | 更新
default | 기본값, 기본 | デフォルト | 默认, 預設
reset, clear all, restore defaults | 초기화, 재설정, 리셋 | リセット | 重置, 重設
memory, memories | 메모리, 기억 | メモリ, 記憶 | 记忆, 記憶
speed, pace, pacing | 속도 | 速度 | 速度
fast, faster, fastest, quick | 빠른, 빠르게, 빨리 | 速い, 速く, 高速 | 快速, 快
slow, slower, slowest | 느린, 느리게, 천천히 | 遅い, 遅く | 慢速, 慢
balanced | 균형, 보통 | バランス | 平衡
motion, animation, animations | 움직임, 모션, 애니메이션, 동작효과 | 動き, モーション, アニメーション | 动态效果, 动画
reduce, less, lower, decrease | 줄이, 줄여, 감소 | 減らす, 減らして | 减少, 減少
increase, more | 늘리, 늘려, 키우, 키워 | 増やす, 増やして | 增加
bigger, larger, large, big | 크게, 큰, 큼 | 大きく, 大きい, 大 | 大
smaller, small | 작게, 작은, 작음 | 小さく, 小さい, 小 | 小
medium | 중간 | 中 | 中
size | 크기, 사이즈 | サイズ | 大小, 尺寸
text, font | 글자, 텍스트, 글씨, 폰트, 글꼴 | 文字, フォント, テキスト | 文字, 字体
color, colour, colors | 색상, 색깔, 색, 컬러 | 色, カラー | 颜色, 顏色
background | 배경 | 背景 | 背景
position, location | 위치 | 位置 | 位置
automatic, automatically, auto | 자동 | 自動, 自动 | 自动, 自動
hide | 가리, 숨기, 숨겨, 숨김 | 隠す, 隠して, 非表示 | 隐藏, 隱藏
minimize, minimise | 최소화 | 最小化 | 最小化
full screen, fullscreen | 전체화면, 풀스크린, 꽉찬화면 | フルスクリーン, 全画面 | 全屏, 全螢幕
theater mode, theatre mode, cinema mode, wide screen | 영화관모드, 극장모드 | シアターモード | 影院模式, 劇院模式
split view, split screen | 화면분할, 분할화면 | 分割表示 | 分屏
zoom in, enlarge, magnify | 확대 | 拡大 | 放大
zoom out | 축소 | 縮小 | 缩小, 縮小
window, windows | 윈도우, 창 | ウインドウ, ウィンドウ | 窗口, 視窗
icon, icons | 아이콘 | アイコン | 图标, 圖示
back, go back, previous page, previous screen, last page, last screen | 뒤로, 이전화면, 이전페이지, 전페이지, 전화면, 되돌아 | 戻る, 前のページ, 前の画面 | 返回, 后退, 上一页
forward, next page | 앞으로, 다음페이지, 다음화면 | 進む, 次のページ | 前进, 下一页
forward, pass on | 전달 | 転送 | 转发, 轉寄
previous, prev, earlier | 이전, 지난 | 前, 前へ | 上一个, 上一個
next, skip | 다음, 넘기 | 次, 次へ | 下一个, 下一個
first | 처음, 첫 | 最初 | 第一
last | 마지막 | 最後 | 最后, 最後
up, upper | 위로, 상위 | 上へ | 向上
down | 아래로, 하위 | 下へ | 向下
home, home page, main page | 홈, 첫화면, 메인화면, 처음화면 | ホーム | 首页, 主页, 首頁
refresh, reload | 새로고침, 다시불러 | 更新, 再読み込み | 刷新, 重新載入
search, find | 검색, 찾기 | 検索 | 搜索, 搜尋
filter, filters | 필터 | フィルタ, 絞り込み | 筛选, 篩選
sort, sort by | 정렬 | 並べ替え | 排序
deleted, recently deleted | 삭제된, 지운, 최근삭제된 | 最近削除した | 最近删除, 最近刪除
quantity, amount | 수량, 개수 | 数量 | 数量, 數量
new | 새, 새로운, 신규 | 新規, 新しい | 新建, 新增, 新
add, insert | 추가, 넣, 삽입 | 追加, 挿入 | 添加, 新增, 插入
edit, modify | 편집, 수정 | 編集 | 编辑, 編輯
undo | 실행취소, 되돌리 | 取り消す, 元に戻す | 撤销, 復原
redo | 다시실행 | やり直す | 重做
save, saved | 저장 | 保存 | 保存, 儲存
save as | 다른이름으로저장, 별도저장 | 別名で保存 | 另存为, 另存新檔
check for updates, check for update | 업데이트확인, 업데이트있는지확인 | アップデートを確認 | 检查更新
extension, extensions, add on, add ons | 확장프로그램, 확장기능, 확장 | 拡張機能 | 扩展, 擴充功能
number, numbers | 번호 | 番号 | 编号, 編號
cancel | 취소 | キャンセル | 取消
close | 닫기, 닫아 | 閉じる, 閉じて | 关闭, 關閉
confirm, ok, okay | 확인 | 確認 | 确定, 確定
apply | 적용 | 適用 | 应用, 套用
continue, proceed | 계속 | 続ける, 続行 | 继续, 繼續
help, support, customer service | 도움말, 고객센터, 고객지원, 문의 | ヘルプ | 帮助, 說明
info, information, details, detail | 정보, 상세, 자세히 | 情報, 詳細 | 信息, 详情, 資訊
share | 공유 | 共有 | 分享, 共享
download, downloads | 다운로드, 내려받기, 다운받 | ダウンロード | 下载, 下載項目
upload | 업로드, 올리기 | アップロード | 上传, 上傳
import | 가져오기, 불러오기 | 読み込む, インポート | 导入, 匯入
export | 내보내기, 내보내 | 書き出す, エクスポート | 导出, 匯出
bold | 굵게, 굵은, 볼드체, 볼드 | 太字, ボールド | 粗体, 粗體
italic, italics | 기울임, 기울여, 이탤릭체, 이탤릭 | 斜体, イタリック | 斜体, 斜體
underline | 밑줄 | 下線, アンダーライン | 下划线, 底線
strikethrough | 취소선 | 取り消し線 | 删除线, 刪除線
align center, center align, centre, center | 가운데정렬, 가운데맞춤, 중앙정렬, 중앙맞춤, 가운데 | 中央揃え, 中央 | 居中, 置中
align left, left align | 왼쪽정렬, 왼쪽맞춤 | 左揃え | 左对齐, 靠左對齊
align right, right align | 오른쪽정렬, 오른쪽맞춤 | 右揃え | 右对齐, 靠右對齊
bulleted list, bullet list, bullets | 구분점목록, 글머리기호, 불릿 | 箇条書き | 项目符号列表, 項目符號
numbered list | 번호목록, 번호매기기목록, 번호매기기 | 番号付きリスト | 编号列表, 編號列表
checklist, to do list | 체크리스트, 할일목록 | チェックリスト | 核对清单, 檢查表
table | 표 | 表, テーブル | 表格
link, hyperlink | 링크 | リンク | 链接, 連結
slideshow, slide show | 슬라이드쇼 | スライドショー | 幻灯片放映, 幻燈片秀
highlight | 하이라이트, 형광펜, 강조표시 | ハイライト | 高亮, 螢光標示
lock | 잠금, 잠가, 잠그 | ロック | 锁定, 鎖定
pin | 고정 | ピン, 固定 | 置顶, 釘選
actual size, real size, original size | 실제크기, 원래크기 | 実際のサイズ | 实际大小, 實際大小
connect | 연결 | 接続 | 连接, 連線
server | 서버 | サーバ | 服务器, 伺服器
enclosing folder, parent folder, up a folder | 상위폴더, 윗폴더 | 上の階層 | 上层文件夹, 上層檔案夾
sidebar, side bar | 사이드바, 옆줄 | サイドバー | 边栏, 側邊欄
toolbar, tool bar | 도구막대, 툴바, 도구모음 | ツールバー | 工具栏, 工具列
status bar | 상태막대, 상태표시줄, 상태바 | ステータスバー | 状态栏, 狀態列
path bar | 경로막대, 경로바 | パスバー | 路径栏, 路徑列
attach, attachment, attachments, attached file | 첨부 | 添付 | 附件
rename, change name | 이름변경, 이름바꾸, 이름바꿔, 이름바꿀, 이름을바꿔, 이름좀바꿔 | 名前を変更 | 重命名
duplicate | 복제 | 複製 | 复制, 複製
trash, bin, recycle bin | 휴지통 | ゴミ箱 | 废纸篓, 垃圾桶
folder, folders | 폴더 | フォルダ | 文件夹, 資料夾
file, files | 파일 | ファイル | 文件, 檔案
document, documents, docs | 문서, 도큐먼트 | 書類, ドキュメント | 文稿, 文件
application, applications, apps, app | 응용프로그램, 앱, 애플리케이션 | アプリケーション, アプリ | 应用程序, 應用程式
picture, pictures, photo, photos, image, images | 사진, 그림, 이미지 | 写真, ピクチャ, 画像 | 照片, 图片, 圖片
album, albums | 앨범 | アルバム | 相册, 相簿, 专辑
movie, movies, film | 영화 | ムービー, 映画 | 影片, 电影
music | 음악, 뮤직 | ミュージック, 音楽 | 音乐, 音樂
recent, recents, recently, lately | 최근 | 最近 | 最近
favorite, favorites, favourites, starred, bookmarked | 즐겨찾기, 즐겨찾는, 별표 | お気に入り, スター付き | 收藏, 喜好項目
bookmark, bookmarks | 북마크, 책갈피 | ブックマーク | 书签, 書籤
like, heart, thumbs up | 좋아요, 하트 | いいね, 高評価 | 赞, 喜欢, 讚
dislike, thumbs down | 싫어요 | 低評価 | 踩, 不喜歡
subscribe | 구독 | 登録, チャンネル登録 | 订阅, 訂閱
comment, comments | 댓글, 코멘트 | コメント | 评论, 留言
follow | 팔로우 | フォロー | 关注, 追蹤
star | 별표, 스타 | スター | 星标
play, start playing | 재생, 틀어 | 再生 | 播放
pause | 일시정지, 멈춤 | 一時停止 | 暂停, 暫停
stop | 정지, 중지 | 停止 | 停止
record, start recording, recording | 녹화, 녹음, 기록 | 録画, 録音, 記録 | 录制, 錄製
shuffle, random order | 임의재생, 셔플, 섞어, 무작위 | シャッフル | 随机播放, 隨機播放
repeat, loop | 반복 | リピート | 重复, 重複
lyrics | 가사 | 歌詞 | 歌词, 歌詞
queue, up next, playing next, play next | 대기목록, 재생목록대기, 다음에재생 | 次に再生 | 待播清单, 播放队列
playlist, playlists | 재생목록, 플레이리스트 | プレイリスト | 播放列表, 播放清單
song, songs, track, tracks | 노래, 곡 | 曲 | 歌曲
artist, artists, singer | 아티스트, 가수 | アーティスト | 艺人, 藝人
radio | 라디오 | ラジオ | 广播, 廣播
podcast, podcasts | 팟캐스트 | ポッドキャスト | 播客
caption, captions, subtitle, subtitles, cc | 자막 | 字幕 | 字幕
transcript | 스크립트, 대본, 녹취 | 文字起こし | 文字记录
autoplay | 자동재생 | 自動再生 | 自动播放
history | 기록, 방문기록, 시청기록, 히스토리 | 履歴 | 历史记录, 歷史記錄
inbox | 받은편지함, 받은메일함, 수신함 | 受信, 受信トレイ | 收件箱, 收件匣
sent, sent mail, outbox | 보낸편지함, 보낸메일함, 보낸메일, 발신함 | 送信済み | 已发送, 寄件備份
draft, drafts | 임시보관함, 임시보관, 초안, 임시저장 | 下書き | 草稿
junk, spam | 스팸, 정크, 광고메일 | 迷惑メール | 垃圾邮件, 垃圾郵件
archive | 보관함, 보관, 아카이브 | アーカイブ | 归档, 封存
mail, email, emails, e mail | 메일, 이메일, 편지 | メール | 邮件, 郵件
message, messages | 메시지, 쪽지 | メッセージ | 信息, 訊息, 消息
chat, chats | 채팅, 대화, 채팅방 | チャット, トーク | 聊天
new message, new mail, new email, compose, write a mail, write an email | 새메일, 새메시지, 메일쓰기, 편지쓰기, 새메일쓰기 | 新規メッセージ, 新規メール | 新邮件, 新郵件, 写邮件
reply all, reply to all, reply to everyone | 전체답장, 전체회신, 모두에게답장 | 全員に返信 | 全部回复, 全部回覆
reply, respond, answer | 답장, 회신, 답글 | 返信 | 回复, 回覆
all, everyone, everything | 전체, 모두, 전부 | すべて, 全員, 全部 | 全部, 所有
unread, mark as unread | 안읽음, 읽지않음, 안읽은, 읽지않은, 읽지않음표시, 안읽음표시 | 未読 | 未读, 未讀
read, mark as read | 읽음, 읽음표시 | 既読 | 已读, 已讀
flag, flagged | 깃발, 플래그 | フラグ | 旗标, 旗標
contact, contacts, address book, friends | 연락처, 주소록 | 連絡先 | 通讯录, 聯絡人
friend, friends | 친구 | 友だち | 好友, 朋友
call, phone call, calls | 통화, 전화 | 通話, 電話 | 通话, 電話
voice call, call | 음성통화, 보이스톡, 통화 | 音声通話 | 语音通话, 語音通話
video call, facetime | 영상통화, 화상통화, 페이스톡 | ビデオ通話 | 视频通话, 視訊通話
participants, people, attendees | 참가자, 참석자 | 参加者 | 参与者, 參與者
calendar | 캘린더, 달력 | カレンダー | 日历, 行事曆
event, appointment, events | 일정, 약속, 이벤트 | 予定, イベント | 日程, 事件
reminder, reminders | 미리알림, 리마인더 | リマインダー | 提醒事项, 提醒事項
note, notes, memo | 메모, 노트 | メモ, ノート | 备忘录, 備忘錄
today | 오늘 | 今日 | 今天
day, daily | 일간, 하루, 일별 | 日 | 日
week, weekly | 주간, 주별, 한주, 일주일 | 週 | 周, 週
month, monthly | 월간, 월별, 한달 | 月 | 月
year, yearly | 연간, 연도, 일년, 년도 | 年 | 年
holiday, holidays | 공휴일, 휴일 | 祝日, 休日 | 节假日, 假日
birthday, birthdays | 생일 | 誕生日 | 生日
work, office | 직장, 업무, 회사 | 仕事 | 工作
cart, shopping cart, basket, bag | 장바구니, 카트 | カート | 购物车, 購物車
order, orders, order history, purchases | 주문내역, 주문목록, 주문, 구매내역 | 注文履歴 | 订单, 訂單
wishlist, wish list, saved items | 위시리스트, 찜, 찜한상품, 관심상품 | ほしい物リスト | 心愿单, 願望清單
coupon, coupons | 쿠폰 | クーポン | 优惠券, 優惠券
review, reviews | 리뷰, 후기, 상품평 | レビュー | 评价, 評論
shipping, delivery | 배송 | 配送 | 配送, 运送
price | 가격 | 価格 | 价格, 價格
low to high, lowest price, cheapest first, cheapest, price low to high | 낮은가격순, 낮은가격, 싼순, 저렴한순, 최저가순 | 価格の安い順, 安い順 | 价格从低到高
high to low, highest price, most expensive first, price high to low | 높은가격순, 높은가격, 비싼순 | 価格の高い順, 高い順 | 价格从高到低
newest, latest, newest first, latest first | 최신순, 신상품순, 최신 | 新しい順, 最新 | 最新
popular, most popular, trending | 인기순, 인기 | 人気, 人気順 | 热门, 熱門
category, categories | 카테고리, 분류 | カテゴリ | 分类, 分類
transfer | 이체 | 振込 | 转账, 轉帳
balance | 잔액 | 残高 | 余额, 餘額
transactions, transaction history, statement | 거래내역, 입출금내역 | 取引明細 | 交易明细
card, cards | 카드 | カード | 卡片
map, maps | 지도 | 地図, マップ | 地图, 地圖
directions, route, navigate | 길찾기, 경로 | 経路 | 路线, 路線
satellite | 위성 | 航空写真 | 卫星, 衛星
traffic | 교통정보, 교통상황, 교통 | 交通状況 | 路况, 路況
transit, public transit, public transport | 대중교통 | 公共交通 | 公共交通
walk, walking, on foot, walking directions | 도보, 걸어서 | 徒歩 | 步行
drive, driving, car, driving directions | 자동차, 운전, 차로 | 車 | 驾车, 開車
current location, my location, where i am | 현위치, 현재위치, 내위치 | 現在地 | 我的位置, 目前位置
list | 목록, 리스트 | リスト, 一覧 | 列表, 清單
grid | 격자, 그리드, 바둑판 | グリッド | 网格, 格狀
column, columns | 컬럼, 계층, 열로 | カラム | 分栏, 直欄
gallery | 갤러리 | ギャラリー | 画廊, 圖庫
group, groups | 그룹 | グループ | 群组, 群組
user, users | 사용자, 유저 | ユーザ | 用户, 使用者
team, members, teammates | 팀, 멤버, 구성원 | チーム, メンバー | 团队, 團隊, 成员
project, projects | 프로젝트 | プロジェクト | 项目, 專案
issue, issues, bug, bugs | 이슈, 버그 | 課題 | 问题, 議題
pull request, pull requests, prs, pr | 풀리퀘스트, 풀리퀘 | プルリクエスト | 拉取请求
release, releases | 릴리스, 릴리즈 | リリース | 发行版
license, licence | 라이선스, 라이센스 | ライセンス | 许可证, 授權
readme | 리드미 | readme | 自述文件
code, source code, source | 코드, 소스 | コード | 代码, 程式碼
billing, payment, payments | 결제, 청구, 요금 | 請求, お支払い | 账单, 帳單, 付款
invoice, bill | 청구서, 고지서, 인보이스 | 請求書 | 发票, 發票
receipt | 영수증 | 領収書, レシート | 收据, 收據
contract, agreement | 계약서 | 契約書 | 合同, 合約
plan, subscription, plans | 요금제, 구독, 플랜 | プラン | 套餐, 方案
crop | 자르기, 잘라내기 | トリミング, 切り抜き | 裁剪, 裁切
rotate, turn sideways | 회전, 돌리 | 回転 | 旋转, 旋轉
draw, markup, pen | 그리기, 마크업, 펜 | マークアップ | 标记, 標示
screenshot, screen capture, capture | 스크린샷, 화면캡처, 캡처 | スクリーンショット | 截屏, 截圖
raise hand | 손들기, 손들 | 挙手 | 举手, 舉手
share screen, screen share, screen sharing, present | 화면공유 | 画面共有, 画面を共有 | 共享屏幕, 螢幕分享
leave, hang up, end call | 나가기, 나가, 퇴장, 통화종료, 끊어, 끊기 | 退出 | 离开, 離開
time zone | 시간대 | タイムゾーン | 时区, 時區
date | 날짜 | 日付 | 日期
time, clock | 시간, 시계 | 時刻, 時計 | 时间, 時間
left | 왼쪽, 좌측 | 左 | 左
right | 오른쪽, 우측 | 右 | 右
weather | 날씨 | 天気 | 天气, 天氣
voice, speech | 음성, 목소리, 말하기 | 音声, 声 | 语音, 語音
`

type Meaning = number

const HANGUL = /\p{Script=Hangul}/u
const HAN_KANA = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u

/** ASCII phrases ("do not disturb") by their words, and the CJK ones by their letters. */
const phrases = new Map<string, Set<Meaning>>()
const letters = new Map<string, Set<Meaning>>()
let longestLetters = 1

const stem = (word: string): string => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word)

function learn(table: Map<string, Set<Meaning>>, key: string, meaning: Meaning): void {
  const known = table.get(key)
  if (known) known.add(meaning)
  else table.set(key, new Set([meaning]))
}

MEANINGS.trim()
  .split('\n')
  .forEach((line, meaning) => {
    for (const variant of line.split(/[|,]/).map((v) => v.trim().toLowerCase()).filter(Boolean)) {
      if (HANGUL.test(variant) || HAN_KANA.test(variant)) {
        letters.set(variant, letters.get(variant) ?? new Set())
        learn(letters, variant, meaning)
        longestLetters = Math.max(longestLetters, [...variant].length)
      } else learn(phrases, variant.split(/\s+/).map(stem).join(' '), meaning)
    }
  })

/** Words that only describe ("theme", "효과"): they may be left over when the rest of the request fits. */
const DESCRIBES = /^(?:theme|look|appearance|effect|effects|style|테마|효과|스타일|외관|テーマ|効果|主题|效果)$/

/** One thing said or shown: a known meaning (or two), or a word kept as it is. */
export interface Unit {
  word: string
  means?: ReadonlySet<Meaning>
  /** It only describes the rest ("theme" in "the dark theme"). */
  describes?: true
}

// What a request says around the name: the verb, politeness, "please", and kinds of thing ("button", "설정").
const ASCII_FILLER = new Set(
  ('the a an my your this that please to into of at for with from it its can could would you now just hey and then me us in on ' +
    'click tap press hit open go select choose pick switch set change make turn toggle enable disable check uncheck activate deactivate use jump show want need ' +
    'off button link tab menu item option setting settings section page screen window panel pane field box view mode one thing')
    .split(' ')
    .map(stem)
)
const KOREAN_FILLER = [
  '눌러', '누르', '클릭', '열어', '열기', '열', '들어가', '이동', '가줘', '가자', '가', '보여', '선택', '골라', '체크', '토글', '전환', '바꿔', '바꾸', '바꿀', '변경', '탭해',
  '켜기', '켜줘', '켜주', '켜줄', '켜', '끄기', '꺼줘', '꺼주', '꺼줄', '꺼', '끄', '해제', '해주세요', '해줘', '하는', '하기', '해', '주세요', '줘요', '줘', '줄래', '좀', '여기서', '여기', '화면에서', '화면', '버튼', '메뉴', '탭', '항목',
  '스위치', '체크박스', '설정', '페이지', '창', '모드', '보기로', '보기', '기와', '기', '으로', '로', '에서', '에게', '에', '을', '를', '은', '는', '이', '의', '도', '와', '과', '랑', '및', '데', '거', '것', '게', '걸로', '하나', '만', '지게', '걸어줘',
  '한', '된', '인', '쓰기', '내', '제일', '가장', '순서', '순', '그', '저'
].sort((a, b) => b.length - a.length)
const OTHER_FILLER = [
  '開いて', '開く', '押して', 'クリック', 'して', 'ください', 'オンに', 'オフに', '切り替え', '選択', 'ボタン', 'メニュー', 'タブ', '設定', 'モード', '画面', 'ページ', 'を', 'に', 'の', 'で', 'は', 'が', 'と',
  '请', '請', '打开', '打開', '点击', '點擊', '点一下', '點一下', '切换到', '切換到', '切换', '开启', '開啟', '设置', '設置', '按钮', '按鈕', '菜单', '選單', '页面', '頁面', '模式', '的', '一下', '把', '到'
].sort((a, b) => b.length - a.length)

/** The meanings in a run of Korean, Japanese or Chinese letters, longest name first; what is left stays a word. */
function readLetters(run: string, out: Unit[]): void {
  const filler = HANGUL.test(run) ? KOREAN_FILLER : OTHER_FILLER
  const chars = [...run]
  let unknown = ''
  const flush = (): void => {
    if (unknown) out.push({ word: unknown })
    unknown = ''
  }
  for (let i = 0; i < chars.length; ) {
    let taken = 0
    // Inside an unknown Korean word a match is chance ("독" in "구독자").
    if (!unknown || !HANGUL.test(run)) {
      for (let size = Math.min(longestLetters, chars.length - i); size > 0 && taken === 0; size--) {
        const piece = chars.slice(i, i + size).join('')
        const means = letters.get(piece)
        if (means) {
          flush()
          out.push({ word: piece, means })
          taken = size
        } else if (filler.includes(piece) && (size > 1 || i > 0 || !HANGUL.test(run))) {
          // One syllable is an ending only after something: "나가줘" (leave) is not "가줘" (go).
          flush()
          taken = size
        }
      }
    }
    if (taken === 0) {
      unknown += chars[i]
      taken = 1
    }
    i += taken
  }
  flush()
}

/** `text` as meanings and words, fillers dropped: "소리 설정 열어줘" → [sound], "Keep focus in Freedive" → [keep, focus, freedive]. */
export function units(text: string): Unit[] {
  const clean = text.normalize('NFC').toLowerCase().replace(/[‐-―]/g, '-').replace(/[^\p{L}\p{N}\s]+/gu, ' ')
  const out: Unit[] = []
  const words = clean.split(/\s+/).flatMap((w) => w.match(/[a-z0-9]+|[^a-z0-9]+/g) ?? [])
  for (let i = 0; i < words.length; ) {
    const word = words[i]!
    if (/^[a-z0-9]/.test(word)) {
      let size = Math.min(5, words.length - i)
      for (; size > 0; size--) {
        const part = words.slice(i, i + size)
        const means = part.every((w) => /^[a-z0-9]/.test(w)) ? phrases.get(part.map(stem).join(' ')) : undefined
        if (!means) continue
        out.push({ word: part.join(' '), means })
        break
      }
      if (size === 0) {
        if (!ASCII_FILLER.has(stem(word))) out.push({ word: stem(word) })
        size = 1
      }
      i += size
      continue
    }
    // "방해 금지", "이전 화면": a name said in two or three words is read as one.
    let joined = 0
    for (let size = Math.min(3, words.length - i); size > 1 && joined === 0; size--) {
      const part = words.slice(i, i + size)
      if (part.some((w) => /^[a-z0-9]/.test(w))) continue
      const run = part.join('')
      const head = part.slice(0, -1).join('').length
      for (let end = run.length; end > head; end--) {
        const means = letters.get(run.slice(0, end))
        if (!means) continue
        out.push({ word: run.slice(0, end), means })
        const rest: Unit[] = []
        if (end < run.length) readLetters(run.slice(end), rest)
        out.push(...rest)
        joined = size
        break
      }
    }
    if (joined > 0) {
      i += joined
      continue
    }
    // A word that is only a filler ("및", "데") says nothing by itself.
    if (!KOREAN_FILLER.includes(word)) readLetters(word, out)
    i += 1
  }
  return out.map((unit) => (DESCRIBES.test(unit.word) ? { ...unit, describes: true } : unit))
}

/** The same thing by meaning, or the same word. */
export function sameUnit(a: Unit, b: Unit): boolean {
  if (a.word === b.word) return true
  if (!a.means || !b.means) return false
  for (const meaning of a.means) if (b.means.has(meaning)) return true
  return false
}
