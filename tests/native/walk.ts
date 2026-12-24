import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

export interface TreeItem {
  role: string
  subrole?: string
  label?: string
  box?: [number, number, number, number]
  kids: string[]
}
export interface Tree {
  root: string
  clip: [number, number, number, number]
  nodes: Record<string, TreeItem>
  controls?: number
  /** Look for every control of this name instead of what is in view. */
  find?: string
  /** Every control, in view or not. */
  all?: boolean
}

export function canBuildSwift(): boolean {
  if (process.platform !== 'darwin') return false
  try {
    execFileSync('xcrun', ['--find', 'swiftc'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

/** The helper's own walk (native/ax-walk.swift), built with a reader of JSON trees instead of the Accessibility API. */
export function startWalk(): { walk(tree: Tree): Promise<{ listed: string[]; dialogs: Record<string, number>; reads: number }>; cards(run: { shapes: string[]; marks: number[]; places?: number[][] }): Promise<Record<string, [number, number]> | undefined>; close(): void } {
  const binary = join(mkdtempSync(join(tmpdir(), 'freedive-walk-')), 'walk')
  const file = (name: string): string => join(process.cwd(), 'native', name)
  execFileSync('xcrun', ['swiftc', '-parse-as-library', '-O', file('ax-walk.swift'), file('ax-walk-json.swift'), '-o', binary], { stdio: 'pipe' })
  const child = spawn(binary, { stdio: ['pipe', 'pipe', 'inherit'] })
  const waiting: Array<(line: string) => void> = []
  createInterface({ input: child.stdout }).on('line', (line) => waiting.shift()?.(line))
  return {
    cards: (run) =>
      new Promise((resolve) => {
        waiting.push((line) => resolve((JSON.parse(line) as { cards?: Record<string, [number, number]> }).cards))
        child.stdin.write(`${JSON.stringify(run)}\n`)
      }),
    walk: (tree) =>
      new Promise((resolve) => {
        waiting.push((line) => resolve(JSON.parse(line) as { listed: string[]; dialogs: Record<string, number>; reads: number }))
        child.stdin.write(`${JSON.stringify(tree)}\n`)
      }),
    close: () => child.kill()
  }
}
