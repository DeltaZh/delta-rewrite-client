import { useEffect, useState } from 'react'

export type LayoutMode = 'wide' | 'medium' | 'narrow'

export function useMediaLayout(): LayoutMode {
  const [mode, setMode] = useState<LayoutMode>(() => classify(window.innerWidth))

  useEffect(() => {
    const onResize = () => setMode(classify(window.innerWidth))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  return mode
}

function classify(width: number): LayoutMode {
  if (width >= 1100) return 'wide'
  if (width >= 800) return 'medium'
  return 'narrow'
}
