/**
 * Screen rebuild additions (TASK-33). Kept in one file per locale direction
 * so en stays the source of truth: en namespaces spread these objects, zh/ja/hi
 * reuse them as non-empty fallbacks, and ko supplies full Korean copy.
 */

export const providersExt = {
    'descriptors.demo.label': 'Demo (offline)',
    'descriptors.demo.description':
        "Try everything with no key. It rehearses only and never touches your screen.",
    'descriptors.openai.label': 'OpenAI (API key)',
    'descriptors.openai.description':
        "GPT models with your own OpenAI API key, billed per use.",
    'descriptors.anthropic.label': 'Anthropic (API key)',
    'descriptors.anthropic.description': "Claude models with your own Anthropic API key, billed per use.",
    'descriptors.gemini.label': 'Google Gemini (API key)',
    'descriptors.gemini.description':
        "Gemini models with a Google AI Studio key. Separate from your Google subscription.",
    'descriptors.openai-compatible.label': 'OpenAI-compatible (Base URL)',
    'descriptors.openai-compatible.description':
        "Any OpenAI-style server: Ollama, LM Studio, vLLM or OpenRouter. Local servers keep everything on your machine.",
    'descriptors.openai-realtime.label': 'OpenAI Realtime (WebSocket)',
    'descriptors.openai-realtime.description':
        "Talk naturally. Streams your voice and screen live over one connection.",
    'descriptors.cli-codex.label': 'Codex CLI (ChatGPT subscription)',
    'descriptors.cli-codex.description':
        "Uses your ChatGPT plan through the codex CLI you're signed in to. No API billing.",
    'descriptors.cli-claude.label': 'Claude Code CLI (Claude subscription)',
    'descriptors.cli-claude.description':
        "Uses your Claude plan through the claude CLI you're signed in to. No API billing.",
    'descriptors.cli-antigravity.label': 'Antigravity CLI (Google subscription)',
    'descriptors.cli-antigravity.description': "Uses your Google account through the agy CLI you're signed in to. No API billing.",
    searchPlaceholder: 'Search providers',
    filterAll: 'All',
    filterLabel: 'Provider categories',
    emptyTitle: 'No providers match',
    emptyBody: 'Try another name or category.',
    clearSearch: 'Clear search',
    loading: 'Loading providers…',
    loadError: 'Could not load providers.',
    checkError: 'Some provider checks failed. Try again.',
    selectAction: 'Select',
    settingsAction: 'Settings',
    closeDetails: 'Close details',
    modelsCount: 'Models',
    retryCheck: 'Retry',
    keyReplacePlaceholder: '••••••••••••••••  (replace key)',
    keyShowLabel: 'Show password',
    keyHideLabel: 'Hide password',
    localServerDetectedTitle: 'Local server detected',
    localServerUseAction: 'Use detected endpoint',
} as const

export const doctorExt = {
    sttConsentRequired:
        'Local speech model {model} needs your consent before download. Turn on speech model download consent in Settings.',
    sttError: 'Speech model {model} could not be loaded: {error}',
    sttLoading: 'Loading speech model {model}…',
    sttCached: 'Speech model {model} is downloaded and ready offline.',
    sttLoaded: 'Speech model {model} is loaded on this device.',
    sttCacheIncomplete:
        'Speech model {model} cache is incomplete ({cacheState}). Turn on download consent in Settings to repair it.',
    sttNotDownloadedConsented: 'Speech model {model} is not downloaded yet and will download on first use.',
    sttNotDownloaded:
        'Speech model {model} is not downloaded. Turn on speech model download consent in Settings to use local speech-to-text.',
    metaOs: '{os} · {arch} · {release}',
    metaInput: 'Input: {driver}',
    metaCapture: 'Capture: {driver}',
    metaInputNoInject: 'Dry run never injects input',
    recheck: 'Recheck',
    fix: 'Fix',
    rechecking: 'Checking again…',
    checksChanged: 'Checks updated.',
    summaryLabel: 'Environment summary',
} as const

export const settingsExt = {
    bargeInLabel: 'Interrupting Freedive',
    bargeInDesc: 'Choose how speaking over Freedive while it talks is handled.',
    bargeInAuto: 'Real speech only',
    bargeInAutoDesc: 'Ignore echo from Freedive’s own voice; real speech interrupts and corrects the reply.',
    bargeInAlways: 'Stop at voice start',
    bargeInAlwaysDesc: 'Stop speaking as soon as voice activity starts.',
    bargeInOff: 'Do not interrupt',
    bargeInOffDesc: 'Ignore normal transcription for interruptions; stop phrases still work.',
    sttConsentLabel: 'Allow local speech model download',
    sttConsentDesc:
        'Download the Whisper model once for on-device transcription. If off, Freedive asks with a system dialog at download time. Already downloaded models keep working offline until deleted; turning this off does not delete the cache.',
    savedLabel: 'Saved',
    savingLabel: 'Saving…',
    saveFailed: 'Could not save this change.',
    sectionVoiceDesc: 'Speech recognition, voice output and interruption behavior.',
    sectionSafetyDesc: 'When it asks, and when it stops.',
    sectionPrivacyDesc: 'Capture rate, capture size and excluded apps.',
    sectionShortcutsDesc: 'Global shortcuts for talking to Freedive.',
    sectionAdvancedDesc: 'Streaming intent, about Freedive and onboarding.',
    sectionGeneralDesc: 'Theme, action pacing and motion.',
    sectionLanguageSubtitle: 'Switching applies instantly everywhere.',
    excludedAppsRemove: 'Remove {app}',
    excludedAppsAddMore: 'Add more…',
    excludedAppsLimit: 'Up to {max} at a time.',
    unitSecondsShort: 's',
    unitMinutesShort: 'min',
    maxStepsLabel: 'Steps per request',
    maxStepsDesc: 'How many steps it can take before checking in with you (1–25).',
    customInstructionsLabel: 'Custom instructions',
    customInstructionsDesc: 'Default preferences for every session (for example preferred apps or keyboard shortcuts). Safety policy always overrides these.',
    customInstructionsPlaceholder: 'e.g. Use Apple Mail for email. Prefer keyboard shortcuts over mouse drags.',
} as const

export const onboardingExt = {
    stepMode: 'Mode',
    stepReview: 'Review',
    modeStepTitle: 'How should Freedive start?',
    modeStepSubtitle: 'Choose a starting mode. You can switch any time from the readiness bar.',
    modeRowTitle: 'Start mode',
    modeDriveUnavailable: 'Drive is unavailable until these are ready:',
    disclosureLink: 'What leaves your computer',
    reviewTitle: 'Review your setup',
    reviewSubtitle: 'Check these before you start. You can change them later in Settings and Providers.',
    permissionsCardSubtitle: 'Access summary and permission status.',
    providerCardSubtitle: 'Active provider and saved connections.',
    changeMode: 'Change mode',
    selectedMode: 'Selected mode',
    modeNeedsSetup: 'Needs setup',
    modeReady: 'Ready',
    existingRemaining: 'Remaining tasks',
    summaryNow: 'Ready to start',
    scenarioDefault: 'Default',
    scenarioApproval: 'Approval (Send the email)',
    scenarioComplete: 'Complete (scroll down)',
    scenarioPartial: 'Partial transcript',
    scenarioError: 'Error + Retry',
    scenarioSteer: 'Steer mid-turn',
    scenarioDoneAsked: 'Done — asked',
    scenarioDoneUnverified: 'Done — unverified',
    scenarioDoneStopped: 'Done — stopped',
} as const

export const hudExt = {
    approvalWaitingCount: 'Approval waiting · {count}',
    openAction: 'Open',
    quickHintIdle: 'Type a message or press Talk',
    quickHintListening: 'Listening — speak now',
    quickHintSending: 'Sending…',
    quickHintError: 'Could not send — try again',
    quickHintApproval: 'Waiting for your approval',
    takeOverActive: 'You have control',
    quickPanelTitle: 'Quick panel',
    panelPlaceholder: 'Ask, or just start talking',
    muteMic: 'Mute mic',
    unmuteMic: 'Turn on mic',
    voiceHint: 'voice',
    focusedField: 'Focused field',
    dismissAnnotation: 'Dismiss annotation',
} as const

export const sessionExt = {
    activityProviderTimeout: 'Provider timed out (recoverable)',
    activityApprovalExpired: 'Approval expired',
    activityPlanningNext: 'Planning next actions',
    activityActionsPlanned_one: '{count} action planned',
    activityActionsPlanned_other: '{count} actions planned',
    demoHeldDraft: 'Held the draft after your steer.',
    localizeFailure: 'Could not finish the requested action.',
    steerHint: 'steer next step',
    latencyUnderBudget: '{ms} ms under',
    latencyOverBudget: '{ms} ms over',
    voiceToggleShortcut: 'Toggle voice listening',
} as const

export const commonExt = {
    starting: 'Starting Freedive…',
    unknown: 'Unknown',
    open: 'Open',
    change: 'Change',
    dismissNotice: 'Dismiss',
    durationSeconds: '{count}s',
    toastLoadStateFailed: 'Could not load app state: {error}',
    toastSettingsSaveFailed: 'Settings were not saved: {error}',
    toastSendFailed: 'Could not send: {error}',
    toastStartSessionFailed: 'Could not start session: {error}',
    toastStopFailed: 'Could not stop: {error}',
    toastApprovalFailed: 'Could not send approval: {error}',
    toastListeningFailed: 'Could not start listening: {error}',
    toastMicUnavailable: 'Microphone unavailable: {error}',
    toastCheckFailed: 'Check failed: {error}',
    toastDoctorFailed: 'Doctor failed: {error}',
} as const
