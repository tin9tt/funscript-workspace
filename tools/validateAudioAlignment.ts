/** bun tools/validateAudioAlignment.ts <main audio> <reference audio> [report.json]
 * 外部音源を ffmpeg でデコード。検証音源・生成 PCM は保存しない。
 */
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createPcmAudio } from '../src/lib/audio/pcm'
import { analyzeSeLayers } from '../src/lib/audio/seAnalysis'
import { createFractionalReader } from '../src/lib/audio/fractionalDelay'

const [mainPath, referencePath, output] = process.argv.slice(2)
if (!mainPath || !referencePath)
  throw new Error('Specify main and reference audio paths')
const decode = (path: string) => {
  const start = performance.now()
  const data = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      path,
      '-f',
      'f32le',
      '-acodec',
      'pcm_f32le',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-',
    ],
    { maxBuffer: 2 ** 30 },
  )
  const samples = new Float32Array(
    data.buffer,
    data.byteOffset,
    data.byteLength / 4,
  )
  const left = new Float32Array(samples.length / 2),
    right = new Float32Array(samples.length / 2)
  for (let i = 0; i < left.length; i++) {
    left[i] = samples[i * 2]
    right[i] = samples[i * 2 + 1]
  }
  return {
    pcm: createPcmAudio([left, right], 44100),
    ms: performance.now() - start,
  }
}
const main = decode(mainPath),
  reference = decode(referencePath)
let longestTick = 0,
  previous = performance.now(),
  maxRss = process.memoryUsage().rss
const timer = setInterval(() => {
  const now = performance.now()
  longestTick = Math.max(longestTick, now - previous)
  previous = now
  maxRss = Math.max(maxRss, process.memoryUsage().rss)
}, 16)
let lastStage = ''
const start = performance.now()
const analysis = await analyzeSeLayers(
  main.pcm,
  reference.pcm,
  undefined,
  (p) => {
    if (p.stage !== lastStage) {
      console.error(p.stage)
      lastStage = p.stage
    }
  },
)
clearInterval(timer)
const totalMs = performance.now() - start
const rms = [135, 165, 180, 240, 300, 450, 600, 720, 840, 900].map((time) => {
  const start = time * main.pcm.sampleRate,
    end = start + 2 * main.pcm.sampleRate
  const segment = analysis.alignment.segments.find(
    (s) => s.mainStartFrame <= start && end <= s.mainEndFrame,
  )
  if (
    !segment ||
    !analysis.comparableRanges.some(
      (r) => r.mainStartFrame <= start && end <= r.mainEndFrame,
    )
  )
    return { time, comparable: false }
  const readers = [
    createFractionalReader(0),
    createFractionalReader(Math.round(segment.offsetFrames)),
    createFractionalReader(segment.offsetFrames),
  ]
  if (
    !readers.every(
      (reader) =>
        start + reader.integerShift - reader.radius >= 0 &&
        end + reader.integerShift + reader.radius <= reference.pcm.frameCount,
    )
  ) {
    return { time, comparable: false }
  }
  const energy = [0, 0, 0]
  let mainEnergy = 0
  for (const channel of ['left', 'right'] as const)
    for (let i = start; i < end; i++) {
      mainEnergy += main.pcm[channel][i] ** 2
      for (let j = 0; j < readers.length; j++)
        energy[j] +=
          (main.pcm[channel][i] - readers[j].read(reference.pcm[channel], i)) **
          2
    }
  return { time, db: energy.map((e) => 10 * Math.log10(e / mainEnergy)) }
})
const comparableFrames = analysis.comparableRanges.reduce(
  (sum, r) => sum + r.mainEndFrame - r.mainStartFrame,
  0,
)
const report = {
  runtime: process.version,
  engine: process.versions.bun
    ? `Bun ${process.versions.bun}`
    : `Node ${process.version}`,
  platform: process.platform,
  decoder: 'ffmpeg / 44100 Hz stereo f32le',
  frames: { main: main.pcm.frameCount, reference: reference.pcm.frameCount },
  decodeMs: { main: main.ms, reference: reference.ms },
  alignment: analysis.alignment,
  comparableRanges: analysis.comparableRanges,
  comparableSeconds: comparableFrames / main.pcm.sampleRate,
  comparableRatio: comparableFrames / main.pcm.frameCount,
  timings: analysis.timings,
  totalMs,
  maxRssBytes: maxRss,
  longest16msTick: longestTick,
  rms,
}
const json = JSON.stringify(report, null, 2)
if (output) writeFileSync(output, json + '\n')
console.log(json)
