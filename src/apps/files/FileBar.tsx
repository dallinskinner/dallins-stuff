import { useContext, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { useWindowFocus } from '../../desktop/WindowManager'
import { Dropdown } from '../pixel-art/Dropdown'
import { TitleSlotContext } from '../titleSlot'
import { TitleName } from './TitleName'
import { downloadBlob, fileBaseName, stripExtension } from './fileUtils'
import styles from './FileBar.module.css'

type MaybePromise<T> = T | Promise<T>

export interface OpenOption {
  /** Names the kind of thing, e.g. "Project" or "Image"; shown as "Open project…". */
  label: string
  /** The file input's `accept` string. */
  accept: string
  /** Throw an Error with a readable message if the file can't be used. */
  load: (file: File) => MaybePromise<void>
  /** Set for the app's own document formats: opening one renames the document after the file. */
  namesDocument?: boolean
  /** The format's full extension, stripped from the file name when `namesDocument` is set. */
  extension?: string
}

export interface SaveOption {
  /** Shown as "Save project" or "Export PNG", depending on which list it's in. */
  label: string
  /** Appended to the document name, e.g. `.palette.json`. */
  extension: string
  data: () => MaybePromise<Blob | string>
}

export interface CopyOption {
  /** Shown as "Copy image". */
  label: string
  /** Clipboard MIME type. Browsers reliably support only `text/plain` and `image/png`. */
  type: 'text/plain' | 'image/png'
  data: () => MaybePromise<Blob | string>
}

export interface FileBarHandle {
  /** Shows a failure from outside the bar (e.g. a paste, or an app's own Open button) in its status line. */
  reportError: (failure: string, error: unknown) => void
}

interface FileBarProps {
  ref?: Ref<FileBarHandle>
  /** The document's name, without an extension. Omit (with `onNameChange`) for apps with nothing worth naming. */
  name?: string
  onNameChange?: (name: string) => void
  /** Used when the name is blank. */
  defaultName: string
  open?: OpenOption[]
  /** Formats that can be opened again. The first is what Ctrl/⌘+S saves. */
  save?: SaveOption[]
  /** One-way output: images, video, code. */
  exports?: SaveOption[]
  copy?: CopyOption[]
  /** Ctrl/⌘+S and Ctrl/⌘+O while the window is focused. */
  shortcuts?: boolean
}

interface Status {
  text: string
  isError: boolean
}

const STATUS_DURATION = 4000

const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Unknown error.')

/**
 * The shared file toolbar: a File menu (open, save, export, copy), the document name (shown in the window's title bar) and a status line. Put it first in an AppFrame's `top` slot. It handles downloads, file inputs, shortcuts and
 * error reporting, so an app only says how to produce and consume its data.
 */
export function FileBar({
  ref,
  name,
  onNameChange,
  defaultName,
  open = [],
  save = [],
  exports = [],
  copy = [],
  shortcuts = true,
}: FileBarProps) {
  const { isFocused } = useWindowFocus()
  const titleSlot = useContext(TitleSlotContext)
  const inputRefs = useRef<(HTMLInputElement | null)[]>([])
  const [status, setStatus] = useState<Status | null>(null)

  useEffect(() => {
    if (!status || status.isError) return
    const timer = setTimeout(() => setStatus(null), STATUS_DURATION)
    return () => clearTimeout(timer)
  }, [status])

  useImperativeHandle(ref, () => ({ reportError: (failure, error) => setStatus({ text: `${failure}: ${errorText(error)}`, isError: true }) }), [])

  /** Runs an action, then reports what it returns, or why it failed. */
  async function run(failure: string, action: () => Promise<string>) {
    setStatus(null)
    try {
      setStatus({ text: await action(), isError: false })
    } catch (error) {
      setStatus({ text: `${failure}: ${errorText(error)}`, isError: true })
    }
  }

  function openFile(option: OpenOption, file: File) {
    void run(`Couldn’t open ${file.name}`, async () => {
      await option.load(file)
      if (option.namesDocument) onNameChange?.(stripExtension(file.name, option.extension) || defaultName)
      return `Opened ${file.name}`
    })
  }

  function saveFile(option: SaveOption) {
    const fileName = `${fileBaseName(name ?? '', defaultName)}${option.extension}`
    void run(`Couldn’t save ${fileName}`, async () => {
      const data = await option.data()
      downloadBlob(typeof data === 'string' ? new Blob([data]) : data, fileName)
      return `Saved ${fileName}`
    })
  }

  function copyData(option: CopyOption) {
    void run(`Couldn’t copy ${option.label.toLowerCase()}`, async () => {
      // The clipboard gets a promise: Safari rejects a write that waits for the data first.
      const blob = Promise.resolve(option.data()).then((data) => (typeof data === 'string' ? new Blob([data], { type: option.type }) : data))
      await navigator.clipboard.write([new ClipboardItem({ [option.type]: blob })])
      return `Copied ${option.label.toLowerCase()}`
    })
  }

  const shortcutRef = useRef<(e: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    shortcutRef.current = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 's' && save.length > 0) {
        e.preventDefault()
        saveFile(save[0])
      } else if (key === 'o' && open.length > 0) {
        e.preventDefault()
        inputRefs.current[0]?.click()
      }
    }
  })

  useEffect(() => {
    if (!shortcuts || !isFocused) return
    const handle = (e: KeyboardEvent) => shortcutRef.current(e)
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [shortcuts, isFocused])

  const hasMenu = open.length + save.length + exports.length + copy.length > 0

  return (
    <div className={styles.bar}>
      {hasMenu && (
        <Dropdown label="File">
          {open.length > 0 && (
            <div className={styles.group}>
              {open.map((option, i) => (
                <button key={option.label} type="button" onClick={() => inputRefs.current[i]?.click()}>
                  Open {option.label}…
                </button>
              ))}
            </div>
          )}
          {save.length > 0 && (
            <div className={styles.group}>
              {save.map((option) => (
                <button key={option.label} type="button" onClick={() => saveFile(option)}>
                  Save {option.label}
                </button>
              ))}
            </div>
          )}
          {exports.length > 0 && (
            <div className={styles.group}>
              {exports.map((option) => (
                <button key={option.label} type="button" onClick={() => saveFile(option)}>
                  Export {option.label}
                </button>
              ))}
            </div>
          )}
          {copy.length > 0 && (
            <div className={styles.group}>
              {copy.map((option) => (
                <button key={option.label} type="button" onClick={() => copyData(option)}>
                  Copy {option.label}
                </button>
              ))}
            </div>
          )}
        </Dropdown>
      )}
      {/* Outside the menu, which unmounts its contents as soon as an item is clicked. */}
      {open.map((option, i) => (
        <input
          key={option.label}
          ref={(element) => {
            inputRefs.current[i] = element
          }}
          type="file"
          accept={option.accept}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) openFile(option, file)
          }}
        />
      ))}
      {name !== undefined &&
        titleSlot &&
        createPortal(<TitleName name={name} onChange={(next) => onNameChange?.(next)} defaultName={defaultName} />, titleSlot)}
      <span className={styles.status} role="status" data-error={status?.isError ? '' : undefined} title={status?.text}>
        {status?.text}
      </span>
    </div>
  )
}
