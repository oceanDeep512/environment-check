import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatMs(ms: number | null | undefined) {
  if (ms == null) return '—'
  return `${ms} ms`
}

export function shortHash(hash: string, n = 12) {
  if (!hash) return '—'
  return hash.length <= n ? hash : `${hash.slice(0, n)}…`
}
