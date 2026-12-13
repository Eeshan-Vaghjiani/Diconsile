import { parseFile, tooLarge } from './core/parse'
import { reconcile } from './core/reconcile'
import { workbook, type Download } from './core/export'
import type { Input, Session } from './types'

export type Task =
  | { type: 'parse'; file: File }
  | { type: 'compare'; input: Input }
  | { type: 'export'; session: Session; kind: Download }

self.onmessage = async ({ data }: MessageEvent<Task>) => {
  try {
    if (data.type === 'parse') {
      if (data.file.size > 25 * 1024 * 1024) throw new Error(tooLarge)
      self.postMessage({ value: parseFile(data.file.name, await data.file.arrayBuffer()) })
    } else if (data.type === 'compare') {
      self.postMessage({ value: reconcile(data.input) })
    } else {
      const value = await workbook(data.session, data.kind)
      self.postMessage({ value }, { transfer: [value] })
    }
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Cannot process this file.' })
  }
}
