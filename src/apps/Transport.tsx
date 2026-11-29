import type { Ref } from 'react'
import styles from './Transport.module.css'
import playIcon from '../assets/icons/play.png'
import pauseIcon from '../assets/icons/pause.png'

interface TransportProps {
  playing: boolean
  onPlayingChange: (playing: boolean) => void
  onRestart: () => void
  /** Leave off when there's no fixed length to scrub across. Uncontrolled: move it through its ref during playback. */
  scrubber?: {
    label: string
    max: number
    step: number
    defaultValue: number
    onScrub: (value: number) => void
  }
  scrubberRef?: Ref<HTMLInputElement>
  /** The current position, e.g. a time or frame count. An app may also write to it through the ref during playback. */
  readout: React.ReactNode
  readoutRef: Ref<HTMLSpanElement>
}

/** The shared playback controls for an AppFrame's bottom bar: restart, play/pause, scrubber and position. */
export function Transport({ playing, onPlayingChange, onRestart, scrubber, scrubberRef, readout, readoutRef }: TransportProps) {
  const playLabel = playing ? 'Pause' : 'Play'

  return (
    <>
      <button type="button" onClick={onRestart}>
        Restart
      </button>
      <button type="button" data-size="icon" onClick={() => onPlayingChange(!playing)} aria-label={playLabel} title={playLabel}>
        <span className="ui-icon" style={{ '--icon': `url(${playing ? pauseIcon : playIcon})` } as React.CSSProperties} />
      </button>
      {scrubber && (
        <input
          ref={scrubberRef}
          type="range"
          className={styles.scrubber}
          aria-label={scrubber.label}
          min={0}
          max={scrubber.max}
          step={scrubber.step}
          defaultValue={scrubber.defaultValue}
          // Grabbing the scrubber takes over from playback.
          onPointerDown={() => playing && onPlayingChange(false)}
          onChange={(e) => scrubber.onScrub(Number(e.currentTarget.value))}
        />
      )}
      <span ref={readoutRef} className={styles.readout}>
        {readout}
      </span>
    </>
  )
}
