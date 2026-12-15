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

  const start = trimmed.indexOf('{')
  if (start === -1) return undefined
  let depth = 0
  let inString = false
  let escaped = false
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
        const slice = trimmed.slice(start, i + 1)
        try {
          return JSON.parse(slice)
        } catch {
          return undefined
        }
      }
    }
  }
  return undefined
}
