import { describe, expect, it } from 'vitest'
import {
  INSTAGRAM_URL,
  MAX_PHOTOS,
  MIN_PHOTOS,
  SITE_NAME,
  SITE_URL,
} from '../src/config/site'

describe('site config', () => {
  it('exposes the creator link and limits', () => {
    expect(INSTAGRAM_URL).toBe('https://www.instagram.com/james.oo.7/')
    expect(MAX_PHOTOS).toBe(50)
    expect(MIN_PHOTOS).toBe(2)
    expect(SITE_NAME).toBe('Instagram Photo Pile Up Trend')
  })

  it('has an https site url without trailing slash', () => {
    expect(SITE_URL.startsWith('https://')).toBe(true)
    expect(SITE_URL.endsWith('/')).toBe(false)
  })
})
