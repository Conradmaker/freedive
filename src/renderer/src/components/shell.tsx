import { VoiceOrb } from './VoiceOrb'

export { CloseButton, cx, Kbd, StatusDot } from './ui'

export function VoiceOrbLoader(): React.JSX.Element {
  return (
    <div className="boot-orb" aria-hidden="true">
      <VoiceOrb state="idle" size={104} />
    </div>
  )
}
