import { useRef, useState } from 'react'
import styles from './TitleName.module.css'

interface TitleNameProps {
  name: string
  onChange: (name: string) => void
  /** Shown while the name is blank. */
  defaultName: string
}

/** The document name as it reads in the title bar: plain text until clicked, then editable in place. */
export function TitleName({ name, onChange, defaultName }: TitleNameProps) {
  const [editing, setEditing] = useState(false)
  /** The name when editing began, for Escape to restore. */
  const originalRef = useRef(name)

  return (
    <span className={styles.name}>
      <span aria-hidden="true">-</span>
      {editing ? (
        // Changes apply as they're typed, so saving mid-edit uses what's on screen.
        <input
          type="text"
          className={styles.input}
          value={name}
          size={Math.max(1, (name || defaultName).length)}
          placeholder={defaultName}
          aria-label="File name"
          spellCheck={false}
          autoFocus
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== 'Escape') return
            if (e.key === 'Escape') onChange(originalRef.current)
            setEditing(false)
          }}
        />
      ) : (
        <button
          type="button"
          className={styles.button}
          title="Rename"
          onClick={() => {
            originalRef.current = name
            setEditing(true)
          }}
        >
          {name.trim() || defaultName}
        </button>
      )}
    </span>
  )
}
