import type { SeAnalysis } from '@/lib/audio'

const time = (frame: number, rate: number) => {
  const seconds = Math.round((frame / rate) * 100) / 100
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(2).padStart(5, '0')}`
}

export const AudioAlignmentDetails = ({
  analysis,
}: {
  analysis: SeAnalysis
}) => {
  const { alignment, comparableRanges } = analysis
  const { sampleRate, segments } = alignment
  const frames = analysis.normal.pcm.frameCount
  const duration = analysis.normal.pcm.duration
  const comparable =
    comparableRanges.reduce(
      (sum, r) => sum + r.mainEndFrame - r.mainStartFrame,
      0,
    ) / sampleRate
  return (
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer text-gray-600">
        同期の詳細 · {segments.length}区間
      </summary>
      <div className="mt-2 space-y-2">
        <p>同期タイムライン（灰色：比較不能）</p>
        <div
          className="relative h-3 overflow-hidden rounded bg-gray-300 dark:bg-gray-700"
          role="img"
          aria-label="同期できた区間と比較不能区間"
        >
          {comparableRanges.map((r, i) => (
            <span
              key={i}
              className="absolute h-full bg-blue-500"
              style={{
                left: `${(100 * r.mainStartFrame) / frames}%`,
                width: `${(100 * (r.mainEndFrame - r.mainStartFrame)) / frames}%`,
              }}
            />
          ))}
        </div>
        <div className="flex justify-between">
          <span>0:00</span>
          <span>{time(frames, sampleRate)}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr>
                <th>区間</th>
                <th>メイン音源の時刻（比較可能範囲）</th>
                <th>Offset</th>
                <th>信頼性</th>
              </tr>
            </thead>
            <tbody>
              {segments.map((s, i) => {
                const range = comparableRanges.find(
                  (r) =>
                    r.mainStartFrame >= s.mainStartFrame &&
                    r.mainEndFrame <= s.mainEndFrame,
                )
                return (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>
                      {time(
                        range?.mainStartFrame ?? s.mainStartFrame,
                        sampleRate,
                      )}{' '}
                      ～{' '}
                      {time(range?.mainEndFrame ?? s.mainEndFrame, sampleRate)}
                    </td>
                    <td title={`${s.offsetFrames.toFixed(3)} frames`}>
                      {((1000 * s.offsetFrames) / sampleRate).toFixed(3)} ms
                    </td>
                    <td
                      title={`${s.measurementCount}測定、ばらつき ${s.spreadFrames.toFixed(3)} frames`}
                    >
                      相関 {s.confidence.toFixed(3)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p>
          比較可能：{comparable.toFixed(2)}秒 / {duration.toFixed(2)}秒（
          {duration ? ((100 * comparable) / duration).toFixed(1) : '0'}%）
        </p>
        <p>
          補正方式：区間別・小数サンプル補正。境界は250msの検証窓で確認できた範囲を表示しています。
        </p>
        {alignment.driftDetected && (
          <p>連続的な時間差の変動を検出した範囲は比較対象外です。</p>
        )}
      </div>
    </details>
  )
}
