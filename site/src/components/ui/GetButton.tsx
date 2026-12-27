'use client'

import { IconArrowDown, IconBrandApple, IconBrandWindows, IconDownload } from '@tabler/icons-react'
import { useSyncExternalStore } from 'react'
import { fill } from '@/lib/fill'
import { download, type Platform } from '@/lib/release'
import { LinkButton } from './Button'

const NAMES: Record<Platform, string> = { mac: 'macOS', windows: 'Windows', linux: 'Linux' }

function platform(): Platform | '' {
  const agent = navigator.userAgent
  if (/android|iphone|ipad|mobile/i.test(agent)) return ''
  if (/mac/i.test(agent)) return 'mac'
  if (/win/i.test(agent)) return 'windows'
  return /linux|x11/i.test(agent) ? 'linux' : ''
}

const never = (): (() => void) => () => {}

/** The visitor's own installer; on a phone, the way to the install steps. */
export function GetButton({ get, download: label }: { get: string; download: string }): React.JSX.Element {
  const system = useSyncExternalStore(never, platform, () => '' as const)
  const Icon = !system ? IconArrowDown : system === 'mac' ? IconBrandApple : system === 'windows' ? IconBrandWindows : IconDownload
  return (
    <LinkButton href={system ? download(system) : '#start'}>
      {system ? fill(label, { os: NAMES[system] }) : get}
      <Icon size={18} stroke={1.9} className="transition-transform duration-300 ease-fd group-hover/button:translate-y-0.5" aria-hidden="true" />
    </LinkButton>
  )
}
