import type { ComboRun } from '@shared/model-combos'
import { useMemo } from 'react'
import { useI18n } from '../i18n'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import type { ComboInput } from './model-combos'
import { shortProviderLabel } from './provider-ui'

const SET_KEY = {
  'claude-ollama': 'comboSetClaudeOllama',
  'chatgpt-ollama': 'comboSetChatgptOllama',
  go: 'comboSetGo',
  ollama: 'comboSetOllama',
  'claude-go': 'comboSetClaudeGo',
  'step-ollama': 'comboSetStepOllama',
  claude: 'comboSetClaude',
  chatgpt: 'comboSetChatgpt',
  'claude-chatgpt': 'comboSetClaudeChatgpt',
  minimax: 'comboSetMinimax'
} as const

/** What the recommendations are made of: what is connected right now, and the words in the person's language. */
export function useComboInput(): ComboInput {
  const { t, locale } = useI18n()
  const providers = useAppStore((state) => state.providers)
  const settings = useSetupStore((state) => state.settingsV2)
  const statuses = useSetupStore((state) => state.statusesV2)
  return useMemo(
    () => ({
      providers,
      statuses,
      settings,
      names: {
        plans: t('session', 'comboPlans'),
        models: t('session', 'comboModels'),
        own: t('session', 'comboOwn'),
        set: (id) => t('session', SET_KEY[id]),
        parts: (brain, quick) => (quick ? t('session', 'comboParts', { brain, quick }) : brain),
        without: t('session', 'comboWithout'),
        either: (places) => new Intl.ListFormat(locale, { type: 'disjunction' }).format(places),
        // "5 of 5" is the rule here; only what fell short says how often.
        result: ({ reached, of, seconds }: ComboRun) =>
          reached === of ? t('session', 'comboSeconds', { seconds: seconds.toFixed(1) }) : t('session', 'comboResult', { reached, of, seconds: seconds.toFixed(1) }),
        provider: (provider) => shortProviderLabel(provider, t as never),
        untried: t('session', 'comboUntried'),
        local: t('session', 'comboLocal'),
        cliDefault: t('session', 'cliDefaultModel')
      }
    }),
    [locale, providers, settings, statuses, t]
  )
}
