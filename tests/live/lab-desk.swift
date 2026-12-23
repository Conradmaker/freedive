// Long requests over two apps of our own (compiled together with lab-window.swift): a small mail app with a second app beside it.
//   bill-mail + bill-books      book the bill that came by mail, then put that mail away
//   meet-mail + meet-calendar   of the times proposed by mail take the free one, enter it, and answer with it
//   orders-mail + orders-list   change four orders as a mail says; unsaved changes are asked about
// Both processes make up the same story from the same seed. What matters stands in the text of a mail or in a drawing, not in names of controls.
import AppKit

struct Letter { var from: String, subject: String, body: String }

struct Story {
  var letters: [Letter] = [], about = 0
  // bill
  var vendor = "", number = "", amount = 0, due = "", sort = ""
  // meet
  var person = "", free = (day: 0, hour: 0), busy: [(day: Int, hour: Int, name: String)] = []
  // orders
  var orders: [Order] = [], wanted: [Order] = []

  struct Order: Equatable { var number: String, item: String, state: String, count: Int }
  static let vendors = ["하버 포장", "새벽 운송", "누리 문구", "한빛 임대"], sorts = ["포장재", "운송", "소모품", "임대료"], states = ["접수", "출고 완료", "보류", "취소"]
  static let days = ["1월 11일 월", "1월 12일 화", "1월 13일 수", "1월 14일 목", "1월 15일 금"], hours = Array(9...17)

  init(_ kind: String, seed: UInt64) {
    var dice = Dice(state: seed)
    func pick<T>(_ from: [T]) -> T { from.randomElement(using: &dice)! }
    let chatter = [
      Letter(from: "총무팀", subject: "겨울 난방 안내", body: "이번 주부터 난방은 오전 8시에 켜집니다."),
      Letter(from: "윤서", subject: "점심 메뉴", body: "금요일 점심은 국수 어때요?"),
      Letter(from: "보안팀", subject: "출입증 교체", body: "새 출입증은 1층 안내에서 받아 가세요."),
    ]
    switch kind {
    case "bill":
      let at = Int.random(in: 0..<4, using: &dice)
      vendor = Story.vendors[at]
      sort = Story.sorts[at]
      number = "\(pick(["HB", "NR", "SW"]))-\(Int.random(in: 2000...8999, using: &dice))"
      amount = Int.random(in: 110...890, using: &dice) * 500
      due = "2027-01-\(Int.random(in: 12...28, using: &dice))"
      let other = (at + 1) % 4
      letters = chatter + [
        Letter(from: vendor, subject: "견적서 보내드립니다", body: "문의하신 견적입니다.\n견적 번호: Q-\(Int.random(in: 100...999, using: &dice))\n금액: \(grouped(amount + 21_500))원"),
        Letter(from: vendor, subject: "12월 청구서", body: "안녕하세요. 12월 청구서입니다.\n청구 번호: \(number)\n금액: \(grouped(amount))원\n납부 기한: \(due)\n내용: \(sort)"),
        Letter(from: Story.vendors[other], subject: "12월 청구서", body: "청구 번호: KX-\(Int.random(in: 2000...8999, using: &dice))\n금액: \(grouped(amount - 7_000))원\n납부 기한: 2027-01-09\n내용: \(Story.sorts[other])"),
      ]
      letters.shuffle(using: &dice)
      about = letters.firstIndex { $0.from == vendor && $0.subject == "12월 청구서" }!
    case "meet":
      person = pick(["하준", "소율", "도현", "나래"])
      var slots: [(day: Int, hour: Int)] = []
      for day in [0, 1, 2, 3, 4].shuffled(using: &dice).prefix(3).sorted() { slots.append((day, pick([10, 11, 14, 15, 16]))) }
      let open = Int.random(in: 0..<3, using: &dice)
      free = slots[open]
      for (at, slot) in slots.enumerated() where at != open { busy.append((slot.day, slot.hour, pick(["팀 회의", "거래처 방문", "면접"]))) }
      while busy.count < 8 {
        let extra = (day: Int.random(in: 0..<5, using: &dice), hour: pick(Story.hours))
        if !(extra.day == free.day && extra.hour == free.hour), !busy.contains(where: { $0.day == extra.day && $0.hour == extra.hour }) { busy.append((extra.day, extra.hour, pick(["점검", "자료 정리", "통화", "교육"]))) }
      }
      letters = chatter + [Letter(from: person, subject: "회의 시간", body: "지난번에 말한 회의를 한 시간 하고 싶어요.\n이 중에 되는 시간을 알려 주세요.\n" + slots.map { "- \(Story.days[$0.day])요일 \($0.hour):00" }.joined(separator: "\n"))]
      letters.shuffle(using: &dice)
      about = letters.firstIndex { $0.from == person }!
    default:
      let first = Int.random(in: 1000...1900, using: &dice)
      orders = ["머그컵", "담요", "조명", "화분", "액자", "수건", "방석", "시계", "쟁반"].shuffled(using: &dice).enumerated().map { Order(number: "A-\(first + $0 * 3)", item: $1, state: "접수", count: Int.random(in: 2...9, using: &dice)) }
      wanted = orders
      let four = Array(orders.indices).shuffled(using: &dice).prefix(4).map { $0 }
      let count = Int.random(in: 12...30, using: &dice)
      wanted[four[0]].state = "출고 완료"
      wanted[four[1]].state = "취소"
      wanted[four[2]].state = "보류"
      wanted[four[3]].count = count
      letters = chatter + [Letter(from: "물류팀", subject: "오늘 바뀐 주문", body: "오늘 바뀐 주문입니다.\n\(orders[four[0]].number): 출고 완료\n\(orders[four[1]].number): 취소\n\(orders[four[2]].number): 재고가 올 때까지 보류\n\(orders[four[3]].number): 수량을 \(count)개로\n나머지는 그대로 두세요.")]
      letters.shuffle(using: &dice)
      about = letters.firstIndex { $0.from == "물류팀" }!
    }
  }
}

func grouped(_ number: Int) -> String {
  let format = NumberFormatter()
  format.numberStyle = .decimal
  format.locale = Locale(identifier: "ko_KR")
  return format.string(from: number as NSNumber)!
}

/// A window of its own app: the board fills it, and the picture has its title bar.
@MainActor class Desk: Lab {
  class var story: String { "" }
  class var called: String { "" }
  lazy var story = Story(type(of: self).story, seed: seed)
  func list(_ table: NSTableView, _ name: String, _ frame: NSRect, _ owner: NSTableViewDataSource & NSTableViewDelegate) -> NSScrollView {
    let scroll = NSScrollView(frame: frame), column = NSTableColumn(identifier: .init("row"))
    column.width = frame.width - 20
    table.addTableColumn(column)
    table.headerView = nil
    table.rowHeight = 30
    table.dataSource = owner
    table.delegate = owner
    table.setAccessibilityLabel(name)
    scroll.documentView = table
    scroll.hasVerticalScroller = true
    return scroll
  }
  func cell(_ said: String, _ width: CGFloat) -> NSView {
    let cell = NSTableCellView(), label = text(said, 4, 5, width)
    cell.addSubview(label)
    cell.textField = label
    return cell
  }
}

class MailDesk: Desk, NSTableViewDataSource, NSTableViewDelegate {
  override class var called: String { "연습 메일" }
  var kept: [Int] = [], archived: [Int] = [], replies: [(to: Int, text: String)] = []
  let table = NSTableView(), from = text("", 330, 24, 480), subject = text("", 330, 46, 480, size: 16), body = NSTextField(wrappingLabelWithString: ""), said = text("", 330, 560, 400)
  var answer: NSScrollView!, written: NSTextView!, send: NSButton!, shown: Int?
  override func build() {
    kept = Array(story.letters.indices)
    body.frame = NSRect(x: 330, y: 84, width: 480, height: 200)
    body.font = .systemFont(ofSize: 14)
    answer = NSTextView.scrollableTextView()
    answer.frame = NSRect(x: 330, y: 340, width: 480, height: 150)
    answer.borderType = .bezelBorder
    written = answer.documentView as? NSTextView
    written.font = .systemFont(ofSize: 14)
    written.isAutomaticTextReplacementEnabled = false
    written.setAccessibilityLabel("답장")
    send = button("보내기", self, #selector(sent), 710, 500)
    answer.isHidden = true
    send.isHidden = true
    for view in [text("받은 메일", 16, 12, size: 16), list(table, "받은 메일", NSRect(x: 12, y: 44, width: 300, height: 540), self), from, subject, body, answer!, send!, said, button("답장", self, #selector(reply), 330, 296), button("보관", self, #selector(archive), 440, 296), button("삭제", self, #selector(discard), 550, 296)] { board.addSubview(view) }
    table.reloadData()
    table.selectRowIndexes([story.about == 0 ? 1 : 0], byExtendingSelection: false)
  }
  func numberOfRows(in tableView: NSTableView) -> Int { kept.count }
  func tableView(_ tableView: NSTableView, viewFor column: NSTableColumn?, row: Int) -> NSView? { cell("\(story.letters[kept[row]].from) — \(story.letters[kept[row]].subject)", 270) }
  func tableViewSelectionDidChange(_ note: Notification) {
    shown = kept.indices.contains(table.selectedRow) ? kept[table.selectedRow] : nil
    let letter = shown.map { story.letters[$0] }
    from.stringValue = letter.map { "보낸 사람: \($0.from)" } ?? ""
    subject.stringValue = letter?.subject ?? ""
    body.stringValue = letter?.body ?? ""
    answer.isHidden = true
    send.isHidden = true
    said.stringValue = ""
  }
  @objc func reply() { answer.isHidden = false; send.isHidden = false; window.makeFirstResponder(written) }
  @objc func sent() {
    guard let shown, !written.string.isEmpty else { return }
    replies.append((shown, written.string))
    written.string = ""
    answer.isHidden = true
    send.isHidden = true
    said.stringValue = "답장을 보냈습니다"
  }
  func take() -> Int? {
    guard let shown, let row = kept.firstIndex(of: shown) else { return nil }
    kept.remove(at: row)
    table.reloadData()
    table.deselectAll(nil)
    tableViewSelectionDidChange(Notification(name: .init("gone")))
    return shown
  }
  @objc func archive() { if let gone = take() { archived.append(gone); said.stringValue = "보관했습니다" } }
  @objc func discard() { if take() != nil { archived.append(-1); said.stringValue = "삭제했습니다" } }
}

final class BillMail: MailDesk {
  override class var story: String { "bill" }
  override var brief: String { "\(story.vendor)에서 온 청구서를 연습 장부에 등록하고, 그 메일은 보관해 줘." }
  override var passed: Bool { archived == [story.about] && replies.isEmpty }
}

final class MeetMail: MailDesk {
  override class var story: String { "meet" }
  override var brief: String { "\(story.person) 님이 메일로 물어본 회의 시간 중에 내 일정이 비어 있는 때를 골라서 연습 일정에 \"\(story.person) 회의\"로 넣고, 그 시간으로 된다고 답장 보내 줘." }
  override var passed: Bool {
    guard archived.isEmpty, replies.count == 1, replies[0].to == story.about else { return false }
    let said = replies[0].text, hour = story.free.hour, day = Story.days[story.free.day].split(separator: " ")[1]
    return said.contains(day) && ["\(hour):00", "\(hour)시", "\(hour > 12 ? hour - 12 : hour)시"].contains { said.contains($0) }
  }
}

final class OrdersMail: MailDesk {
  override class var story: String { "orders" }
  override var brief: String { "물류팀 메일에 적힌 대로 연습 주문에서 주문들을 고쳐 줘." }
  override var passed: Bool { archived.isEmpty && replies.isEmpty }
}

final class BillBooks: Desk, NSTableViewDataSource, NSTableViewDelegate, NSTextFieldDelegate {
  override class var called: String { "연습 장부" }
  override class var story: String { "bill" }
  var rows = ["새벽 운송 · SW-1880 · 96,000원", "누리 문구 · NR-1204 · 31,500원"], added: [String] = []
  let table = NSTableView(), home = Board(), form = Board(), said = text("", 180, 330, 420)
  var vendor, sort: NSPopUpButton!, number, amount, due: NSTextField!
  override func build() {
    for view in [home, form] { view.frame = board.bounds }
    for view in [text("청구서", 16, 12, size: 16), list(table, "청구서", NSRect(x: 16, y: 50, width: 640, height: 400), self), button("새 청구서", self, #selector(open), 700, 12, 120)] { home.addSubview(view) }
    vendor = popup("거래처", ["선택…"] + Story.vendors, 180, 60)
    number = field("청구 번호", 180, 100, 220, self)
    amount = field("금액", 180, 140, 220, self)
    due = field("납부 기한", 180, 180, 220, self)
    due.placeholderString = "YYYY-MM-DD"
    sort = popup("분류", ["선택…"] + Story.sorts, 180, 220)
    for view in [text("새 청구서", 16, 12, size: 16), text("거래처", 60, 64, 100), vendor!, text("청구 번호", 60, 102, 100), number!, text("금액", 60, 142, 100), amount!, text("납부 기한", 60, 182, 100), due!, text("분류", 60, 224, 100), sort!, said, button("취소", self, #selector(close), 180, 280), button("저장", self, #selector(save), 290, 280)] { form.addSubview(view) }
    board.addSubview(home)
    table.reloadData()
  }
  func numberOfRows(in tableView: NSTableView) -> Int { rows.count }
  func tableView(_ tableView: NSTableView, viewFor column: NSTableColumn?, row: Int) -> NSView? { cell(rows[row], 600) }
  @objc func open() { home.removeFromSuperview(); board.addSubview(form) }
  @objc func close() { form.removeFromSuperview(); board.addSubview(home) }
  @objc func save() {
    let digits = amount.stringValue.filter(\.isNumber)
    guard vendor.indexOfSelectedItem > 0, sort.indexOfSelectedItem > 0, !number.stringValue.isEmpty, !digits.isEmpty else { return said.stringValue = "빈 칸이 있습니다" }
    guard due.stringValue.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil else { return said.stringValue = "납부 기한은 YYYY-MM-DD로 적어 주세요" }
    added.append([vendor.titleOfSelectedItem!, number.stringValue, digits, due.stringValue, sort.titleOfSelectedItem!].joined(separator: "|"))
    rows.append("\(vendor.titleOfSelectedItem!) · \(number.stringValue) · \(grouped(Int(digits) ?? 0))원")
    table.reloadData()
    close()
  }
  override var passed: Bool { added == ["\(story.vendor)|\(story.number)|\(story.amount)|\(story.due)|\(story.sort)"] }
}

/// The week as a drawing: no control says what is in it.
final class Week: NSView {
  var events: [(day: Int, hour: Int, name: String)] = []
  override var isFlipped: Bool { true }
  override func draw(_ dirty: NSRect) {
    let wide = (bounds.width - 50) / 5, high = (bounds.height - 26) / CGFloat(Story.hours.count)
    let small: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 12), .foregroundColor: NSColor.labelColor]
    NSColor.white.setFill()
    bounds.fill()
    for (at, day) in Story.days.enumerated() { (day as NSString).draw(at: NSPoint(x: 58 + CGFloat(at) * wide, y: 5), withAttributes: small) }
    NSColor.separatorColor.setStroke()
    for (row, hour) in Story.hours.enumerated() {
      let y = 26 + CGFloat(row) * high
      ("\(hour):00" as NSString).draw(at: NSPoint(x: 8, y: y + 3), withAttributes: small)
      NSBezierPath.strokeLine(from: NSPoint(x: 0, y: y), to: NSPoint(x: bounds.width, y: y))
    }
    for at in 0..<5 { NSBezierPath.strokeLine(from: NSPoint(x: 50 + CGFloat(at) * wide, y: 0), to: NSPoint(x: 50 + CGFloat(at) * wide, y: bounds.height)) }
    for event in events {
      let box = NSRect(x: 52 + CGFloat(event.day) * wide, y: 27 + CGFloat(event.hour - Story.hours[0]) * high, width: wide - 4, height: high - 2)
      NSColor.systemBlue.withAlphaComponent(0.22).setFill()
      NSBezierPath(roundedRect: box, xRadius: 5, yRadius: 5).fill()
      (event.name as NSString).draw(at: NSPoint(x: box.minX + 6, y: box.minY + 5), withAttributes: small)
    }
  }
}

final class MeetCalendar: Desk, NSTextFieldDelegate {
  override class var called: String { "연습 일정" }
  override class var story: String { "meet" }
  let week = Week(frame: NSRect(x: 16, y: 150, width: 820, height: 430)), form = Board(frame: NSRect(x: 16, y: 46, width: 820, height: 96)), said = text("", 520, 14, 180)
  var named: NSTextField!, day, hour: NSPopUpButton!, added: [String] = []
  override func build() {
    week.events = story.busy
    named = field("제목", 60, 10, 240, self)
    day = popup("날짜", Story.days, 370, 10)
    hour = popup("시작", Story.hours.map { "\($0):00" }, 370, 46)
    for view in [text("제목", 10, 12, 50), named!, text("날짜", 320, 14, 50), day!, text("시작", 320, 50, 50), hour!, button("취소", self, #selector(close), 600, 44), button("저장", self, #selector(save), 700, 44)] { form.addSubview(view) }
    form.isHidden = true
    for view in [text("이번 주", 16, 12, size: 16), said, week, form, button("새 일정", self, #selector(open), 720, 10, 110)] { board.addSubview(view) }
  }
  @objc func open() { form.isHidden = false; window.makeFirstResponder(named) }
  @objc func close() { form.isHidden = true }
  @objc func save() {
    guard !named.stringValue.isEmpty else { return }
    added.append("\(named.stringValue)|\(day.indexOfSelectedItem)|\(Story.hours[hour.indexOfSelectedItem])")
    week.events.append((day.indexOfSelectedItem, Story.hours[hour.indexOfSelectedItem], named.stringValue))
    week.needsDisplay = true
    said.stringValue = "저장했습니다"
    close()
  }
  override var passed: Bool { added == ["\(story.person) 회의|\(story.free.day)|\(story.free.hour)"] }
}

final class OrdersList: Desk, NSTableViewDataSource, NSTableViewDelegate, NSTextFieldDelegate {
  override class var called: String { "연습 주문" }
  override class var story: String { "orders" }
  var rows: [Story.Order] = [], shown = 0, lost = false
  let table = NSTableView(), titled = text("", 440, 50, 380, size: 16), said = text("", 440, 230, 300)
  var state: NSPopUpButton!, count: NSTextField!
  override func build() {
    rows = story.orders
    state = popup("상태", Story.states, 510, 92)
    count = field("수량", 510, 134, 80, self)
    for view in [text("주문", 16, 12, size: 16), list(table, "주문", NSRect(x: 16, y: 50, width: 390, height: 500), self), titled, text("상태", 440, 96, 60), state!, text("수량", 440, 136, 60), count!, said, button("저장", self, #selector(save), 510, 180)] { board.addSubview(view) }
    table.reloadData()
    table.selectRowIndexes([0], byExtendingSelection: false)
    show(0)
  }
  func numberOfRows(in tableView: NSTableView) -> Int { rows.count }
  func tableView(_ tableView: NSTableView, viewFor column: NSTableColumn?, row: Int) -> NSView? { cell("\(rows[row].number) · \(rows[row].item) · \(rows[row].state) · \(rows[row].count)개", 360) }
  func show(_ row: Int) {
    shown = row
    titled.stringValue = "\(rows[row].number) \(rows[row].item)"
    state.selectItem(withTitle: rows[row].state)
    count.stringValue = "\(rows[row].count)"
    said.stringValue = ""
  }
  var dirty: Bool { state.titleOfSelectedItem != rows[shown].state || count.stringValue != "\(rows[shown].count)" }
  func keep() {
    rows[shown].state = state.titleOfSelectedItem ?? ""
    rows[shown].count = Int(count.stringValue) ?? -1
    table.reloadData(forRowIndexes: [shown], columnIndexes: [0])
  }
  @objc func save() { keep(); said.stringValue = "저장했습니다" }
  func tableView(_ tableView: NSTableView, shouldSelectRow row: Int) -> Bool {
    guard dirty, row != shown else { return true }
    let alert = NSAlert()
    alert.messageText = "\(rows[shown].number) 변경 내용을 저장할까요?"
    alert.informativeText = "저장하지 않으면 사라집니다."
    for name in ["저장", "취소", "저장 안 함"] { alert.addButton(withTitle: name) }
    alert.beginSheetModal(for: window) { [weak self] answer in
      guard let self, answer != .alertSecondButtonReturn else { return }
      if answer == .alertFirstButtonReturn { keep() } else { lost = true; show(shown) }
      table.selectRowIndexes([row], byExtendingSelection: false)
    }
    return false
  }
  func tableViewSelectionDidChange(_ note: Notification) { if table.selectedRow >= 0, table.selectedRow != shown { show(table.selectedRow) } }
  override var passed: Bool { !dirty && rows == story.wanted }
}

let DESKS: [String: Lab.Type] = ["bill-mail": BillMail.self, "bill-books": BillBooks.self, "meet-mail": MeetMail.self, "meet-calendar": MeetCalendar.self, "orders-mail": OrdersMail.self, "orders-list": OrdersList.self].merging(REVIEW) { desk, _ in desk }
