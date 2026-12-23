import { useCallback, useEffect, useState } from 'react'

const KEY = 'freedive.sidebar-folded'

/**
 * The app sidebar as a rail of icons (affectUI App Shell's "Collapse sidebar", Ace's Lightbound), kept for the next
 * start. ⌘\ folds and unfolds it.
 */
export function useSidebarFold(): [boolean, () => void] {
  const [folded, setFolded] = useState(() => localStorage.getItem(KEY) === 'true')
  const toggle = useCallback(() => {
    setFolded((was) => {
      localStorage.setItem(KEY, String(!was))
      return !was
    })
  }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.code !== 'Backslash') return
      event.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])
  return [folded, toggle]
}
