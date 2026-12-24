import type { Metadata } from 'next'
import { Buddy } from '@/components/brand/Buddy'
import { LinkButton } from '@/components/ui/Button'
import { inter } from './fonts'
import { FIRST } from './first'
import './globals.css'

export const metadata: Metadata = { title: 'Not found · Freedive', robots: { index: false } }

/** Outside every language, so in English. */
export default function NotFound(): React.JSX.Element {
  return (
    <html lang="en" className={inter.variable} data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: FIRST }} />
      </head>
      <body>
        <main className="hero grid min-h-svh place-items-center">
          <div className="hero-water h-full!" aria-hidden="true" />
          <div className="wrap relative flex flex-col items-center text-center">
            <Buddy mood="paused" size={112} />
            <h1 className="display-2 mt-6">Nothing down here.</h1>
            <p className="lead mt-3">This page does not exist, or it moved.</p>
            <LinkButton href="/" className="mt-8">
              Back to the surface
            </LinkButton>
          </div>
        </main>
      </body>
    </html>
  )
}
