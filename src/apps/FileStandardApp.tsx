import { useRef, useState } from 'react'
import { FileBar } from './files/FileBar'
import { canvasToBlob } from './files/fileUtils'
import ui from './UiComponentsApp.module.css'
import styles from './FileStandardApp.module.css'

const RULES: [string, string][] = [
  ['Placement', 'The File menu is first in the top toolbar, followed by its status line.'],
  ['Open', 'Loads a file. Only the app’s own formats rename the document; importing an image into it doesn’t.'],
  ['Save', 'Formats that open again (projects, presets, sketches). Ctrl/⌘+S saves the first one.'],
  ['Export', 'One-way output (PNG, WebM, code).'],
  ['Name', 'Shown in the title bar as “App - name”; click to rename. One per document, without an extension. Every save and export uses it.'],
  ['Extensions', 'App formats are .<kind>.json, carrying a "format" and "version" field.'],
  ['Errors', 'Shown in the status line, never window.alert. They stay until the next action.'],
]

const FORMAT = 'dallins-demo-palette'
const EXTENSION = '.palette.json'
const HEX = /^#[0-9a-f]{6}$/i
const SWATCH_SIZE = 64

const randomColor = () => `#${Math.floor(Math.random() * 0x1000000).toString(16).padStart(6, '0')}`

function parseDemo(text: string): string[] {
  let data: { format?: unknown; colors?: unknown }
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Not a JSON file.')
  }
  if (data?.format !== FORMAT) throw new Error('Not a demo palette file.')
  const { colors } = data
  if (!Array.isArray(colors) || colors.length === 0 || !colors.every((c) => typeof c === 'string' && HEX.test(c))) {
    throw new Error('The palette has no valid colors.')
  }
  return colors
}

function drawSwatches(colors: string[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = colors.length * SWATCH_SIZE
  canvas.height = SWATCH_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Couldn’t draw the image.')
  colors.forEach((color, i) => {
    ctx.fillStyle = color
    ctx.fillRect(i * SWATCH_SIZE, 0, SWATCH_SIZE, SWATCH_SIZE)
  })
  return canvas
}

/** A document app using every part of the bar. */
function DocumentDemo() {
  const [name, setName] = useState('')
  const [colors, setColors] = useState(['#5b8def', '#c45fb8', '#e0a43a'])

  const png = () => canvasToBlob(drawSwatches(colors))

  return (
    <div className={styles.demo}>
      <div className={styles.toolbar}>
        <FileBar
          name={name}
          onNameChange={setName}
          defaultName="palette"
          open={[
            {
              label: 'palette',
              accept: '.json,application/json',
              extension: EXTENSION,
              namesDocument: true,
              load: async (file) => setColors(parseDemo(await file.text())),
            },
          ]}
          save={[{ label: 'palette', extension: EXTENSION, data: () => JSON.stringify({ format: FORMAT, version: 1, colors }, null, 2) }]}
          exports={[{ label: 'PNG', extension: '.png', data: png }]}
          copy={[
            { label: 'image', type: 'image/png', data: png },
            { label: 'hex codes', type: 'text/plain', data: () => colors.join(', ') },
          ]}
        />
      </div>
      <div className={styles.body}>
        {colors.map((color, i) => (
          <input
            key={i}
            type="color"
            value={color}
            onChange={(e) => setColors(colors.map((c, j) => (j === i ? e.target.value : c)))}
            aria-label={`Color ${i + 1}`}
          />
        ))}
        <button type="button" onClick={() => setColors([...colors, randomColor()])} disabled={colors.length >= 8}>
          Add color
        </button>
      </div>
    </div>
  )
}

/** A generator with nothing to open or name: only the parts it asks for appear. */
function GeneratorDemo() {
  const colorRef = useRef(randomColor())

  return (
    <div className={styles.demo}>
      <div className={styles.toolbar}>
        <FileBar
          defaultName="noise"
          shortcuts={false}
          exports={[{ label: 'PNG', extension: '.png', data: () => canvasToBlob(drawSwatches([colorRef.current])) }]}
        />
      </div>
    </div>
  )
}

/** Shows when an operation fails: any file fails to open here. */
function ErrorDemo() {
  return (
    <div className={styles.demo}>
      <div className={styles.toolbar}>
        <FileBar
          defaultName="broken"
          shortcuts={false}
          open={[
            {
              label: 'any file',
              accept: '*',
              load: () => {
                throw new Error('This demo rejects every file.')
              },
            },
          ]}
        />
      </div>
    </div>
  )
}

function Rules({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div className={ui.section}>
      <div className={ui.sectionTitle}>{title}</div>
      <dl className={styles.rules}>
        {rows.map(([term, text]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export function FileStandardApp() {
  return (
    <div className={ui.root}>
      <p className={ui.lead}>
        The standard for opening, saving and naming files, built as <code>FileBar</code> in{' '}
        <code>src/apps/files/</code>. These demos are the real component, as used by Pixel Art, Image Tools, Dither and p5 Sketch.
      </p>
      <div className={ui.section}>
        <div className={ui.sectionTitle}>Document app</div>
        <p className={ui.subTitle}>Try Ctrl/⌘+S and Ctrl/⌘+O while this window is focused.</p>
        <DocumentDemo />
      </div>
      <div className={ui.section}>
        <div className={ui.sectionTitle}>Output only</div>
        <GeneratorDemo />
      </div>
      <div className={ui.section}>
        <div className={ui.sectionTitle}>Errors</div>
        <p className={ui.subTitle}>Open any file to see how a failure reads.</p>
        <ErrorDemo />
      </div>
      <Rules title="Rules" rows={RULES} />
    </div>
  )
}
