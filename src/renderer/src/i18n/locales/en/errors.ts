/** English `errors` namespace — source of truth for the Dictionary type. */
export const errors = {
    generic: 'Something went wrong. Please try again.',
    providerUnreachable: 'Could not reach {provider}.',
    providerUnauthenticated: 'Sign-in failed for {provider}. Check your key or login.',
    keyStorageUnavailable: 'Secure storage is unavailable. Set the key via environment variable instead.',
    permissionDenied: '{permission} is denied. Open System Settings to grant it.',
    unknownCommand: 'Unknown command: {command}'
} as const
