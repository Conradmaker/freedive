import type { SecretStore } from './store'

export interface SafeStorageLike {
  isAsyncEncryptionAvailable(): Promise<boolean>
  getSelectedStorageBackend?: () => string
  encryptStringAsync(plain: string): Promise<Buffer>
  decryptStringAsync(data: Buffer): Promise<{ result: string }>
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
    isAvailable: async () => {
      if (!(await safe.isAsyncEncryptionAvailable())) return false
      if (platform === 'linux' && typeof safe.getSelectedStorageBackend === 'function') {
        try {
          if (isUnsafeStorageBackend(safe.getSelectedStorageBackend())) return false
        } catch {
          return false
        }
      }
      return true
    },
    encrypt: (plain) => safe.encryptStringAsync(plain),
    // Keys saved with the old sync API decrypt here too. `shouldReEncrypt` is left alone: the old
    // ciphertext keeps working, and the next save writes a fresh one.
    decrypt: async (data) => (await safe.decryptStringAsync(data)).result
  }
}
