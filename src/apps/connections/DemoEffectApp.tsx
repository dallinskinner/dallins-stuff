import { useEffect, useRef, useState } from 'react'
import { useInput } from '../../desktop/connections'
import { InputSlot } from './InputSlot'
import styles from './Demo.module.css'

/** A stand-in for Dither: an image slot and a palette slot, each fillable by hand or by another app. */
export function DemoEffectApp() {
  const [colors, setColors] = useState(['#000000', '#ffffff'])
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [live, setLive] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const image = useInput('live-video', {
    onData: (stream) => {
      const video = videoRef.current
      if (!video) return
      setImageUrl(null)
      setLive(true)
      video.srcObject = stream
      void video.play().catch(() => {})
    },
    onEnd: () => {
      setLive(false)
      if (videoRef.current) videoRef.current.srcObject = null
    },
  })
  // No `onEnd`: the last colors stay as an editable copy.
  const palette = useInput('palette', { onData: (incoming) => setColors(incoming.map(({ hex }) => hex)) })
  const locked = palette.source !== null

  useEffect(() => {
    if (!imageUrl) return
    return () => URL.revokeObjectURL(imageUrl)
  }, [imageUrl])

  return (
    <div className={styles.demo}>
      <InputSlot label="Image" input={image}>
        <button type="button" onClick={() => fileRef.current?.click()}>
          Open image
        </button>
      </InputSlot>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className={styles.file}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) setImageUrl(URL.createObjectURL(file))
        }}
      />
      <video ref={videoRef} className={styles.screen} muted playsInline hidden={!live} />
      {!live && imageUrl && <img className={styles.screen} src={imageUrl} alt="Opened file" />}
      {!live && !imageUrl && <p className={styles.hint}>Open an image, or connect a live source.</p>}
      <InputSlot label="Palette" input={palette} />
      <div className={styles.row}>
        {colors.map((color, i) => (
          <input
            key={i}
            type="color"
            value={color}
            disabled={locked}
            onChange={(e) => setColors(colors.map((c, j) => (j === i ? e.target.value : c)))}
            aria-label={`Color ${i + 1}`}
          />
        ))}
      </div>
      <div className={styles.strip}>
        {colors.map((color, i) => (
          <span key={i} style={{ '--color': color } as React.CSSProperties} />
        ))}
      </div>
    </div>
  )
}
