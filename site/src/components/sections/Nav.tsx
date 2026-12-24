'use client'

import { IconBrandGithubFilled, IconCheck, IconMenu2, IconMoon, IconSun, IconWorld, IconX } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { Logo } from '@/components/brand/Logo'
import { LinkButton } from '@/components/ui/Button'
import { LANG_TAG, LOCALES, LOCALE_COOKIE, LOCALE_NAMES, localePath, type Locale } from '@/i18n/config'
import type { Dict } from '@/i18n'
import { cx } from '@/lib/cx'
import { REPO } from '@/lib/site'

const LINKS = ['how', 'features', 'brains', 'safety', 'faq'] as const

/** Opens the new theme as a circle from the button; browsers without view transitions simply switch. */
function switchTheme(at: HTMLElement): void {
  const root = document.documentElement
  const apply = (): void => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark'
    root.dataset.theme = next
    try {
      localStorage.setItem('freedive-theme', next)
    } catch {
      // Storage is off: the choice lasts as long as the page.
    }
  }
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    apply()
    return
  }
  root.dataset.themeSwitching = ''
  const change = document.startViewTransition(apply)
  const box = at.getBoundingClientRect()
  const x = box.left + box.width / 2
  const y = box.top + box.height / 2
  const far = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
  void change.ready.then(() =>
    root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] }, { duration: 620, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' })
  )
  void change.finished.finally(() => delete root.dataset.themeSwitching)
}

/** The section being read, so that another language opens at the same place. */
function place(): string {
  const here = [...document.querySelectorAll<HTMLElement>('main section[id]')].filter((el) => el.getBoundingClientRect().top < window.innerHeight * 0.5).at(-1)
  return here && here.id !== 'top' ? `#${here.id}` : ''
}

export function LanguageLinks({ locale, className, onPick }: { locale: Locale; className?: string; onPick?: () => void }): React.JSX.Element {
  return (
    <ul className={className}>
      {LOCALES.map((other) => (
        <li key={other}>
          <a
            href={localePath(other)}
            hrefLang={LANG_TAG[other]}
            lang={LANG_TAG[other]}
            aria-current={other === locale ? 'true' : undefined}
            className={cx('flex h-9 items-center rounded-lg px-3 text-[14px] transition-colors hover:bg-hover', other === locale ? 'text-ink' : 'text-soft')}
            onClick={(event) => {
              document.cookie = `${LOCALE_COOKIE}=${other};path=/;max-age=31536000;samesite=lax`
              onPick?.()
              if (other === locale) {
                event.preventDefault()
                return
              }
              if (event.metaKey || event.ctrlKey || event.shiftKey) return
              event.preventDefault()
              window.location.assign(localePath(other) + place())
            }}
          >
            {LOCALE_NAMES[other]}
            {other === locale && <IconCheck size={15} stroke={2.2} className="ml-auto pl-px text-accent" aria-hidden="true" />}
          </a>
        </li>
      ))}
    </ul>
  )
}

function LanguageMenu({ locale, label }: { locale: Locale; label: string }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (event: PointerEvent): void => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const key = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setOpen(false)
      root.current?.querySelector('button')?.focus()
    }
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', key, true)
    }
  }, [open])
  return (
    <div
      ref={root}
      className="relative"
      onBlur={(event) => {
        // Tabbed out of it.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button type="button" className="nav-icon" aria-expanded={open} aria-label={`${label}: ${LOCALE_NAMES[locale]}`} onClick={() => setOpen(!open)}>
        <IconWorld size={18} stroke={1.8} />
      </button>
      <div className="nav-pop" data-open={open ? '' : undefined} inert={!open}>
        <LanguageLinks locale={locale} onPick={() => setOpen(false)} />
      </div>
    </div>
  )
}

export function Nav({ t, locale }: { t: Dict['nav']; locale: Locale }): React.JSX.Element {
  const [away, setAway] = useState(false)
  const [open, setOpen] = useState(false)
  const [dark, setDark] = useState(false)
  const [here, setHere] = useState('')

  // The section across the middle of the screen is the one being read.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const { id } = entry.target
          setHere((now) => (entry.isIntersecting ? id : now === id ? '' : now))
        }
      },
      { rootMargin: '-45% 0px -55% 0px' }
    )
    for (const id of LINKS) {
      const section = document.getElementById(id)
      if (section) observer.observe(section)
    }
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const root = document.documentElement
    const read = (): void => setDark(root.dataset.theme === 'dark')
    read()
    const observer = new MutationObserver(read)
    observer.observe(root, { attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const scroll = (): void => setAway(window.scrollY > 40)
    scroll()
    window.addEventListener('scroll', scroll, { passive: true })
    return () => window.removeEventListener('scroll', scroll)
  }, [])

  // The browser's own bar goes with what is under it: the water at the top, the page further down.
  useEffect(() => {
    const color = away ? getComputedStyle(document.body).backgroundColor : dark ? '#0f3a6d' : '#9fd3ff'
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = color
  }, [away, dark])

  useEffect(() => {
    if (!open) return
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
      }
    }
    // Turned to a wide screen with the menu open: it goes, and the page scrolls again.
    const wide = window.matchMedia('(min-width: 1024px)')
    const widen = (): void => setOpen(false)
    document.body.style.overflow = 'hidden'
    wide.addEventListener('change', widen)
    window.addEventListener('keydown', key, true)
    return () => {
      document.body.style.overflow = ''
      wide.removeEventListener('change', widen)
      window.removeEventListener('keydown', key, true)
    }
  }, [open])

  return (
    <header className="nav" data-away={away || open ? '' : undefined} data-open={open ? '' : undefined}>
      <a href="#main" className="nav-skip">
        {t.skip}
      </a>
      <div className="nav-bar">
        <a href={localePath(locale)} className="flex rounded-md" aria-label="Freedive">
          <Logo />
        </a>
        <nav className="nav-links" aria-label={t.menu}>
          {LINKS.map((id) => (
            <a key={id} href={`#${id}`} aria-current={here === id ? 'location' : undefined}>
              {t[id]}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-0.5">
          <span className="hidden sm:contents">
            <LanguageMenu locale={locale} label={t.language} />
            <button type="button" className="nav-icon" aria-label={t.theme} onClick={(event) => switchTheme(event.currentTarget)}>
              {dark ? <IconSun size={18} stroke={1.8} /> : <IconMoon size={18} stroke={1.8} />}
            </button>
            <a href={REPO} className="nav-icon" aria-label="GitHub">
              <IconBrandGithubFilled size={18} />
            </a>
          </span>
          <LinkButton href="#start" size="md" className="ml-1.5">
            {t.get}
          </LinkButton>
          <button type="button" className="nav-icon lg:hidden!" aria-expanded={open} aria-controls="menu" aria-label={open ? t.close : t.menu} onClick={() => setOpen(!open)}>
            {open ? <IconX size={20} /> : <IconMenu2 size={20} />}
          </button>
        </div>
      </div>
      <div id="menu" className="nav-sheet" inert={!open}>
        <div>
          {LINKS.map((id) => (
            <a key={id} href={`#${id}`} onClick={() => setOpen(false)}>
              {t[id]}
            </a>
          ))}
          <div className="mt-4 flex items-center justify-between border-t border-line pt-4 sm:hidden">
            <LanguageLinks locale={locale} className="-mx-3 flex flex-wrap" />
          </div>
          <div className="mt-2 flex gap-2 sm:hidden">
            <button type="button" className="nav-icon bg-subtle!" aria-label={t.theme} onClick={(event) => switchTheme(event.currentTarget)}>
              {dark ? <IconSun size={18} /> : <IconMoon size={18} />}
            </button>
            <a href={REPO} className="nav-icon bg-subtle!" aria-label="GitHub">
              <IconBrandGithubFilled size={18} />
            </a>
          </div>
        </div>
      </div>
    </header>
  )
}

