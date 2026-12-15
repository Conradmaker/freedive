import { contextBridge, ipcRenderer } from 'electron'
import type { BridgeEvent, FreediveBridge } from '@shared/bridge'

const invoke = ((channel: string, ...args: unknown[]) =>
  ipcRenderer.invoke(`freedive:${channel}`, ...args)) as FreediveBridge['invoke']

const bridge: FreediveBridge = {
  kind: 'electron',
  invoke,
  onEvent(listener: (event: BridgeEvent) => void): () => void {
    const handler = (_event: Electron.IpcRendererEvent, payload: BridgeEvent): void => {
      listener(payload)
    }
    ipcRenderer.on('freedive:event', handler)
    return () => ipcRenderer.removeListener('freedive:event', handler)
  }
}

contextBridge.exposeInMainWorld('freedive', bridge)
