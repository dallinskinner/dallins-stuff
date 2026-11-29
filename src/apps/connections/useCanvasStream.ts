import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useFollowers, useOutput } from '../../desktop/connections'

/**
 * Offers a canvas as this app's live video, capturing it only while something is connected.
 * `onFollowers` runs whenever the number of connected inputs changes, after any stream exists: a stream only
 * gets a frame when the canvas changes, so an app that isn't animating should redraw here.
 */
export function useCanvasStream(getCanvas: () => HTMLCanvasElement | null, fps: number, onFollowers: (followers: number) => void) {
  const followers = useFollowers('live-video')
  const wanted = followers > 0
  const [stream, setStream] = useState<MediaStream>()

  const callbacksRef = useRef({ getCanvas, onFollowers })
  useLayoutEffect(() => {
    callbacksRef.current = { getCanvas, onFollowers }
  })

  useOutput('live-video', stream)

  useEffect(() => {
    if (!wanted) return
    const canvas = callbacksRef.current.getCanvas()
    if (!canvas) return
    const captured = canvas.captureStream(fps)
    setStream(captured)
    return () => {
      captured.getTracks().forEach((track) => track.stop())
      setStream(undefined)
    }
  }, [wanted, fps])

  // Declared after the stream effect, so it runs once the stream is capturing.
  useEffect(() => {
    callbacksRef.current.onFollowers(followers)
  }, [followers])
}
