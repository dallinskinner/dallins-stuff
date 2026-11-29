import type { Follower } from '../../desktop/connections'
import { Dropdown } from '../pixel-art/Dropdown'
import styles from './InputSlot.module.css'

/** Marks a source app's toolbar with each app following it: the outgoing counterpart of a connected `InputSlot`. */
export function FollowerList({ followers }: { followers: Follower[] }) {
  return (
    <div className={styles.followers}>
      {followers.map((follower) => (
        <Dropdown
          key={follower.path}
          label={`\u2192 ${follower.label}`}
          adornment={<span className={styles.dot} aria-hidden="true" />}
          title={`${follower.label} is connected to this`}
          align="right"
          floating
        >
          <button type="button" onClick={follower.show}>
            Go to
          </button>
          <button type="button" onClick={follower.disconnect}>
            Disconnect
          </button>
        </Dropdown>
      ))}
    </div>
  )
}
