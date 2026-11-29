import { useEffect, useMemo, useRef, useState } from 'react'
import { useFollowers, useOutput } from '../../desktop/connections'
import styles from './Demo.module.css'

const STREAM_FPS = 24

/** A stand-in for Noise, p5 or Pixel Art: offers a live picture and the palette it's drawn in. */
export function DemoSourceApp() {
  const [colors, setColors] = useState(['#5b8def', '#c45fb8', '#e0a43a'])
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const colorsRef = useRef(colors)
  const [stream, setStream] = useState<MediaStream>()
  const wantsVideo = useFollowers('live-video') > 0

  useOutput('palette', useMemo(() => colors.map((hex) => ({ hex, weight: 1 })), [colors]))
  useOutput('live-video', stream)

  useEffect(() => {
    colorsRef.current = colors
  }, [colors])

  useEffect(() => {
    let frame: number
    function draw(now: number) {
      frame = requestAnimationFrame(draw)
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d')
      if (!canvas || !ctx) return
      const band = canvas.width / colorsRef.current.length
      const offset = (now / 10) % canvas.width
      colorsRef.current.forEach((color, i) => {
        ctx.fillStyle = color
        const x = (i * band + offset) % canvas.width
        ctx.fillRect(x, 0, band + 1, canvas.height)
        ctx.fillRect(x - canvas.width, 0, band + 1, canvas.height)
      })
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [])

  useEffect(() => {
    if (!wantsVideo || !canvasRef.current) return
    const captured = canvasRef.current.captureStream(STREAM_FPS)
    setStream(captured)
    return () => {
      captured.getTracks().forEach((track) => track.stop())
      setStream(undefined)
    }
  }, [wantsVideo])

  return (
    <div className={styles.demo}>
      <p className={styles.hint}>Edit these colors and watch anything connected update.</p>
      <div className={styles.row}>
        {colors.map((color, i) => (
          <input key={i} type="color" value={color} onChange={(e) => setColors(colors.map((c, j) => (j === i ? e.target.value : c)))} aria-label={`Color ${i + 1}`} />
        ))}
        <button type="button" onClick={() => setColors([...colors, '#808080'])} disabled={colors.length >= 8}>
          Add color
        </button>
        <button type="button" onClick={() => setColors(colors.slice(0, -1))} disabled={colors.length <= 1}>
          Remove
        </button>
      </div>
      <canvas ref={canvasRef} className={styles.screen} width={360} height={180} />
    </div>
  )
}
