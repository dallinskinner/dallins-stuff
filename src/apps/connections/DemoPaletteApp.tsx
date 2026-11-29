import { useMemo, useState } from 'react'
import { useInput, useOutput } from '../../desktop/connections'
import { InputSlot } from './InputSlot'
import styles from './Demo.module.css'

/** A stand-in for Color Palette: it can follow a palette, locking its own, and offers its palette onward. */
export function DemoPaletteApp() {
  const [colors, setColors] = useState(['#264653', '#2a9d8f', '#e9c46a', '#e76f51'])
  const input = useInput('palette', { onData: (incoming) => setColors(incoming.map(({ hex }) => hex)) })
  const locked = input.source !== null

  useOutput('palette', useMemo(() => colors.map((hex) => ({ hex, weight: 1 })), [colors]))

  return (
    <div className={styles.demo}>
      <p className={styles.hint}>Follows a palette (locked while it does) and shares its own.</p>
      <InputSlot label="Palette" input={input} />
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
        <button type="button" onClick={() => setColors([...colors, '#808080'])} disabled={locked || colors.length >= 8}>
          Add color
        </button>
      </div>
    </div>
  )
}
