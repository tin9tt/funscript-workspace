import { runChunkedTask, type ChunkedTask } from './chunkedTask'

function* countTo(
  limit: number,
  counter: { value: number },
): ChunkedTask<number> {
  for (let i = 0; i < limit; i++) {
    counter.value++
    yield
  }
  return counter.value
}

describe('runChunkedTask', () => {
  it('runs the task to its result', async () => {
    await expect(runChunkedTask(countTo(1000, { value: 0 }))).resolves.toBe(
      1000,
    )
  })

  it('stops computing once aborted', async () => {
    const controller = new AbortController()
    const counter = { value: 0 }
    function* slow(): ChunkedTask<void> {
      for (;;) {
        counter.value++
        const until = performance.now() + 1
        while (performance.now() < until) {}
        yield
      }
    }
    const running = runChunkedTask(slow(), controller.signal)
    await new Promise((resolve) => setTimeout(resolve, 30))
    controller.abort()
    await expect(running).rejects.toMatchObject({ name: 'AbortError' })
    const stoppedAt = counter.value
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(counter.value).toBe(stoppedAt)
  })
})
