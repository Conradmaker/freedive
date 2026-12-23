import { useMemo } from 'react'
import { useT } from '../i18n'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import { comboGroups } from './model-combos'
import type { ModelGroup } from './model-list'
import { providerLabel } from './provider-ui'

const COMBO_KEY = {
  sure: ['comboSure', 'comboSureNote'],
  chatgpt: ['comboChatgpt', 'comboChatgptNote'],
  quickest: ['comboQuickest', 'comboQuickestNote'],
  step: ['comboStep', 'comboStepNote'],
  minimax: ['comboMinimax', 'comboMinimaxNote'],
  opencode: ['comboOpencode', 'comboOpencodeNote'],
  unbroken: ['comboUnbroken', 'comboUnbrokenNote'],
  private: ['comboPrivate', 'comboPrivateNote']
} as const

/** The recommended combinations for what is connected right now, in the person's language. */
export function useCombos(): ModelGroup[] {
  const t = useT()
  const providers = useAppStore((state) => state.providers)
  const settings = useSetupStore((state) => state.settingsV2)
  const statuses = useSetupStore((state) => state.statusesV2)
  return useMemo(
    () =>
      comboGroups({
        providers,
        statuses,
        settings,
        names: {
          best: t('session', 'comboBest'),
          more: t('session', 'comboMore'),
          subscribe: t('session', 'comboSubscribe'),
          subscribeMore: t('session', 'comboSubscribeMore'),
          name: (id) => t('session', COMBO_KEY[id][0]),
          note: (id) => t('session', COMBO_KEY[id][1]),
          parts: (brain, quick) => (quick ? t('session', 'comboParts', { brain, quick }) : brain),
          shares: (company) => t('session', 'comboShares', { company }),
          result: ({ reached, of, seconds }) => t('session', 'comboResult', { reached, of, seconds: seconds.toFixed(1) }),
          provider: (provider) => providerLabel(provider, t as never),
          untried: t('session', 'comboUntried'),
          cliDefault: t('session', 'cliDefaultModel')
        }
      }),
    [providers, settings, statuses, t]
  )
}
