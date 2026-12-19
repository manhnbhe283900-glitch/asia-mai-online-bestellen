import { useCallback, useEffect, useRef, useState } from 'react'

// A looping buffer runs on the browser's audio thread. Background-tab JS
// timer throttling cannot turn a continuous warning into a one-shot chime.
function chime(context) {
  const rate = context.sampleRate
  const buffer = context.createBuffer(1, Math.round(2.6 * rate), rate)
  const data = buffer.getChannelData(0)
  for (const [index, hz] of [784, 988, 1319, 988].entries()) {
    const start = Math.round(index * 0.245 * rate)
    for (let i = 0; i < 0.51 * rate; i++) {
      const time = i / rate
      const phase = 2 * Math.PI * hz * time
      const envelope =
        Math.min(1, time / 0.009) * Math.exp(-8 * time) * Math.min(1, (0.51 - time) / 0.025)
      data[start + i] += envelope * (0.49 * Math.sin(phase) + 0.12 * Math.sin(2 * phase))
    }
  }
  return buffer
}
export function useAlerts() {
  const ref = useRef(null)
  const [sound, setSound] = useState(false)
  const unlock = useCallback(() => {
    if (!window.AudioContext) return
    try {
      if (!ref.current || ref.current.state === 'closed') {
        const context = new AudioContext()
        ref.current = context
        context.onstatechange = () => setSound(context.state === 'running')
      }
      const ctx = ref.current
      if (ctx.state !== 'running') ctx.resume().catch(() => setSound(false))
      setSound(ctx.state === 'running')
    } catch {
      setSound(false)
    }
  }, [])
  useEffect(() => {
    // Unlock on click. Removing the audio banner on pointerdown can move a
    // pending order's controls between the press and release of the first tap.
    document.addEventListener('click', unlock, true)
    document.addEventListener('keydown', unlock)
    return () => {
      document.removeEventListener('click', unlock, true)
      document.removeEventListener('keydown', unlock)
      ref.current?.close()
      ref.current = null
    }
  }, [unlock])
  const play = useCallback((loop) => {
    const ctx = ref.current
    if (!ctx || ctx.state !== 'running') return
    try {
      const source = ctx.createBufferSource()
      source.buffer = chime(ctx)
      source.loop = loop
      source.connect(ctx.destination)
      source.start()
      return () => {
        source.stop()
        source.disconnect()
      }
    } catch {
      setSound(false)
    }
  }, [])
  return { sound, unlock, play }
}
