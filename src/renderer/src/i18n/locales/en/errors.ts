/** English `errors` namespace — source of truth for the Dictionary type. */
export const errors = {
    generic: 'Something went wrong. Please try again.',
    providerUnreachable: 'Could not reach {provider}.',
    providerUnauthenticated: 'Sign-in failed for {provider}. Check your key or login.',
    keyStorageUnavailable: 'Secure storage is unavailable. Set the key via environment variable instead.',
    permissionDenied: '{permission} is denied. Open System Settings to grant it.',
    unknownCommand: 'Unknown command: {command}',
    providerUnknown: 'Unknown provider: {provider}',
    providerDemoReady: 'Offline demo provider is always available',
    providerReady: '{provider} verified — key accepted',
    keyMissing: 'No API key. Add one in Providers or set the matching environment variable.',
    keyPresentUnverified: 'API key configured (not verified)',
    compatibleBaseUrlMissing: 'Set a base URL for the compatible endpoint.',
    compatibleReady: 'Compatible endpoint responded',
    cliMissing: '{provider} CLI not found. Install it or browse to the executable. Docs: {docsUrl}',
    cliError: '{provider} CLI failed to run. See the details below.',
    cliNotLoggedIn: '{provider} is installed but not signed in. Run its login command first.',
    cliReady: '{provider} ready'
} as const
