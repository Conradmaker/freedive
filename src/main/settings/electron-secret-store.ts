import { safeStorage } from 'electron'
import type { SecretStore } from './store'
import {
  createSafeStorageSecretStore,
  isUnsafeStorageBackend,
  type SafeStorageLike
} from './secret-store-factory'

export { createSafeStorageSecretStore, isUnsafeStorageBackend }
export type { SafeStorageLike }

export function electronSecretStore(): SecretStore {
  return createSafeStorageSecretStore(safeStorage, process.platform)
}
