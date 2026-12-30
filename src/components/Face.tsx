import { Portrait } from './Heritage'

export default function Face({ photo, gender, name }: { photo: string | null; gender: string | null; name: string }) {
  return photo ? <span className="face" aria-hidden="true"><img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" /></span> : <Portrait className="face" gender={gender} name={name} />
}
