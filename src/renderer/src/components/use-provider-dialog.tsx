import { useCallback, useRef, useState } from 'react'
import { useAppStore } from '../store/app-store'
import { ProviderDialog } from './ProviderDialog'

/** One provider's own settings over the page. The button it was opened from has the focus again when it closes. */
export function useProviderDialog(check: (id: string) => Promise<void>): {
  open: (id: string, from?: HTMLElement) => void
  dialog: React.JSX.Element | false | undefined
} {
  const providers = useAppStore((state) => state.providers)
  const [openId, setOpenId] = useState<string>()
  const [checking, setChecking] = useState<string>()
  const opener = useRef<HTMLElement | undefined>(undefined)
  const opened = providers.find((provider) => provider.id === openId)

  const open = useCallback((id: string, from?: HTMLElement) => {
    opener.current = from
    setOpenId(id)
  }, [])
  const close = useCallback(() => {
    setOpenId(undefined)
    const back = opener.current
    opener.current = undefined
    if (back && document.contains(back)) back.focus()
  }, [])
  const onCheck = async (id: string): Promise<void> => {
    setChecking(id)
    await check(id)
    setChecking(undefined)
  }

  return {
    open,
    dialog: opened && <ProviderDialog key={opened.id} provider={opened} checking={checking === opened.id} onCheck={() => void onCheck(opened.id)} onClose={close} />
  }
}
