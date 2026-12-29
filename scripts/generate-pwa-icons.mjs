import { copyFile, mkdir } from 'node:fs/promises'

// The Nubian gate identity. SVG masters and exported sizes live in scripts/assets/nubian.
const source = new URL('./assets/nubian/', import.meta.url)
const iconDir = new URL('../public/icons/', import.meta.url)
const brandDir = new URL('../public/brand/', import.meta.url)

await Promise.all([mkdir(iconDir, { recursive: true }), mkdir(brandDir, { recursive: true })])

const icons = [
  'icon-192.png',
  'icon-512.png',
  'maskable-192.png',
  'maskable-512.png',
  'apple-touch-icon.png',
  'notification-badge.png',
  'favicon-32.png',
  'favicon.ico',
]

await Promise.all([
  ...icons.map((name) => copyFile(new URL(name, source), new URL(name, iconDir))),
  copyFile(new URL('mark.svg', source), new URL('sila-mark.svg', brandDir)),
])

console.log(`Prepared Sila brand mark and ${icons.length} icons.`)
