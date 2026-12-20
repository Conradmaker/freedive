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
          return parsed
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
  if (firstValid !== undefined) return firstValid
  // Recover common local-VLM JSON flaws outside strings: // & /* */ comments, trailing commas,
  // single-quoted keys, and unquoted keys ({"x":676,y:181,}).
  const repaired = repairLocalVlmJson(trimmed)
  return repaired === trimmed ? undefined : extractJsonPayload(repaired)
}

/**
 * String-safe JSON repair for local VLMs (Ollama/llama.cpp/vLLM):
 * strips JS comments (`//`, `/* ... *\/`), removes trailing commas before `}` or `]`,
 * converts single-quoted object keys (`'type':`) to double quotes, and quotes bare keys,
 * while leaving everything inside double-quoted strings (including `https://` URLs) untouched.
 */
export function repairLocalVlmJson(text: string): string {
  const withoutComments = stripCommentsOutsideStrings(text)
  const withoutTrailingCommas = stripTrailingCommasOutsideStrings(withoutComments)
  return quoteKeysOutsideStrings(withoutTrailingCommas)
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
