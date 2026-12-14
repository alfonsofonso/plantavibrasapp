import { pinsOf, type GlobePin } from './globe'

/**
 * The woods on the globe: every Save file in ./woods/, bundled with the page.
 * To add a performance, drop its bosc-….json there and push.
 */
export const GALLERY: GlobePin[] = pinsOf(import.meta.glob('./woods/*.json', { eager: true }))
