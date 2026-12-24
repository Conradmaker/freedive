import type { ProviderDescriptor } from './provider'

/**
 * Services Freedive calls itself with their own key, one brain each, so several can be connected at once and hand over
 * to each other: flat-rate subscriptions that give their members a key first, then the popular APIs paid by use (`metered`). Addresses, key pages and terms come from each vendor's own documents
 * (read 2026-12-22; each address answered that day). OpenCode, opencodex and oh-my-pi connect these the same way,
 * by key: only their own apps have a browser sign-in, and Freedive does not borrow another app's client id.
 * Freedive calls the plan itself, with the plan's key. It does not send people through OpenCode for these.
 */
export interface PlanRegion {
  id: 'global' | 'china' | 'qwencloud'
  baseUrl: string
  /** Where a member makes the key. */
  keyUrl: string
  /** This plan's name on models.dev. */
  catalog: string
}

/** How a plan's models are told not to think: the parameter that switches it off (`reasoning_effort` lowers it everywhere). */
export type ThinkingSwitch = 'reasoning_effort' | 'enable_thinking' | 'thinking'

export interface PlanProvider {
  id: string
  /** Read two pictures in one request in our own runs: the screen, and a part of it magnified. */
  twoPictures?: true
  label: string
  company: string
  description: string
  /** The first is the default. A key belongs to one region. */
  regions: readonly [PlanRegion, ...PlanRegion[]]
  keyEnv: readonly string[]
  /** Pay-as-you-go keys of the same company start differently and do not work here. */
  keyPrefix?: string
  /**
   * Default model: the first of these the plan has. All see the screen; the order is the measured one (2026-12-23, six
   * whole goals on public pages with the plan's own key, reached and median time to the end): Ollama gemma4:31b 6/6 3.9 s,
   * deepseek-v4.1-flash 6/6 6.0 s, inkling-2-small 5/6 4.1 s, minimax-m3.1-flash 4/6; Step 5 6/6 5.8 s, 3.7 Flash 6/6
   * 20.8 s; MiniMax DeepSeek-Flash 6/6 9.1 s, M3.1-Flash 5/6 8.3 s. The Alibaba plans
   * forbid scripted use and Kimi was not signed in, so theirs are only the vendor's own quick models.
   */
  preferred: readonly [string, ...string[]]
  /** 'openrouter': its own `reasoning` parameter, which the adapter sends by the address. */
  thinkingOff: ThinkingSwitch | 'openrouter'
  /**
   * Asked for JSON, the plan writes the whole answer before it sends a word of it. Without that it streams, and this effort is its
   * least: Step 5 sends its first words after 0.4–0.5 s and not after 1.6–2.9 s, and is through at the same time (2026-12-25).
   * There "none" means nothing outside JSON mode: it thinks for two to four seconds.
   */
  streamsAt?: string
  /** `/models` answers anyone, so it does not say whether the key is right. */
  openList?: boolean
  /** Asked with one word to check the key, where a model that does not exist is refused before the key is looked at. */
  keyCheckModel?: string
  /** Paid by use, or free within a limit: no subscription. */
  metered?: true
  /** The plan's terms allow only use with a person in front of it, no scripts or batches. */
  interactiveOnly?: boolean
  docsUrl: string
}

export const PLAN_PROVIDERS: readonly PlanProvider[] = [
  {
    id: 'plan-step',
    twoPictures: true,
    label: 'StepFun Step Plan',
    company: 'StepFun',
    description: 'Your Step Plan subscription, with its own key.',
    regions: [
      {
        id: 'global',
        baseUrl: 'https://api.stepfun.ai/step_plan/v1',
        keyUrl: 'https://platform.stepfun.ai/interface-key',
        catalog: 'stepfun-ai-step-plan'
      },
      {
        id: 'china',
        baseUrl: 'https://api.stepfun.com/step_plan/v1',
        keyUrl: 'https://platform.stepfun.com/interface-key',
        catalog: 'stepfun-step-plan'
      }
    ],
    keyEnv: ['STEPFUN_API_KEY'],
    preferred: ['step-5', 'step-3.7-flash'],
    thinkingOff: 'reasoning_effort',
    streamsAt: 'low',
    docsUrl: 'https://platform.stepfun.ai/docs/en/step-plan/overview'
  },
  {
    id: 'plan-alibaba',
    label: 'Alibaba Token Plan',
    company: 'Alibaba',
    description: 'Your Token Plan subscription (Qwen, GLM, Kimi, DeepSeek), with its own key.',
    regions: [
      {
        id: 'global',
        baseUrl: 'https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1',
        keyUrl: 'https://modelstudio.console.alibabacloud.com/ap-southeast-1/subscription/token-plan',
        catalog: 'alibaba-token-plan'
      },
      {
        id: 'qwencloud',
        baseUrl: 'https://token-plan.maas.qwencloudapi.com/compatible-mode/v1',
        keyUrl: 'https://home.qwencloud.com/api-keys',
        catalog: 'alibaba-token-plan'
      },
      {
        id: 'china',
        baseUrl: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
        keyUrl: 'https://bailian.console.aliyun.com/cn-beijing?tab=plan',
        catalog: 'alibaba-token-plan-cn'
      }
    ],
    keyEnv: ['ALIBABA_TOKEN_PLAN_API_KEY'],
    keyPrefix: 'sk-sp-',
    preferred: ['qwen3.8-flash', 'qwen3.6-flash', 'qwen3.7-plus'],
    thinkingOff: 'enable_thinking',
    interactiveOnly: true,
    docsUrl: 'https://www.alibabacloud.com/help/en/model-studio/token-plan-overview'
  },
  {
    id: 'plan-alibaba-coding',
    label: 'Alibaba Coding Plan',
    company: 'Alibaba',
    description: 'Your Coding Plan subscription, with its own key.',
    regions: [
      {
        id: 'global',
        baseUrl: 'https://coding-intl.dashscope.aliyuncs.com/v1',
        keyUrl: 'https://modelstudio.console.alibabacloud.com/ap-southeast-1/subscription/overview',
        catalog: 'alibaba-coding-plan'
      },
      {
        id: 'china',
        baseUrl: 'https://coding.dashscope.aliyuncs.com/v1',
        keyUrl: 'https://bailian.console.aliyun.com/cn-beijing?tab=plan',
        catalog: 'alibaba-coding-plan-cn'
      }
    ],
    keyEnv: ['ALIBABA_CODING_PLAN_API_KEY'],
    keyPrefix: 'sk-sp-',
    preferred: ['qwen3.7-plus', 'qwen3.6-plus'],
    thinkingOff: 'enable_thinking',
    openList: true,
    interactiveOnly: true,
    docsUrl: 'https://www.alibabacloud.com/help/en/model-studio/coding-plan'
  },
  {
    id: 'plan-minimax',
    twoPictures: true,
    label: 'MiniMax M Plan',
    company: 'MiniMax',
    description: 'Your M Plan subscription, with its own key.',
    regions: [
      {
        id: 'global',
        baseUrl: 'https://api.minimax.io/v1',
        keyUrl: 'https://platform.minimax.io/console/plan',
        catalog: 'minimax-coding-plan'
      },
      {
        id: 'china',
        baseUrl: 'https://api.minimax.cn/v1',
        keyUrl: 'https://platform.minimax.cn/console/plan',
        catalog: 'minimax-cn-coding-plan'
      }
    ],
    keyEnv: ['MINIMAX_API_KEY'],
    keyPrefix: 'sk-cp-',
    preferred: ['DeepSeek-Flash', 'MiniMax-M3.1-Flash', 'MiniMax-M4'],
    thinkingOff: 'thinking',
    docsUrl: 'https://platform.minimax.io/docs/m-plan/intro'
  },
  {
    id: 'plan-ollama',
    twoPictures: true,
    label: 'Ollama Cloud',
    company: 'Ollama',
    description: "Ollama's cloud models with an ollama.com key, nothing to install.",
    regions: [
      { id: 'global', baseUrl: 'https://ollama.com/v1', keyUrl: 'https://ollama.com/settings/keys', catalog: 'ollama-cloud' }
    ],
    keyEnv: ['OLLAMA_API_KEY'],
    preferred: ['gemma4:31b', 'deepseek-v4.1-flash:1214', 'deepseek-v4.1-flash', 'inkling-2-small'],
    thinkingOff: 'reasoning_effort',
    openList: true,
    docsUrl: 'https://docs.ollama.com/cloud'
  },
  {
    id: 'plan-kimi',
    label: 'Kimi Code',
    company: 'Moonshot AI',
    description: 'Your Kimi membership, with a key from the Kimi Code console.',
    regions: [
      {
        id: 'global',
        baseUrl: 'https://api.kimi.ai/coding/v1',
        keyUrl: 'https://www.kimi.ai/code/console',
        catalog: 'kimi-code-plan-global'
      },
      {
        id: 'china',
        baseUrl: 'https://api.kimi.com/coding/v1',
        keyUrl: 'https://www.kimi.com/code/console',
        catalog: 'kimi-code-plan-cn'
      }
    ],
    keyEnv: ['KIMI_API_KEY'],
    preferred: ['kimi-for-coding', 'k3.2-flash'],
    thinkingOff: 'reasoning_effort',
    docsUrl: 'https://www.kimi.com/code/docs/en/kimi-code/models.html'
  },
  // Paid by use (addresses, and how each refuses a wrong key, tried 2026-12-24; models from models.dev that day). The order
  // of `preferred` is by our runs with the same models elsewhere; none of these was run with a key of its own.
  metered({
    id: 'api-openrouter',
    label: 'OpenRouter',
    description: 'Hundreds of models with one key, some of them free.',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyUrl: 'https://openrouter.ai/settings/keys',
    catalog: 'openrouter',
    keyEnv: ['OPENROUTER_API_KEY'],
    keyPrefix: 'sk-or-',
    preferred: ['google/gemma-4-31b-it', 'deepseek/deepseek-v4.1-flash-1214', 'openai/gpt-6-luna'],
    thinkingOff: 'openrouter',
    openList: true,
    docsUrl: 'https://openrouter.ai/docs/quickstart'
  }),
  metered({
    id: 'api-deepseek',
    label: 'DeepSeek',
    description: 'DeepSeek Flash on your own key.',
    baseUrl: 'https://api.deepseek.com/v1',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    catalog: 'deepseek',
    keyEnv: ['DEEPSEEK_API_KEY'],
    preferred: ['deepseek-flash'],
    thinkingOff: 'thinking',
    docsUrl: 'https://api-docs.deepseek.com'
  }),
  metered({
    id: 'api-xai',
    label: 'xAI',
    description: 'Grok on your own key.',
    baseUrl: 'https://api.x.ai/v1',
    keyUrl: 'https://console.x.ai',
    catalog: 'xai',
    keyEnv: ['XAI_API_KEY'],
    keyPrefix: 'xai-',
    preferred: ['grok-4.7'],
    thinkingOff: 'reasoning_effort',
    docsUrl: 'https://docs.x.ai'
  }),
  metered({
    id: 'api-meta',
    label: 'Meta',
    description: 'Muse on your own key.',
    baseUrl: 'https://api.meta.ai/v1',
    keyUrl: 'https://dev.meta.ai/api-keys',
    catalog: 'meta',
    keyEnv: ['META_MODEL_API_KEY'],
    preferred: ['muse-ember-1.1', 'muse-ember-1.0'],
    thinkingOff: 'reasoning_effort',
    docsUrl: 'https://dev.meta.ai/docs'
  }),
  metered({
    // The pay-as-you-go API. Z.ai's Coding Plan allows only the tools it names, so its address is not offered.
    id: 'api-zai',
    label: 'Z.ai',
    description: 'GLM on your own key.',
    baseUrl: 'https://api.z.ai/api/paas/v4',
    keyUrl: 'https://z.ai/manage-apikey/apikey-list',
    catalog: 'zai',
    keyEnv: ['ZAI_API_KEY', 'ZHIPU_API_KEY'],
    preferred: ['glm-5.3-flash', 'glm-5.4'],
    thinkingOff: 'thinking',
    docsUrl: 'https://docs.z.ai'
  }),
  metered({
    id: 'api-mistral',
    label: 'Mistral',
    description: 'Mistral on your own key.',
    baseUrl: 'https://api.mistral.ai/v1',
    keyUrl: 'https://console.mistral.ai/api-keys',
    catalog: 'mistral',
    keyEnv: ['MISTRAL_API_KEY'],
    preferred: ['mistral-5-flash', 'mistral-5-nano'],
    thinkingOff: 'reasoning_effort',
    docsUrl: 'https://docs.mistral.ai'
  }),
  metered({
    id: 'api-groq',
    label: 'Groq',
    description: 'Open models on very fast chips.',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyUrl: 'https://console.groq.com/keys',
    catalog: 'groq',
    keyEnv: ['GROQ_API_KEY'],
    keyPrefix: 'gsk_',
    preferred: ['qwen/qwen3.8-27b'],
    thinkingOff: 'reasoning_effort',
    docsUrl: 'https://console.groq.com/docs'
  }),
  metered({
    id: 'api-cerebras',
    label: 'Cerebras',
    description: 'Open models on very fast chips.',
    baseUrl: 'https://api.cerebras.ai/v1',
    keyUrl: 'https://cloud.cerebras.ai',
    catalog: 'cerebras',
    keyEnv: ['CEREBRAS_API_KEY'],
    keyPrefix: 'csk-',
    preferred: ['inkling-2-small', 'qwen-3.8-27b'],
    thinkingOff: 'reasoning_effort',
    docsUrl: 'https://inference-docs.cerebras.ai'
  }),
  metered({
    id: 'api-nvidia',
    label: 'NVIDIA',
    description: 'Open models, free to try.',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    keyUrl: 'https://build.nvidia.com/settings/api-keys',
    catalog: 'nvidia',
    keyEnv: ['NVIDIA_API_KEY'],
    keyPrefix: 'nvapi-',
    preferred: ['thinkingmachines/inkling-2-small', 'qwen/qwen4-35b-a3b', 'z-ai/glm-5.3-flash'],
    thinkingOff: 'reasoning_effort',
    openList: true,
    // It answers 404 for an unknown model whatever the key, and 403 for a wrong key once the model exists.
    keyCheckModel: 'qwen/qwen4-35b-a3b',
    docsUrl: 'https://docs.api.nvidia.com/nim/'
  })
]

/** A service with one address, named after its company. */
function metered({ baseUrl, keyUrl, catalog, ...service }: Omit<PlanProvider, 'company' | 'regions' | 'metered'> & Omit<PlanRegion, 'id'>): PlanProvider {
  return { ...service, company: service.label, regions: [{ id: 'global', baseUrl, keyUrl, catalog }], metered: true }
}

export function planProvider(id: string): PlanProvider | undefined {
  return PLAN_PROVIDERS.find((plan) => plan.id === id)
}

/** The region in use. An address the plan does not list counts as none, so a plan's key only ever goes to its own hosts. */
export function planRegion(plan: PlanProvider, baseUrl?: string): PlanRegion {
  const wanted = baseUrl?.trim().replace(/\/+$/, '')
  return plan.regions.find((region) => region.baseUrl === wanted) ?? plan.regions[0]
}

export const PLAN_DESCRIPTORS: readonly ProviderDescriptor[] = PLAN_PROVIDERS.map((plan) => ({
  id: plan.id,
  label: plan.label,
  kind: 'turn',
  transport: 'http',
  description: plan.description,
  defaultModel: plan.preferred[0],
  models: [...plan.preferred],
  capabilities: {
    vision: true,
    streaming: true,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: true,
    requiresCli: false,
    ...(plan.twoPictures ? { closeUp: true } : {})
  },
  docsUrl: plan.docsUrl
}))
