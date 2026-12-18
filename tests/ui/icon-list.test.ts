import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// The app and the studio map '@tabler/icons-react' to icons.ts so only the icons used are bundled.
// Typecheck reads the real package, so an icon missing from icons.ts only shows as a blank window.
const renderer = resolve(__dirname, '../../src/renderer/src')

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.tsx?$/.test(entry.name) ? [path] : []
  })
}

describe('icon list', () => {
  it('has every icon the renderer imports', () => {
    const listed = new Set([...readFileSync(join(renderer, 'icons.ts'), 'utf8').matchAll(/as (Icon\w+)/g)].map((m) => m[1]))
    const missing = new Set<string>()
    for (const file of sources(renderer)) {
      for (const [, names] of readFileSync(file, 'utf8').matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*'@tabler\/icons-react'/g)) {
        for (const name of names!.split(',').map((part) => part.trim().split(/\s+as\s+/)[0]!)) {
          if (name.startsWith('Icon') && !listed.has(name)) missing.add(name)
        }
      }
    }
    expect([...missing]).toEqual([])
  })
})
