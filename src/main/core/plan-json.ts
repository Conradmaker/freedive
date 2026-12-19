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
  // A model's half-quoted JSON ({"x":676,y:181}): quote the bare keys outside strings and try once more.
  const repaired = quoteBareKeys(trimmed)
  return repaired === trimmed ? undefined : extractJsonPayload(repaired)
}

/** {a:1,"b":{c:2}} → {"a":1,"b":{"c":2}}, leaving everything inside strings as it is. */
function quoteBareKeys(text: string): string {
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
