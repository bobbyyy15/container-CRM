import { useState } from 'react'
import { avatarUrl, initialsOf } from '../../lib/myProfile'

/**
 * A person's picture, or their initials when they have none (or it fails to load).
 * Decorative by default: the name is always shown or announced next to it.
 */
export default function Avatar({ path, src, name, fallback, size = 26, className = '' }: {
  path?: string | null
  /** A ready URL (e.g. a local preview); wins over `path`. */
  src?: string | null
  name?: string | null
  fallback?: string | null
  size?: number
  className?: string
}) {
  const url = src ?? avatarUrl(path)
  const [failed, setFailed] = useState<string | null>(null)
  const showImg = url && failed !== url
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size * (size > 40 ? 0.32 : 0.42))) }
  return (
    <span className={`avatar${showImg ? ' has-img' : ''} ${className}`.trim()} style={style} aria-hidden="true">
      {showImg
        ? <img src={url} alt="" draggable={false} onError={() => setFailed(url)} />
        : initialsOf(name, fallback)}
    </span>
  )
}
