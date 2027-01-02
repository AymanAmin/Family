import type { LineageShare } from '../share/cards'

let current: LineageShare | null = null

/** What the branches view has open now, so that the shared picture shows the same people. */
export const setLineageShare = (value: LineageShare | null) => { current = value }
export const lineageShare = () => current
