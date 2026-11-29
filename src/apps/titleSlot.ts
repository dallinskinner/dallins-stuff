import { createContext } from 'react'

/** The spot beside a window's title where its app can add to it (e.g. the document name), via a portal. */
export const TitleSlotContext = createContext<HTMLElement | null>(null)
