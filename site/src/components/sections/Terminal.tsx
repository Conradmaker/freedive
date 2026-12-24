'use client'

import { IconCheck, IconCopy } from '@tabler/icons-react'
import type { CSSProperties } from 'react'
import { Grow } from '@/components/ui/Grow'
import { useCopy } from '@/lib/hooks'

export function Terminal({ lines, copy, copied }: { lines: string[]; copy: string; copied: string }): React.JSX.Element {
  const [done, put] = useCopy()
  return (
    <Grow className="term">
      <div className="term-bar">
        <i />
        <i />
        <i />
        <button type="button" onClick={() => put(lines.join('\n'))}>
          {done ? <IconCheck size={15} stroke={2.4} aria-hidden="true" /> : <IconCopy size={15} aria-hidden="true" />}
          <span aria-live="polite">{done ? copied : copy}</span>
        </button>
      </div>
      <pre tabIndex={0}>
        <code>
          {lines.map((line, i) => (
            <span key={line} className="term-line" style={{ '--i': i } as CSSProperties}>
              {line}
              {'\n'}
            </span>
          ))}
        </code>
      </pre>
    </Grow>
  )
}
