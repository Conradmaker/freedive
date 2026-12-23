import { useT } from '../i18n'
import { WorkMark } from './session/ThinkingSteps'

/**
 * How it works, in one picture beside the first-run steps: you say it, it does it, it asks before it sends. Drawn here in
 * CSS after affectUI's Voice Capture (the bars), Agent Mode (the close crop and the pointer) and Onboarding / Ready (a
 * screen that runs off the edge). Twelve seconds, then again; still when motion is reduced.
 */
export function SetupScene(): React.JSX.Element {
  const t = useT()
  return (
    <div className="scene" aria-hidden="true">
      <div className="scene-window">
        <div className="scene-side">
          <span className="scene-lights">
            <i />
            <i />
            <i />
          </span>
          {[62, 78, 54, 70, 46].map((width, index) => (
            <span key={width} className="scene-nav" data-on={index === 1 || undefined}>
              <i />
              <i style={{ width: `${width}%` }} />
            </span>
          ))}
        </div>
        <div className="scene-mail">
          <div className="scene-from">
            <i />
            <span>
              <i style={{ width: 92 }} />
              <i style={{ width: 148 }} />
            </span>
          </div>
          <div className="scene-lines">
            {[94, 100, 88, 42].map((width) => (
              <i key={width} style={{ width: `${width}%` }} />
            ))}
          </div>
          <div className="scene-reply">
            <p>
              <span>{t('onboarding', 'sceneReply')}</span>
            </p>
            <b>{t('session', 'send')}</b>
            <svg className="scene-pointer" width="22" height="24" viewBox="0 0 22 24">
              <path d="M3 2.6 18.4 12a1 1 0 0 1-.3 1.8l-6.2 1.5-3 5.7a1 1 0 0 1-1.9-.3L1.5 3.7A1 1 0 0 1 3 2.6Z" />
            </svg>
          </div>
        </div>
      </div>

      <div className="scene-panel">
        <WorkMark working />
        <p>
          <span>{t('onboarding', 'sceneSay')}</span>
        </p>
        <span className="scene-voice">
          {[6, 12, 8, 16, 10, 18, 9, 14, 7, 11, 5].map((height, index) => (
            <i key={index} style={{ height, animationDelay: `${index * -130}ms` }} />
          ))}
        </span>
        <div className="scene-ask">
          <span>{t('onboarding', 'sceneAsk')}</span>
          <i>{t('hud', 'deny')}</i>
          <b>{t('hud', 'approve')}</b>
        </div>
      </div>
    </div>
  )
}
