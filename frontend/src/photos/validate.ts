import { MAX_PHOTOS, MAX_VIDEOS, MAX_VIDEO_BYTES } from '../config/site'
import { isVideoFile } from './video'
import type { MediaMode } from '../types'

export type Rejection = { name: string; reason: 'type' | 'limit' | 'decode' | 'wrongMode' | 'size' }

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
  mode: MediaMode = 'photo',
): { accepted: File[]; rejected: Rejection[] } {
  const accepted: File[] = []
  const rejected: Rejection[] = []
  const max = mode === 'video' ? MAX_VIDEOS : MAX_PHOTOS
  for (const file of files) {
    const video = isVideoFile(file)
    const image = !video && isSupported(file)
    if (!video && !image) {
      rejected.push({ name: file.name, reason: 'type' })
    } else if (video !== (mode === 'video')) {
      rejected.push({ name: file.name, reason: 'wrongMode' })
    } else if (existingCount + accepted.length >= max) {
      rejected.push({ name: file.name, reason: 'limit' })
    } else if (video && file.size > MAX_VIDEO_BYTES) {
      rejected.push({ name: file.name, reason: 'size' })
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

export function rejectionMessage(rejected: Rejection[], mode: MediaMode = 'photo'): string | null {
  if (rejected.length === 0) return null
  const video = mode === 'video'
  const [one, many] = video ? ['video', 'videos'] : ['photo', 'photos']
  const parts: string[] = []
  const names = (reason: Rejection['reason']) => rejected.filter((r) => r.reason === reason).map((r) => r.name)
  const limit = names('limit').length
  if (limit > 0) {
    const noun = limit === 1 ? `1 ${one} was` : `${limit} ${many} were`
    parts.push(`${noun} not added. The maximum is ${video ? MAX_VIDEOS : MAX_PHOTOS}.`)
  }
  const wrong = names('wrongMode')
  if (wrong.length > 0) {
    const verb = wrong.length === 1 ? `is a ${video ? 'photo' : 'video'}` : `are ${video ? 'photos' : 'videos'}`
    parts.push(`${joinNames(wrong)} ${verb}. Switch to ${video ? 'Photos' : 'Videos'} to add ${video ? 'photos' : 'videos'}.`)
  }
  const size = names('size')
  if (size.length > 0) parts.push(`${joinNames(size)} ${size.length === 1 ? 'is' : 'are'} larger than 1 GB.`)
  const type = names('type')
  if (type.length > 0) {
    const kind = video ? (type.length === 1 ? 'a supported video' : 'supported videos') : type.length === 1 ? 'a supported image' : 'supported images'
    parts.push(`${joinNames(type)} ${type.length === 1 ? 'is' : 'are'} not ${kind}.`)
  }
  const decode = names('decode')
  if (decode.length > 0) {
    parts.push(`${joinNames(decode)} could not be opened in this browser. ${video ? 'Try MP4 (H.264).' : 'Try JPEG or PNG.'}`)
  }
  return parts.join(' ')
}
