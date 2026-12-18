import type { ControlOp } from '../main/app/control-server'

type Control = (op: ControlOp, text?: string) => Promise<unknown>

interface TaskStatus {
  phase?: string
  last?: { summary?: string; verification?: string; at: number } | null
}

// A task is running: its ending is not ours, and a new request now would steer it.
const BUSY = new Set(['thinking', 'acting', 'awaiting_approval', 'speaking'])

export interface RunOutcome {
  code: 0 | 1 | 2
  summary: string
  verification?: string
}

/**
 * `freedive --cli run "…"` (Opensky opensky-cli): hand the request to the running app, then wait for a
 * task that finished after it was sent. The app keeps its approvals, takeover and Esc; this only waits.
 */
export async function runRequest(
  control: Control,
  text: string,
  options: { signal?: AbortSignal; sleep?: (ms: number) => Promise<void>; pollMs?: number } = {}
): Promise<RunOutcome> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const pollMs = options.pollMs ?? 300
  let before: TaskStatus
  try {
    before = (await control('status')) as TaskStatus
    // Wait for the task already running to finish, so its ending is not taken for ours.
    while (BUSY.has(before.phase ?? '')) {
      await sleep(pollMs)
      if (options.signal?.aborted) return { code: 1, summary: 'Not sent.' }
      before = (await control('status')) as TaskStatus
    }
    await control('run', text)
  } catch (error) {
    return { code: 2, summary: error instanceof Error ? error.message : String(error) }
  }
  const sentAfter = before.last?.at ?? -Infinity
  while (!options.signal?.aborted) {
    await sleep(pollMs)
    const status = (await control('status').catch(() => null)) as TaskStatus | null
    if (!status) return { code: 2, summary: 'Freedive stopped answering.' }
    const last = status.last
    if (last && last.at > sentAfter) {
      const failed = last.verification === 'stopped'
      return { code: failed ? 1 : 0, summary: last.summary ?? (failed ? 'Stopped.' : 'Done.'), verification: last.verification }
    }
  }
  await control('stop').catch(() => undefined)
  return { code: 1, summary: 'Stopped.', verification: 'stopped' }
}
