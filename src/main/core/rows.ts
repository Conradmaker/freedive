// "이 주문 목록을 엑셀에 표로 옮겨줘": typed cell by cell it took 40 s and one Return too many broke it (TASK-85).

const SHEET = /엑셀|스프레드\s*시트|구글\s*시트|넘버스|(?:시트|표)\s*(?:에|로|를|을|안에)|\b(?:excel|spreadsheets?|google\s+sheets?|numbers\s+(?:sheet|table)|(?:in|into|to|as)\s+(?:a\s+|the\s+)?(?:sheet|table))\b|スプレッドシート|エクセル|表に|表格|电子表格|एक्सेल|स्प्रेडशीट|टेबल/i
const FILL = /옮겨|넣어|적어|써|입력|정리|만들|채워|붙여|복사|기록|\b(?:put|copy|move|write|enter|fill|make|add|paste|type|list|record)\b|入れ|写|まとめ|作|入力|填|写入|整理|做|放|डाल|लिख|बना|भर/i

export const asksForRows = (said: string): boolean => SHEET.test(said) && FILL.test(said)

export const ROWS_NOTE =
  'To fill a table, write every row in one type action, a tab (\\t) between cells and a line break (\\n) between rows: {"type":"type","text":"Name\\tPrice\\nBag\\t39000"}. Freedive pastes it as cells, from the selected cell on. A new or empty sheet has its first cell selected already: click nothing. Otherwise first click the cell to begin at by x and y (a listed row number stands for its whole row). Never cell by cell, and no Return after it. Copy the header row and each value exactly as they are written.'
