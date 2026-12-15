import type { SecretStore } from './store'

export interface SafeStorageLike {
  isEncryptionAvailable(): boolean
  getSelectedStorageBackend?: () => string
  encryptString(plain: string): Buffer
  decryptString(data: Buffer): string
}

/**
 * Linux's `basic_text` backend stores secrets in plain text via libsecret's
 * fallback ("plaintext" keyring). Treating it as unavailable enforces the
 * never-store-plaintext rule (TASK-26 §6.1 P0-4).
 */
export function isUnsafeStorageBackend(backend: string | undefined | null): boolean {
  return backend === 'basic_text'
}

export function createSafeStorageSecretStore(
  safe: SafeStorageLike,
  platform: NodeJS.Platform = process.platform
): SecretStore {
  return {
    isAvailable: () => {
      if (!safe.isEncryptionAvailable()) return false
      if (platform === 'linux' && typeof safe.getSelectedStorageBackend === 'function') {
        try {
          if (isUnsafeStorageBackend(safe.getSelectedStorageBackend())) return false
        } catch {
          return false
        }
      }
      return true
    },
    encrypt: (plain) => safe.encryptString(plain),
    decrypt: (data) => safe.decryptString(data)
  }
}
