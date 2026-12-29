import { heritageSvg, portraitSvg, type HeritageIconName } from '../lib/heritage'

export function HeritageIcon({ name }: { name: HeritageIconName }) {
  return <span className="hi-wrap" aria-hidden="true" dangerouslySetInnerHTML={{ __html: heritageSvg(name) }} />
}

/** Fills an avatar box; a real photo, when there is one, is painted over it. */
export function Portrait({ gender, name, className }: { gender: string | null | undefined; name: string; className: string }) {
  return <span className={`${className} has-portrait`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: portraitSvg(gender, name) }} />
}
