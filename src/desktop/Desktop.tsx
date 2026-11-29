import { useCallback, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { apps, appsProviding, resolvePath } from '../apps/registry'
import { AppWindow } from '../apps/AppWindow'
import { DesktopIcon } from './DesktopIcon'
import { WindowContext, WindowManagerContext } from './WindowManager'
import { ConnectionsContext, useConnectionState } from './connections'
import styles from './Desktop.module.css'

const APPS_PREFIX = '/apps/'

const labelOf = (path: string) => resolvePath(path)?.node.label ?? path

export function Desktop() {
  const { pathname } = useLocation()
  const navigate = useNavigate()

  // Windows render in open order (so React never moves or remounts one); stacking comes from zOrder,
  // whose last entry is on top.
  const [openPaths, setOpenPaths] = useState<string[]>([])
  const [zOrder, setZOrder] = useState<string[]>([])

  const splat = pathname.startsWith(APPS_PREFIX) ? pathname.slice(APPS_PREFIX.length) : null
  const resolved = splat !== null ? resolvePath(splat) : undefined
  const focusedPath = resolved?.path ?? null

  // The URL names the focused window: whenever it changes, open that window if needed and raise it to
  // the top. Done during render (rather than in an effect) so a newly opened window appears immediately.
  const [syncedPath, setSyncedPath] = useState<string | null>(null)
  if (focusedPath !== syncedPath) {
    setSyncedPath(focusedPath)
    if (focusedPath !== null) {
      setOpenPaths((prev) => (prev.includes(focusedPath) ? prev : [...prev, focusedPath]))
      setZOrder((prev) => [...prev.filter((p) => p !== focusedPath), focusedPath])
    }
  }

  const focus = useCallback(
    (path: string) => {
      if (path !== focusedPath) navigate(`${APPS_PREFIX}${path}`, { replace: true })
    },
    [focusedPath, navigate],
  )

  // Opens a window without taking focus: it's placed just under the top one.
  const openBehind = useCallback((path: string) => {
    setOpenPaths((prev) => (prev.includes(path) ? prev : [...prev, path]))
    setZOrder((prev) => (prev.includes(path) ? prev : [...prev.slice(0, -1), path, ...prev.slice(-1)]))
  }, [])

  const { value: connections, closeApp } = useConnectionState(openBehind, appsProviding, labelOf)

  const close = useCallback(
    (path: string) => {
      // Closing either end of a connection ends it, so ask first.
      const partners = new Set(
        connections.connections.flatMap((c) => (c.from === path ? [c.to] : c.to === path ? [c.from] : [])),
      )
      if (partners.size > 0) {
        const names = new Intl.ListFormat('en').format([...partners].map(labelOf))
        if (!window.confirm(`${labelOf(path)} is connected to ${names}. Close it and disconnect?`)) return
      }
      closeApp(path)
      const remaining = zOrder.filter((p) => p !== path)
      setOpenPaths((prev) => prev.filter((p) => p !== path))
      setZOrder(remaining)
      if (path === focusedPath) {
        const next = remaining.at(-1)
        navigate(next ? `${APPS_PREFIX}${next}` : '/', { replace: true })
      }
    },
    [zOrder, focusedPath, navigate, closeApp, connections.connections],
  )

  const manager = useMemo(
    () => ({ openPaths, focusedPath, focus, close }),
    [openPaths, focusedPath, focus, close],
  )

  return (
    <WindowManagerContext.Provider value={manager}>
      <ConnectionsContext.Provider value={connections}>
        <div className={styles.desktop}>
          <div className={styles.icons}>
            {apps.map((app) => (
              <DesktopIcon key={app.id} to={`/apps/${app.id}`} label={app.label} icon={app.icon} />
            ))}
          </div>
          {openPaths.map((path, i) => (
            <WindowContext.Provider key={path} value={{ path, isFocused: path === focusedPath }}>
              <AppWindow path={path} zIndex={zOrder.indexOf(path) + 1} cascadeIndex={i} />
            </WindowContext.Provider>
          ))}
          {splat !== null && !resolved && <div>No app found for "{splat}"</div>}
        </div>
      </ConnectionsContext.Provider>
    </WindowManagerContext.Provider>
  )
}
