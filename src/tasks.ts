import type { Task } from './worker'
import type { Book, Report } from './types'

type Replies = { parse: Book; compare: Report; export: ArrayBuffer }

export function run<T extends Task>(task: T, signal: AbortSignal) {
  return new Promise<Replies[T['type']]>((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    const stop = () => {
      worker.terminate()
      signal.removeEventListener('abort', abort)
    }
    const abort = () => {
      stop()
      reject(signal.reason)
    }
    signal.addEventListener('abort', abort)
    worker.onmessage = ({ data }) => {
      stop()
      if (data.error) reject(new Error(data.error))
      else resolve(data.value)
    }
    worker.onerror = () => {
      stop()
      reject(new Error('Processing failed. Check the file or try a smaller worksheet.'))
    }
    worker.postMessage(task)
  })
}

export function download(name: string, data: BlobPart, type: string) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(new Blob([data], { type }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1500)
}
