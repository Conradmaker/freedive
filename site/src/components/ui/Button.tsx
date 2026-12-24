import type { ComponentProps } from 'react'
import { cx } from '@/lib/cx'

const BASE =
  'group/button inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium tracking-[-0.01em] transition-[transform,background-color,box-shadow,color] duration-200 ease-fd active:scale-[0.97]'

const LOOK = {
  primary: 'bg-primary text-on-primary hover:bg-[color-mix(in_srgb,var(--aui-primary)_86%,var(--fd-accent))] shadow-[inset_0_1px_0_rgb(255_255_255/0.16)]',
  quiet: 'bg-card text-ink shadow-card hover:bg-[color-mix(in_srgb,var(--site-card)_96%,var(--aui-ink))] in-data-[theme=dark]:bg-white/12 in-data-[theme=dark]:hover:bg-white/18'
} as const

const SIZE = { md: 'h-10 px-4 text-[14px]', lg: 'h-13 px-6 text-[16px]' } as const

export function LinkButton({ look = 'primary', size = 'lg', className, ...rest }: ComponentProps<'a'> & { look?: keyof typeof LOOK; size?: keyof typeof SIZE }): React.JSX.Element {
  return <a className={cx(BASE, LOOK[look], SIZE[size], className)} {...rest} />
}
