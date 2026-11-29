import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CHANNELS, type ChannelData, type ChannelType } from '../apps/connections/channels'
import { useWindowFocus, useWindowManager, type AppTarget } from './WindowManager'

/** One input slot (`to`, `type`) following one source app's output. */
export interface Connection {
  from: string
  to: string
  type: ChannelType
}

interface ConnectionsValue {
  connections: Connection[]
  /** The latest value each source has published, keyed by `keyOf`. */
  outputs: Record<string, unknown>
  /** Why a slot's last connection ended on its own, keyed by `keyOf`. */
  notices: Record<string, string>
  connect: (connection: Connection) => void
  disconnect: (to: string, type: ChannelType) => void
  publish: <T extends ChannelType>(from: string, type: T, value: ChannelData[T]) => void
  unpublish: (from: string, type: ChannelType) => void
  /** Apps whose registry entry `provides` this type. */
  sourcesFor: (type: ChannelType) => AppTarget[]
  labelOf: (path: string) => string
}

export const ConnectionsContext = createContext<ConnectionsValue>({
  connections: [],
  outputs: {},
  notices: {},
  connect: () => {},
  disconnect: () => {},
  publish: () => {},
  unpublish: () => {},
  sourcesFor: () => [],
  labelOf: (path) => path,
})

const keyOf = (path: string, type: ChannelType) => `${path}|${type}`

function without<V>(record: Record<string, V>, drop: (key: string) => boolean): Record<string, V> {
  return Object.fromEntries(Object.entries(record).filter(([key]) => !drop(key)))
}

/** Whether `to` is already upstream of `from`, so connecting them would feed an app its own output. */
function wouldLoop(connections: Connection[], from: string, to: string, type: ChannelType): boolean {
  let path: string | undefined = from
  while (path) {
    if (path === to) return true
    path = connections.find((c) => c.to === path && c.type === type)?.from
  }
  return false
}

/** The window manager's side: holds every connection. `closeApp` must be called when a window closes. */
export function useConnectionState(
  openApp: (path: string) => void,
  sourcesFor: ConnectionsValue['sourcesFor'],
  labelOf: ConnectionsValue['labelOf'],
) {
  const [connections, setConnections] = useState<Connection[]>([])
  const [outputs, setOutputs] = useState<Record<string, unknown>>({})
  const [notices, setNotices] = useState<Record<string, string>>({})

  const connect = useCallback(
    (connection: Connection) => {
      const { from, to, type } = connection
      setConnections((prev) => {
        const others = prev.filter((c) => c.to !== to || c.type !== type)
        return wouldLoop(others, from, to, type) ? prev : [...others, connection]
      })
      setNotices((prev) => without(prev, (key) => key === keyOf(to, type)))
      openApp(from)
    },
    [openApp],
  )

  const disconnect = useCallback((to: string, type: ChannelType) => {
    setConnections((prev) => prev.filter((c) => c.to !== to || c.type !== type))
  }, [])

  const publish = useCallback(<T extends ChannelType>(from: string, type: T, value: ChannelData[T]) => {
    const key = keyOf(from, type)
    setOutputs((prev) =>
      key in prev && CHANNELS[type].same(prev[key] as ChannelData[T], value) ? prev : { ...prev, [key]: value },
    )
  }, [])

  const unpublish = useCallback((from: string, type: ChannelType) => {
    const key = keyOf(from, type)
    setOutputs((prev) => (key in prev ? without(prev, (k) => k === key) : prev))
  }, [])

  const closeApp = useCallback(
    (path: string) => {
      const orphaned = connections.filter((c) => c.from === path && c.to !== path)
      setConnections((prev) => prev.filter((c) => c.from !== path && c.to !== path))
      setNotices((prev) => ({
        ...without(prev, (key) => key.startsWith(`${path}|`)),
        ...Object.fromEntries(orphaned.map((c) => [keyOf(c.to, c.type), `${labelOf(path)} was closed`])),
      }))
    },
    [connections, labelOf],
  )

  const value = useMemo(
    () => ({ connections, outputs, notices, connect, disconnect, publish, unpublish, sourcesFor, labelOf }),
    [connections, outputs, notices, connect, disconnect, publish, unpublish, sourcesFor, labelOf],
  )

  return { value, closeApp }
}

/** How many inputs are following this app's `type` output, e.g. to start a stream only when it's wanted. */
export function useFollowers(type: ChannelType): number {
  const { path } = useWindowFocus()
  const { connections } = useContext(ConnectionsContext)
  return connections.filter((c) => c.from === path && c.type === type).length
}

export interface Follower extends AppTarget {
  /** Brings the following app's window forward. */
  show: () => void
  /** Ends everything it follows from this app. */
  disconnect: () => void
}

/** The apps following any of this app's outputs. */
export function useFollowerApps(): Follower[] {
  const { path } = useWindowFocus()
  const { focus } = useWindowManager()
  const { connections, disconnect, labelOf } = useContext(ConnectionsContext)
  const outgoing = connections.filter((c) => c.from === path)

  return [...new Set(outgoing.map((c) => c.to))].map((to) => ({
    path: to,
    label: labelOf(to),
    show: () => focus(to),
    disconnect: () => outgoing.filter((c) => c.to === to).forEach((c) => disconnect(to, c.type)),
  }))
}

/** Publishes this app's current `type` output; followers update whenever it changes. Pass undefined while there's none. */
export function useOutput<T extends ChannelType>(type: T, value: ChannelData[T] | undefined) {
  const { path } = useWindowFocus()
  const { publish, unpublish } = useContext(ConnectionsContext)

  useEffect(() => {
    if (value === undefined) unpublish(path, type)
    else publish(path, type, value)
  }, [path, type, value, publish, unpublish])

  useEffect(() => () => unpublish(path, type), [path, type, unpublish])
}

interface InputHandlers<T extends ChannelType> {
  /** Called with the source's value on connecting and again whenever it changes. */
  onData: (value: ChannelData[T]) => void
  /** Called when a connection ends. Data kept from `onData` stays unless this clears it. */
  onEnd?: () => void
}

export interface Input {
  type: ChannelType
  /** The app being followed, or null when not connected. */
  source: AppTarget | null
  /** Connected, but the source hasn't published anything yet. */
  waiting: boolean
  /** Why the last connection ended on its own. */
  notice: string | undefined
  /** Apps this slot could follow. */
  sources: AppTarget[]
  connect: (from: string) => void
  disconnect: () => void
  /** Brings the source's window forward. */
  showSource: () => void
}

/** One of this app's input slots; an app has at most one per type. Render it with `InputSlot`. */
export function useInput<T extends ChannelType>(type: T, handlers: InputHandlers<T>): Input {
  const { path } = useWindowFocus()
  const { focus } = useWindowManager()
  const { connections, outputs, notices, connect, disconnect, sourcesFor } = useContext(ConnectionsContext)
  const from = connections.find((c) => c.to === path && c.type === type)?.from
  const value = from === undefined ? undefined : (outputs[keyOf(from, type)] as ChannelData[T] | undefined)

  const handlersRef = useRef(handlers)
  useLayoutEffect(() => {
    handlersRef.current = handlers
  })

  // Declared before the data effect, so switching sources ends the old connection before the new data arrives.
  useLayoutEffect(() => {
    if (from === undefined) return
    return () => handlersRef.current.onEnd?.()
  }, [from])

  useLayoutEffect(() => {
    if (value !== undefined) handlersRef.current.onData(value)
  }, [from, value])

  const candidates = sourcesFor(type).filter((source) => !wouldLoop(connections, source.path, path, type))

  return {
    type,
    source: from === undefined ? null : (sourcesFor(type).find((source) => source.path === from) ?? null),
    waiting: from !== undefined && value === undefined,
    notice: notices[keyOf(path, type)],
    sources: candidates,
    connect: (source) => connect({ from: source, to: path, type }),
    disconnect: () => disconnect(path, type),
    showSource: () => from !== undefined && focus(from),
  }
}
