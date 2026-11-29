import { useEffect, useRef, useState } from 'react'
import { useInput } from '../../desktop/connections'
import type { DitherParams, DitherRenderer } from './ditherRenderer'
import { ALGORITHM_GROUPS, ALGORITHMS, DEFAULT_RAMP, MATCHINGS, MAX_PALETTE_COLORS, MODES, createDitherRenderer, scaleParams } from './ditherRenderer'
import type { AnimatedImage } from './animatedImage'
import { decodeAnimatedImage } from './animatedImage'
import { parsePreset, serializePreset } from './presetFile'
import { AppFrame } from '../AppFrame'
import { FileBar } from '../files/FileBar'
import { InputSlot } from '../connections/InputSlot'
import { downloadBlob, fileBaseName } from '../files/fileUtils'
import styles from './DitherApp.module.css'

/** Longest side of the output canvas; larger sources are scaled down to this. */
const MAX_OUTPUT_SIDE = 1280
const RECORD_FPS = 30
/** Hard cap on either side of the output, however far it's scaled up. */
const MAX_OUTPUT_PIXELS = 4096
const OUTPUT_SCALES = [1, 2, 3, 4, 6, 8]
const SPEEDS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2]

const PALETTES: { label: string; colors: string[] }[] = [
  { label: 'Black & white', colors: ['#000000', '#ffffff'] },
  { label: 'Game Boy', colors: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'] },
  { label: 'CGA', colors: ['#000000', '#55ffff', '#ff55ff', '#ffffff'] },
  { label: 'Amber', colors: ['#000000', '#6b3a00', '#ffb000'] },
]

const DEFAULT_PARAMS: DitherParams = {
  mode: 'dither',
  ramp: DEFAULT_RAMP,
  cellSize: 8,
  letterSpacing: 1,
  lineHeight: 1,
  invert: false,
  algorithm: 'bayer4',
  matching: 'rgb',
  scale: 4,
  brightness: 0,
  contrast: 1,
  strength: 1,
  palette: PALETTES[0].colors,
  celBands: 4,
  celThreshold: 0.15,
  celThickness: 2,
  celSmooth: 2,
  celPalette: false,
  dotSize: 8,
  dotAngle: 0,
  misregister: 0,
  lineSize: 4,
  scanlines: 0.5,
  mask: 0.3,
  curvature: 0.3,
  vignette: 0.4,
  fringe: 1.5,
}

interface Source {
  element: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
  kind: 'file-video' | 'image' | 'animation' | 'stream'
  label: string
  /** Set for animated images, whose `element` is the canvas this plays onto. */
  animation?: AnimatedImage
  /** Object URL to revoke when replaced. */
  url?: string
  /** Output pixels per source pixel, before the output scale. */
  fit: number
  /** Size of the source, in its own pixels. */
  width: number
  height: number
}

/** The output scale actually used: `wanted`, reduced if it would push either side past MAX_OUTPUT_PIXELS. */
function effectiveScale(source: Source, wanted: number): number {
  const longest = Math.max(source.width, source.height) * source.fit
  return Math.max(1, Math.min(wanted, Math.floor(MAX_OUTPUT_PIXELS / longest)))
}

export function DitherApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<DitherRenderer | null>(null)
  const sourceRef = useRef<Source | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  /** The video playing a connected live source, from the moment it's created. */
  const streamVideoRef = useRef<HTMLVideoElement | null>(null)
  /** Bumped by every load, so a slow async decode can't replace a source loaded after it. */
  const loadIdRef = useRef(0)

  const [params, setParams] = useState<DitherParams>(DEFAULT_PARAMS)
  const paramsRef = useRef(params)
  const [outputScale, setOutputScale] = useState(1)
  const outputScaleRef = useRef(outputScale)
  const [speed, setSpeed] = useState(1)
  const speedRef = useRef(speed)
  const [name, setName] = useState('dither')
  const [sourceLabel, setSourceLabel] = useState<string | null>(null)
  const [sourceSize, setSourceSize] = useState<{ width: number; height: number; fit: number } | null>(null)
  const [exportsOnce, setExportsOnce] = useState(false)
  const [recording, setRecording] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [unsupported, setUnsupported] = useState(false)

  useEffect(() => {
    paramsRef.current = params
    outputScaleRef.current = outputScale
    speedRef.current = speed
  }, [params, outputScale, speed])

  // Renderer + draw loop. Open windows stay mounted, but the loop is a no-op until a source is loaded.
  useEffect(() => {
    const canvas = canvasRef.current!
    let renderer: DitherRenderer | null = null
    try {
      renderer = createDitherRenderer(canvas)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not start WebGL.')
    }
    if (!renderer) {
      setUnsupported(true)
      return
    }
    rendererRef.current = renderer

    let raf = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const source = sourceRef.current
      if (!source) return
      const { element } = source
      // A live source can change size mid-stream (e.g. a sketch re-run with a new canvas), so follow it.
      if (source.kind === 'stream' && element instanceof HTMLVideoElement && element.videoWidth > 0) {
        if (element.videoWidth !== source.width || element.videoHeight !== source.height) {
          source.width = element.videoWidth
          source.height = element.videoHeight
          source.fit = Math.min(1, MAX_OUTPUT_SIDE / Math.max(source.width, source.height))
          setSourceSize({ width: source.width, height: source.height, fit: source.fit })
        }
      }
      // Live streams can't be slowed, so only files take the speed setting.
      if (source.animation) source.animation.speed = speedRef.current
      else if (source.kind === 'file-video' && element instanceof HTMLVideoElement && element.playbackRate !== speedRef.current) {
        element.playbackRate = speedRef.current
      }
      source.animation?.advance(now)
      if (element instanceof HTMLVideoElement && element.readyState < 2) return
      // Scaling up multiplies the canvas and the effect sizes together, so the look stays the same, only bigger.
      const scale = effectiveScale(source, outputScaleRef.current)
      const width = Math.max(1, Math.round(source.width * source.fit * scale))
      const height = Math.max(1, Math.round(source.height * source.fit * scale))
      if (canvas.width !== width || canvas.height !== height) renderer.resize(width, height)
      renderer.draw(element, source.fit * scale, scaleParams(paramsRef.current, scale))
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      renderer.dispose()
      rendererRef.current = null
      if (sourceRef.current?.url) URL.revokeObjectURL(sourceRef.current.url)
      sourceRef.current?.animation?.dispose()
      sourceRef.current = null
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
    }
  }, [])

  function applySource(element: Source['element'], width: number, height: number, kind: Source['kind'], label: string, url?: string, animation?: AnimatedImage) {
    const previous = sourceRef.current
    if (previous?.element instanceof HTMLVideoElement) {
      // Detach the handlers first: dropping the source below makes the old element fire an error, which would
      // otherwise show up as a message about a file that's already been replaced.
      previous.element.onerror = null
      previous.element.onloadedmetadata = null
      previous.element.pause()
      previous.element.srcObject = null
    }
    if (previous?.url) URL.revokeObjectURL(previous.url)
    previous?.animation?.dispose()
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()

    const fit = Math.min(1, MAX_OUTPUT_SIDE / Math.max(width, height))
    sourceRef.current = { element, kind, label, url, fit, width, height, animation }
    setSourceSize({ width, height, fit })
    setSourceLabel(label)
    setExportsOnce(kind === 'file-video' || kind === 'animation')
    setMessage(null)
  }

  function loadVideo(video: HTMLVideoElement, kind: Source['kind'], label: string, url: string | undefined, onLoad: () => void, onError: () => void) {
    const loadId = loadIdRef.current
    video.muted = true
    video.loop = kind === 'file-video'
    video.playsInline = true
    video.onloadedmetadata = () => {
      if (loadId !== loadIdRef.current) {
        if (url) URL.revokeObjectURL(url)
        return
      }
      applySource(video, video.videoWidth, video.videoHeight, kind, label, url)
      void video.play()
      onLoad()
    }
    // Ignore errors from a load that a newer file or source has since replaced.
    video.onerror = () => {
      if (loadId === loadIdRef.current) onError()
    }
  }

  /** Resolves once the file is on screen; rejects if it can't be used. */
  function loadFile(file: File): Promise<void> {
    const loadId = ++loadIdRef.current
    const url = URL.createObjectURL(file)
    if (file.type.startsWith('video/')) {
      return new Promise((resolve, reject) => {
        const video = document.createElement('video')
        let loaded = false
        const onLoad = () => {
          loaded = true
          resolve()
        }
        const onError = () => {
          // A file that stops playing later is past what opening it can report.
          if (loaded) setMessage(`Couldn't play ${file.name}.`)
          else reject(new Error('The video can\u2019t be played.'))
        }
        loadVideo(video, 'file-video', file.name, url, onLoad, onError)
        video.src = url
      })
    }
    if (file.type === 'image/gif' || file.type === 'image/webp') return loadMaybeAnimated(file, url, loadId)
    if (file.type.startsWith('image/')) return loadStill(file, url, loadId)
    URL.revokeObjectURL(url)
    return Promise.reject(new Error('Choose a video or image file.'))
  }

  function loadStill(file: File, url: string, loadId: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => {
        if (loadId === loadIdRef.current) applySource(image, image.naturalWidth, image.naturalHeight, 'image', file.name, url)
        else URL.revokeObjectURL(url)
        resolve()
      }
      image.onerror = () => {
        URL.revokeObjectURL(url)
        reject(new Error('The image can\u2019t be read.'))
      }
      image.src = url
    })
  }

  /** GIF/WebP: plays as an animation when it has several frames, otherwise (or if the browser can't decode them) loads as a still. */
  async function loadMaybeAnimated(file: File, url: string, loadId: number) {
    let animation: AnimatedImage | null = null
    let decodeFailed = false
    try {
      animation = await decodeAnimatedImage(file)
    } catch {
      decodeFailed = true
    }
    if (loadId !== loadIdRef.current) {
      animation?.dispose()
      URL.revokeObjectURL(url)
      return
    }
    if (animation) {
      applySource(animation.canvas, animation.canvas.width, animation.canvas.height, 'animation', file.name, url, animation)
      return
    }
    await loadStill(file, url, loadId)
    // Set after loading, which clears the message.
    if (loadId !== loadIdRef.current) return
    if (decodeFailed) setMessage(`Couldn't decode ${file.name}'s animation, so only the first frame is shown.`)
    else if (typeof ImageDecoder === 'undefined') setMessage('This browser can\u2019t play animated images, so only the first frame is shown.')
  }

  function clearSource() {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
    sourceRef.current = null
    setSourceLabel(null)
    setSourceSize(null)
    setExportsOnce(false)
  }

  function dropStream() {
    const video = streamVideoRef.current
    if (!video) return
    streamVideoRef.current = null
    video.onloadedmetadata = null
    video.onerror = null
    video.pause()
    video.srcObject = null
    if (sourceRef.current?.element === video) clearSource()
  }

  const liveInput = useInput('live-video', {
    onData: (stream) => {
      dropStream()
      loadIdRef.current++
      const video = document.createElement('video')
      streamVideoRef.current = video
      loadVideo(video, 'stream', 'Live source', undefined, () => {}, () => setMessage('Couldn’t play the live source.'))
      video.srcObject = stream
    },
    onEnd: dropStream,
  })

  // No `onEnd`: the last colors stay, as an editable copy.
  const paletteInput = useInput('palette', {
    onData: (colors) => {
      const palette = colors.slice(0, MAX_PALETTE_COLORS).map(({ hex }) => hex.toLowerCase())
      if (palette.length > 0) setParams((prev) => ({ ...prev, palette }))
    },
  })
  const paletteLocked = paletteInput.source !== null

  const patch = (change: Partial<DitherParams>) => setParams((prev) => ({ ...prev, ...change }))
  const setColor = (index: number, hex: string) =>
    patch({ palette: params.palette.map((color, i) => (i === index ? hex : color)) })

  function startRecording() {
    const canvas = canvasRef.current
    const source = sourceRef.current
    if (!canvas || !source || typeof MediaRecorder === 'undefined') {
      setMessage('Recording isn’t supported in this browser.')
      return
    }
    const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((type) => MediaRecorder.isTypeSupported(type))
    const recorder = new MediaRecorder(canvas.captureStream(RECORD_FPS), { mimeType, videoBitsPerSecond: 8_000_000 })
    const chunks: Blob[] = []
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    recorder.onstop = () => {
      setRecording(false)
      recorderRef.current = null
      if (source.animation) source.animation.onLoop = null
      if (source.element instanceof HTMLVideoElement && source.kind === 'file-video') {
        source.element.onended = null
        source.element.loop = true
        void source.element.play()
      }
      if (chunks.length > 0) downloadBlob(new Blob(chunks, { type: 'video/webm' }), `${fileBaseName(name, 'dither')}.webm`)
    }

    // A video file or animated image is recorded for exactly one pass; live sources and stills record until stopped.
    if (source.animation) {
      source.animation.restart()
      source.animation.onLoop = () => recorder.state === 'recording' && recorder.stop()
    }
    if (source.element instanceof HTMLVideoElement && source.kind === 'file-video') {
      source.element.loop = false
      source.element.currentTime = 0
      source.element.onended = () => recorder.state === 'recording' && recorder.stop()
      void source.element.play()
    }
    recorder.start()
    recorderRef.current = recorder
    setRecording(true)
  }

  const stopRecording = () => recorderRef.current?.stop()

  const usesPalette = params.mode === 'dither' || params.mode === 'ascii' || (params.mode === 'cel' && params.celPalette)

  async function loadPreset(file: File) {
    const preset = parsePreset(await file.text())
    // A synced palette belongs to its source, so a preset only changes the other settings.
    setParams((prev) => (paletteLocked ? { ...preset, palette: prev.palette } : preset))
    setMessage(null)
  }

  return (
    <AppFrame
      className={styles.app}
      rightWidth="240px"
      top={
        <>
          <FileBar
            name={name}
            onNameChange={setName}
            defaultName="dither"
            open={[
              // A connected live source fills this slot until it's disconnected.
              ...(liveInput.source ? [] : [{ label: 'video or image', accept: 'video/*,image/*', load: loadFile }]),
              { label: 'preset', accept: '.json,application/json', extension: '.ditherpreset.json', namesDocument: true, load: loadPreset },
            ]}
            save={[{ label: 'preset', extension: '.ditherpreset.json', data: () => serializePreset(params) }]}
          />
          <InputSlot input={liveInput} />
          {recording ? (
            <button onClick={stopRecording}>Stop &amp; save</button>
          ) : (
            <button onClick={startRecording} disabled={!sourceLabel}>
              {exportsOnce ? 'Export WebM' : 'Record WebM'}
            </button>
          )}
          {sourceLabel && !liveInput.source && <span className={styles.sourceLabel}>{sourceLabel}</span>}
        </>
      }
      right={
        <>
          <div className={`ui-fields ${styles.controls}`}>
            <label className="ui-field">
              <span className="ui-field-header">Mode</span>
              <select value={params.mode} onChange={(e) => patch({ mode: e.target.value as DitherParams['mode'] })}>
                {MODES.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {params.mode === 'dither' && (
            <label className="ui-field">
              <span className="ui-field-header">Algorithm</span>
              <select value={params.algorithm} onChange={(e) => patch({ algorithm: e.target.value as DitherParams['algorithm'] })}>
                {ALGORITHM_GROUPS.map((group) => (
                  <optgroup key={group} label={group}>
                    {ALGORITHMS.filter((algorithm) => algorithm.group === group).map(({ id, label }) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            )}
            {params.mode === 'cel' && (
              <label className="ui-check">
                <input type="checkbox" checked={params.celPalette} onChange={(e) => patch({ celPalette: e.target.checked })} />
                Use palette colors
              </label>
            )}
            {usesPalette && (
            <label className="ui-field">
              <span className="ui-field-header">Color matching</span>
              <select
                value={params.matching}
                title={MATCHINGS.find((m) => m.id === params.matching)?.hint}
                onChange={(e) => patch({ matching: e.target.value as DitherParams['matching'] })}
              >
                {MATCHINGS.map(({ id, label, hint }) => (
                  <option key={id} value={id} title={hint}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            )}
            {exportsOnce && (
              <label className="ui-field">
                <span className="ui-field-header">Playback speed</span>
                <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                  {SPEEDS.map((n) => (
                    <option key={n} value={n}>
                      {n}×
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="ui-field">
              <span className="ui-field-header">Output scale</span>
              <select value={outputScale} disabled={recording} onChange={(e) => setOutputScale(Number(e.target.value))}>
                {OUTPUT_SCALES.filter((n) => {
                  if (!sourceSize) return n === 1
                  return n === 1 || Math.max(sourceSize.width, sourceSize.height) * sourceSize.fit * n <= MAX_OUTPUT_PIXELS
                }).map((n) => (
                  <option key={n} value={n}>
                    {sourceSize ? `${n}× (${Math.round(sourceSize.width * sourceSize.fit * n)}×${Math.round(sourceSize.height * sourceSize.fit * n)})` : `${n}×`}
                  </option>
                ))}
              </select>
            </label>
            {params.mode === 'dither' && (
              <Slider label="Pixel size" value={params.scale} min={1} max={16} step={1} onChange={(scale) => patch({ scale })} />
            )}
            {params.mode === 'ascii' && (
              <>
                <Slider label="Cell width" value={params.cellSize} min={3} max={32} step={1} onChange={(cellSize) => patch({ cellSize })} />
                <Slider label="Letter spacing" value={params.letterSpacing} min={0.5} max={1.5} step={0.01} onChange={(letterSpacing) => patch({ letterSpacing })} />
                <Slider label="Line height" value={params.lineHeight} min={0.5} max={1.5} step={0.01} onChange={(lineHeight) => patch({ lineHeight })} />
                <label className="ui-field">
                  <span className="ui-field-header">Ramp (dark &rarr; light)</span>
                  <textarea value={params.ramp} onChange={(e) => patch({ ramp: e.target.value })} spellCheck={false} />
                </label>
                <label className="ui-check">
                  <input type="checkbox" checked={params.invert} onChange={(e) => patch({ invert: e.target.checked })} />
                  Invert
                </label>
              </>
            )}
            {params.mode === 'cel' && (
              <>
                <Slider label="Bands" value={params.celBands} min={2} max={8} step={1} onChange={(celBands) => patch({ celBands })} />
                <Slider label="Smoothing" value={params.celSmooth} min={0} max={8} step={0.5} onChange={(celSmooth) => patch({ celSmooth })} />
                <Slider label="Outline width" value={params.celThickness} min={0} max={8} step={0.5} onChange={(celThickness) => patch({ celThickness })} />
                <Slider label="Edge threshold" value={params.celThreshold} min={0.02} max={0.6} step={0.01} onChange={(celThreshold) => patch({ celThreshold })} />
              </>
            )}
            {params.mode === 'cmyk' && (
              <>
                <Slider label="Dot spacing" value={params.dotSize} min={3} max={32} step={1} onChange={(dotSize) => patch({ dotSize })} />
                <Slider label="Screen rotation" value={params.dotAngle} min={0} max={90} step={1} onChange={(dotAngle) => patch({ dotAngle })} />
                <Slider label="Misregistration" value={params.misregister} min={0} max={12} step={0.5} onChange={(misregister) => patch({ misregister })} />
              </>
            )}
            {params.mode === 'crt' && (
              <>
                <Slider label="Line size" value={params.lineSize} min={2} max={16} step={1} onChange={(lineSize) => patch({ lineSize })} />
                <Slider label="Scanlines" value={params.scanlines} min={0} max={1} step={0.01} onChange={(scanlines) => patch({ scanlines })} />
                <Slider label="Phosphor mask" value={params.mask} min={0} max={1} step={0.01} onChange={(mask) => patch({ mask })} />
                <Slider label="Curvature" value={params.curvature} min={0} max={1} step={0.01} onChange={(curvature) => patch({ curvature })} />
                <Slider label="Vignette" value={params.vignette} min={0} max={1} step={0.01} onChange={(vignette) => patch({ vignette })} />
                <Slider label="Color fringing" value={params.fringe} min={0} max={8} step={0.5} onChange={(fringe) => patch({ fringe })} />
              </>
            )}
            <Slider label="Brightness" value={params.brightness} min={-0.5} max={0.5} step={0.01} onChange={(brightness) => patch({ brightness })} />
            <Slider label="Contrast" value={params.contrast} min={0.25} max={3} step={0.01} onChange={(contrast) => patch({ contrast })} />
            {params.mode === 'dither' && (
              <Slider label="Dither strength" value={params.strength} min={0} max={1.5} step={0.01} onChange={(strength) => patch({ strength })} />
            )}
            <div className={styles.actions}>
              <button
                onClick={() =>
                  patch({ brightness: DEFAULT_PARAMS.brightness, contrast: DEFAULT_PARAMS.contrast, strength: DEFAULT_PARAMS.strength })
                }
                disabled={
                  params.brightness === DEFAULT_PARAMS.brightness &&
                  params.contrast === DEFAULT_PARAMS.contrast &&
                  params.strength === DEFAULT_PARAMS.strength
                }
              >
                Reset adjustments
              </button>
            </div>

            {usesPalette && (
            <div className="ui-field">
              <InputSlot label="Palette" input={paletteInput}>
                <select
                  value=""
                  aria-label="Palette preset"
                  onChange={(e) => {
                    const preset = PALETTES[Number(e.target.value)]
                    if (preset) patch({ palette: preset.colors })
                  }}
                >
                  <option value="" disabled>
                    Load a preset&hellip;
                  </option>
                  {PALETTES.map(({ label }, i) => (
                    <option key={label} value={i}>
                      {label}
                    </option>
                  ))}
                </select>
              </InputSlot>
              <div className={styles.swatches}>
                {params.palette.map((hex, i) => (
                  <div key={i} className="ui-swatch">
                    <input type="color" value={hex} disabled={paletteLocked} onChange={(e) => setColor(i, e.target.value)} aria-label={`Palette color ${i + 1}`} />
                    {!paletteLocked && (
                      <button
                        className="ui-swatch-remove"
                        onClick={() => patch({ palette: params.palette.filter((_, j) => j !== i) })}
                        disabled={params.palette.length <= 1}
                        aria-label={`Remove color ${i + 1}`}
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
                {!paletteLocked && (
                  <button
                    onClick={() => patch({ palette: [...params.palette, '#808080'] })}
                    disabled={params.palette.length >= MAX_PALETTE_COLORS}
                  >
                    Add color
                  </button>
                )}
              </div>
            </div>
            )}
          </div>
        </>
      }
      overlay={
        (message || unsupported) && (
          <div className={styles.messages}>
            {message && <p className={styles.message}>{message}</p>}
            {unsupported && <p className={styles.message}>WebGL 2 isn&rsquo;t available, so the dither tool can&rsquo;t run here.</p>}
          </div>
        )
      }
    >
      <canvas
        ref={canvasRef}
        className={params.mode === 'dither' || params.mode === 'ascii' ? styles.canvas : `${styles.canvas} ${styles.smooth}`}
        hidden={!sourceLabel}
      />
      {!sourceLabel && <p className={styles.empty}>Open a video or image from the File menu, or connect Noise or p5 Sketch.</p>}
    </AppFrame>
  )
}

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }) {
  return (
    <label className="ui-field">
      <span className="ui-field-header">
        {label}
        <output>{Number.isInteger(step) ? value : value.toFixed(step < 0.1 ? 2 : 1)}</output>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}
