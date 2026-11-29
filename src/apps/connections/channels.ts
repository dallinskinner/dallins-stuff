/** The kinds of live data one app can follow from another. To add one, add it here, list it in the source
 *  app's registry `provides`, publish it with `useOutput` and follow it with `useInput`. */
export interface ChannelData {
  /** Most-used first. `weight` is relative (e.g. a pixel count); receivers normalize it. */
  palette: { hex: string; weight: number }[]
  'live-video': MediaStream
}

export type ChannelType = keyof ChannelData

export const CHANNELS: {
  [T in ChannelType]: {
    /** Whether two published values are the same, so republishing one doesn't update anything. */
    same: (a: ChannelData[T], b: ChannelData[T]) => boolean
  }
} = {
  palette: {
    same: (a, b) => a.length === b.length && a.every((color, i) => color.hex === b[i].hex && color.weight === b[i].weight),
  },
  'live-video': { same: (a, b) => a === b },
}
