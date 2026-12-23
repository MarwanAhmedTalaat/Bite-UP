import { useState } from 'react'

// Shows a remote food image, then switches to the local asset when it fails.
function FoodImage({
  src,
  fallback,
  alt = '',
  className = '',
  loading = 'lazy',
  ...rest
}) {
  const [failedSrc, setFailedSrc] = useState('')

  const primary = typeof src === 'string' ? src.trim() : ''
  const localFallback = typeof fallback === 'string' ? fallback.trim() : ''

  let resolved = ''
  if (primary && failedSrc !== primary) {
    resolved = primary
  } else if (localFallback && failedSrc !== localFallback) {
    resolved = localFallback
  }

  if (!resolved) return null

  return (
    <img
      src={resolved}
      alt={alt}
      className={className}
      loading={loading}
      decoding="async"
      onError={() => setFailedSrc(resolved)}
      {...rest}
    />
  )
}

export default FoodImage
