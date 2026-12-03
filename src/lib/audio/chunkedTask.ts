/**
 * 長い計算を区切りごとに yield する Generator。
 * yield した箇所で中断・再開できるので、メインスレッドを長時間塞がずに実行できる。
 */
export type ChunkedTask<T> = Generator<void, T, void>

/** 1 回の連続実行で使う時間。超えたらイベントループへ処理を譲る */
const SLICE_BUDGET_MS = 8

const yieldToEventLoop = () =>
  new Promise<void>((resolve) => {
    // setTimeout はバックグラウンドタブで 1 秒単位に間引かれるため MessageChannel を使う
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
      channel.port1.close()
      resolve()
    }
    channel.port2.postMessage(null)
  })

const abortError = () => new DOMException('Aborted', 'AbortError')

/**
 * ChunkedTask を時間を区切って実行する。
 * signal が中断されると次の区切りで計算を止め、AbortError で reject する。
 */
export const runChunkedTask = async <T>(
  task: ChunkedTask<T>,
  signal?: AbortSignal,
): Promise<T> => {
  let sliceStartedAt = performance.now()
  for (;;) {
    if (signal?.aborted) {
      task.return(undefined as T)
      throw abortError()
    }
    const step = task.next()
    if (step.done) return step.value
    if (performance.now() - sliceStartedAt >= SLICE_BUDGET_MS) {
      await yieldToEventLoop()
      sliceStartedAt = performance.now()
    }
  }
}
