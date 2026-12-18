import { IconMicrophone } from '@tabler/icons-react'
import { useT } from '../i18n'
import { formatBytes, formatElapsed } from '../lib/format'

type PullFile = { name: string; loaded: number; total: number; done: boolean }
type Kind = 'weights' | 'tokenizer' | 'config'

const KIND_LABEL = { weights: 'pullWeights', tokenizer: 'pullTokenizer', config: 'pullConfig' } as const

const kindOf = (name: string): Kind =>
  name.endsWith('.onnx') ? 'weights' : /tokenizer|vocab|merges/.test(name) ? 'tokenizer' : 'config'

// affectUI Model Pull's 16px line glyphs.
const GLYPH: Record<Kind, React.JSX.Element> = {
  weights: <path d="M8 2.2 14 5.2 8 8.2 2 5.2 8 2.2ZM2 8l6 3 6-3M2 10.8l6 3 6-3" />,
  tokenizer: <path d="M3 4h10M8 4v8.5M5.5 12.5h5" />,
  config: (
    <path d="M5.5 3C4 3 4 4 4 5v1.2C4 7.2 3.4 8 2.5 8c.9 0 1.5.8 1.5 1.8V11c0 1 0 2 1.5 2M10.5 3C12 3 12 4 12 5v1.2c0 1 .6 1.8 1.5 1.8-.9 0-1.5.8-1.5 1.8V11c0 1 0 2-1.5 2" />
  )
}

const Line = ({ children, width = 1.25 }: { children: React.ReactNode; width?: number }): React.JSX.Element => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

const Spinner = (): React.JSX.Element => (
  <svg className="mpl-spin" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.6" />
    <path d="M8 2.5a5.5 5.5 0 0 1 5.5 5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
)

const Check = (): React.JSX.Element => (
  <Line width={1.6}>
    <path d="m3.8 8.4 2.7 2.6 5.7-6" />
  </Line>
)

/**
 * affectUI Model Pull (Clean): the speech model's first download, one row per
 * file with its own bar, then Download → Load → Ready with speed and time left.
 */
export function ModelPull({ files, startedAt }: { files: PullFile[]; startedAt: number }): React.JSX.Element {
  const t = useT()
  const total = files.reduce((sum, file) => sum + file.total, 0)
  const loaded = files.reduce((sum, file) => sum + Math.min(file.loaded, file.total), 0)
  const pulling = files.some((file) => !file.done)
  const percent = total > 0 ? Math.floor((loaded / total) * 100) : 0
  const speed = loaded / Math.max(1, (Date.now() - startedAt) / 1000)
  const counts = files.reduce<Record<string, number>>((acc, file) => ({ ...acc, [kindOf(file.name)]: (acc[kindOf(file.name)] ?? 0) + 1 }), {})
  const seen: Record<string, number> = {}
  const steps = ['pullStepPull', 'pullStepLoad', 'pullStepReady'] as const
  const now = pulling ? 0 : 1

  return (
    <section className="mpl" aria-label={t('hud', 'speechModel')} data-testid="model-pull">
      <div className="mpl-head">
        <span className="mpl-logo" aria-hidden="true">
          <IconMicrophone size={16} />
        </span>
        <span className="mpl-who">
          <span className="mpl-name">{t('hud', 'speechModel')}</span>
          <span className="mpl-role">{formatBytes(total)}</span>
        </span>
        <span className="mpl-state" role="status" aria-live="polite">
          <Spinner />
          {pulling ? t('hud', 'pullPulling', { percent }) : t('hud', 'pullLoading')}
        </span>
      </div>
      <ul className="mpl-layers">
        {files.map((file, index) => {
          const kind = kindOf(file.name)
          seen[kind] = (seen[kind] ?? 0) + 1
          const status = file.done ? 'done' : file.loaded > 0 ? 'pulling' : 'queued'
          const share = file.done ? 100 : file.total > 0 ? (file.loaded / file.total) * 100 : 0
          return (
            <li key={file.name} className="mpl-layer" data-kind={kind} data-status={status} style={{ '--i': index } as React.CSSProperties}>
              <span className="mpl-kind">
                <Line>{GLYPH[kind]}</Line>
              </span>
              <span className="mpl-label" title={file.name}>
                <span className="mpl-lname">{t('hud', KIND_LABEL[kind])}</span>
                {(counts[kind] ?? 0) > 1 && <span className="mpl-part">{t('hud', 'pullPart', { n: seen[kind] ?? 1, count: counts[kind] ?? 1 })}</span>}
              </span>
              <span className="mpl-track" aria-hidden="true">
                <span className="mpl-bar" style={{ '--w': `${share}%` } as React.CSSProperties} />
              </span>
              <span className="mpl-size">
                {file.done || file.total === 0 ? formatBytes(file.total || file.loaded) : `${formatBytes(file.loaded)} / ${formatBytes(file.total)}`}
              </span>
              <span className="mpl-mark">{file.done && <Check />}</span>
            </li>
          )
        })}
      </ul>
      <div className="mpl-foot">
        <ol className="mpl-steps">
          {steps.map((step, index) => (
            <li key={step} className="mpl-step" data-state={index < now ? 'done' : index === now ? 'now' : 'next'} aria-current={index === now ? 'step' : undefined}>
              {index < now ? <Check /> : index === now ? <Spinner /> : null}
              {t('hud', step)}
            </li>
          ))}
        </ol>
        {pulling && loaded > 0 && (
          <span className="mpl-info">
            {formatBytes(speed)}/s · {t('hud', 'pullLeft', { time: formatElapsed(((total - loaded) / speed) * 1000) })}
          </span>
        )}
      </div>
    </section>
  )
}
