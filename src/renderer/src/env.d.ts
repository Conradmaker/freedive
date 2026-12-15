/// <reference types="vite/client" />
import type { FreediveBridge } from '@shared/bridge'

declare global {
  interface Window {
    freedive: FreediveBridge
  }
}

export {}
