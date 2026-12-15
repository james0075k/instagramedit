import { MAX_PHOTOS } from '../config/site'

export type Rejection = { name: string; reason: 'type' | 'limit' | 'decode' }

const TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/avif',
])
const EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.avif']

function isSupported(file: File): boolean {
  const type = file.type.toLowerCase()
  if (type) return TYPES.has(type)
  const name = file.name.toLowerCase()
  return EXTENSIONS.some((ext) => name.endsWith(ext))
}

export function validateFiles(
  files: File[],
  existingCount: number,
  max = MAX_PHOTOS,
): { accepted: File[]; rejected: Rejection[] } {
  const accepted: File[] = []
  const rejected: Rejection[] = []
  for (const file of files) {
    if (!isSupported(file)) {
      rejected.push({ name: file.name, reason: 'type' })
    } else if (existingCount + accepted.length >= max) {
      rejected.push({ name: file.name, reason: 'limit' })
    } else {
      accepted.push(file)
    }
  }
  return { accepted, rejected }
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export function rejectionMessage(rejected: Rejection[]): string | null {
  if (rejected.length === 0) return null
  const parts: string[] = []
  const limit = rejected.filter((r) => r.reason === 'limit').length
  if (limit > 0) {
    const noun = limit === 1 ? '1 photo was' : `${limit} photos were`
    parts.push(`${noun} not added. The maximum is ${MAX_PHOTOS}.`)
  }
  const type = rejected.filter((r) => r.reason === 'type').map((r) => r.name)
  if (type.length > 0) {
    parts.push(`${joinNames(type)} ${type.length === 1 ? 'is' : 'are'} not ${type.length === 1 ? 'a supported image' : 'supported images'}.`)
  }
  const decode = rejected.filter((r) => r.reason === 'decode').map((r) => r.name)
  if (decode.length > 0) {
    parts.push(`${joinNames(decode)} could not be opened in this browser. Try JPEG or PNG.`)
  }
  return parts.join(' ')
}
