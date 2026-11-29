import type { ReactNode } from 'react'
import type { Input } from '../../desktop/connections'
import { Dropdown } from '../pixel-art/Dropdown'
import { CHANNELS } from './channels'
import styles from './InputSlot.module.css'

interface InputSlotProps {
  label: string
  input: Input
  /** The app's own ways of filling this slot (e.g. an Open button); hidden while connected. */
  children?: ReactNode
}

/** The shared look of an input another app can feed: either the app's own controls plus Connect, or the
 *  live source with a button to disconnect it. */
export function InputSlot({ label, input, children }: InputSlotProps) {
  const { source, sources, waiting, notice } = input

  return (
    <div className={styles.slot}>
      <span className="ui-group-label">{label}</span>
      {source ? (
        <div className={styles.link}>
          <span className={styles.dot} data-waiting={waiting ? '' : undefined} />
          <span>{waiting ? 'Waiting for' : CHANNELS[input.type].verb}</span>
          <button type="button" data-size="sm" onClick={input.showSource} title={`Show ${source.label}`}>
            {source.label}
          </button>
          <button type="button" data-size="sm" onClick={input.disconnect} aria-label={`Disconnect ${source.label}`} title="Disconnect">
            ×
          </button>
        </div>
      ) : (
        <>
          {children}
          {sources.length > 0 && (
            <Dropdown label="Connect" floating>
              {sources.map((candidate) => (
                <button key={candidate.path} type="button" onClick={() => input.connect(candidate.path)}>
                  {candidate.label}
                </button>
              ))}
            </Dropdown>
          )}
        </>
      )}
      <span className={styles.notice} role="status">
        {!source && notice}
      </span>
    </div>
  )
}
