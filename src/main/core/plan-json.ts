/**
 * Extract a JSON payload from a model response. Models sometimes wrap JSON in
 * code fences or surround it with prose; this helper finds the first balanced
 * JSON object that parses.
 */
export function extractJsonPayload(raw: string): unknown {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  try {
    return JSON.parse(trimmed)
  } catch {
    // fall through to scanning
  }

  const fenceMatches = [...trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)]
  for (const match of fenceMatches) {
    const candidate = match[1]?.trim()
    if (!candidate) continue
    try {
      return JSON.parse(candidate)
    } catch {
      // keep scanning
    }
  }

  let firstValid: unknown = undefined
  let cursor = 0
  while (cursor < trimmed.length) {
    const start = trimmed.indexOf('{', cursor)
    if (start === -1) break
    let depth = 0
    let inString = false
    let escaped = false
    let matchedEnd = -1
    for (let i = start; i < trimmed.length; i += 1) {
      const ch = trimmed[i]
      if (inString) {
        if (escaped) {
          escaped = false
        } else if (ch === '\\') {
          escaped = true
        } else if (ch === '"') {
          inString = false
        }
        continue
      }
      if (ch === '"') {
        inString = true
        continue
      }
      if (ch === '{') depth += 1
      if (ch === '}') {
        depth -= 1
        if (depth === 0) {
          matchedEnd = i
          break
        }
      }
    }
    if (matchedEnd !== -1) {
      const slice = trimmed.slice(start, matchedEnd + 1)
      try {
        const parsed = JSON.parse(slice)
        if (
          parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          Array.isArray((parsed as Record<string, unknown>)['actions'])
        ) {
          return withLostEnd(parsed as Record<string, unknown>, trimmed.slice(matchedEnd + 1))
        }
        if (firstValid === undefined) firstValid = parsed
      } catch {
        // continue scanning subsequent `{` candidates
      }
      cursor = start + 1
    } else {
      break
    }
  }
  // Recover common local-VLM JSON flaws outside strings: // & /* */ comments, trailing commas, single-quoted and unquoted
  // keys ({"x":676,y:181,}), wait{1000}, one brace too many. What was found so far may be only a part of such a reply.
  const repaired = repairLocalVlmJson(trimmed)
  const mended = repaired === trimmed ? undefined : extractJsonPayload(repaired)
  return firstValid === undefined || hasActions(mended) ? mended : firstValid
}

/** What a plan may say beside its actions. */
const BESIDE = ['say', 'left', 'note', 'done'] as const

/**
 * {"actions":[…],"done":{…}},"left":""}: closed one brace early, and what came after it was thrown away. 92 of 6258 replies
 * lost their `left`, `note` or `done` so (mostly gemma4:31b, 12-24), and a finished request was asked about once more.
 */
function withLostEnd(plan: Record<string, unknown>, rest: string): Record<string, unknown> {
  if (!/^\s*,\s*"/.test(rest)) return plan
  const lost = extractJsonPayload(`{${rest.replace(/^\s*,/, '')}`)
  if (typeof lost !== 'object' || lost === null || Array.isArray(lost)) return plan
  const more = BESIDE.filter((key) => !(key in plan) && key in lost).map((key) => [key, (lost as Record<string, unknown>)[key]])
  return more.length > 0 ? { ...plan, ...(Object.fromEntries(more) as Record<string, unknown>) } : plan
}

const hasActions = (value: unknown): boolean => typeof value === 'object' && value !== null && Array.isArray((value as Record<string, unknown>)['actions'])

/**
 * String-safe JSON repair for local VLMs (Ollama/llama.cpp/vLLM):
 * strips JS comments (`//`, `/* ... *\/`), removes trailing commas before `}` or `]`,
 * converts single-quoted object keys (`'type':`) to double quotes, quotes bare keys, writes `wait{1000}` out,
 * and leaves out a brace that closes nothing,
 * while leaving everything inside double-quoted strings (including `https://` URLs) untouched.
 */
export function repairLocalVlmJson(text: string): string {
  const withoutComments = stripCommentsOutsideStrings(text)
  const withoutTrailingCommas = stripTrailingCommasOutsideStrings(withoutComments)
  return dropStrayBraces(quoteKeysOutsideStrings(writeOutShorthand(withoutTrailingCommas)))
}

/** Runs over what stands outside double-quoted strings; `at` gives what to write there and how far it reaches, or nothing. */
function outsideStrings(text: string, at: (rest: string, ch: string) => { write: string; length: number } | undefined): string {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    if (inString || ch === '"') {
      out += ch
      if (escaped) escaped = false
      else if (ch === '\\') escaped = inString
      else if (ch === '"') inString = !inString
      continue
    }
    const found = at(text.slice(i, i + 80), ch)
    out += found ? found.write : ch
    if (found) i += found.length - 1
  }
  return out
}

/** The prompt lists actions as `wait{ms}`, `click{element}`: [wait{1000}] → [{"wait":1000}], click{"element":6} → {"type":"click","element":6}. */
function writeOutShorthand(text: string): string {
  return outsideStrings(text, (rest) => {
    const named = /^([[,]\s*)([a-z]+(?:-[a-z]+)?)\s*\{(\s*)(?=(\}|"[^"]*"\s*:|'?[A-Za-z_][\w-]*'?\s*:)?)/.exec(rest)
    if (!named) return undefined
    const inside = named[4] === undefined ? `{"${named[2]}":` : named[4] === '}' ? `{"type":"${named[2]}"` : `{"type":"${named[2]}",`
    return { write: `${named[1]}${inside}`, length: named[0].length }
  })
}

/** {"actions":[{"type":"click","element":8}}],"say":"…"}: a brace that would close the list closes nothing. */
function dropStrayBraces(text: string): string {
  const open: string[] = []
  return outsideStrings(text, (_rest, ch) => {
    if (ch === '{' || ch === '[') open.push(ch)
    else if (ch === '}' && open.at(-1) === '[') return { write: '', length: 1 }
    else if (ch === '}' || ch === ']') open.pop()
    return undefined
  })
}

function stripCommentsOutsideStrings(text: string): string {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    const next = text[i + 1]
    if (inString) {
      out += ch
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      continue
    }
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i += 1
      if (i < text.length) out += '\n'
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1
      i += 1
      continue
    }
    out += ch
  }
  return out
}

function stripTrailingCommasOutsideStrings(text: string): string {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    if (inString) {
      out += ch
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      continue
    }
    if (ch === ',') {
      let j = i + 1
      while (j < text.length && /\s/.test(text[j]!)) j += 1
      if (text[j] === '}' || text[j] === ']') continue
    }
    out += ch
  }
  return out
}

/** {a:1,'b':{c:2}} → {"a":1,"b":{"c":2}}, leaving everything inside double-quoted strings intact. */
function quoteKeysOutsideStrings(text: string): string {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    if (inString) {
      out += ch
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      continue
    }
    const singleQuoted = /^([{,]\s*)'([A-Za-z_][\w-]*)'(\s*:)/.exec(text.slice(i))
    if (singleQuoted) {
      out += `${singleQuoted[1]}"${singleQuoted[2]}"${singleQuoted[3]}`
      i += singleQuoted[0].length - 1
      continue
    }
    const bare = /^([{,]\s*)([A-Za-z_][\w-]*)(\s*:)/.exec(text.slice(i))
    if (bare) {
      out += `${bare[1]}"${bare[2]}"${bare[3]}`
      i += bare[0].length - 1
      continue
    }
    out += ch
  }
  return out
}
