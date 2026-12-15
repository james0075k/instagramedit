import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { THEME_STORAGE_KEY, useTheme } from '../../src/theme/useTheme'
import { mockMatchMedia, type MockMediaQuery } from '../helpers/matchMedia'

describe('useTheme', () => {
  let media: MockMediaQuery

  beforeEach(() => {
    localStorage.clear()
    delete document.documentElement.dataset.theme
  })

  afterEach(() => {
    media?.restore()
  })

  it('uses the storage key ppu:theme', () => {
    expect(THEME_STORAGE_KEY).toBe('ppu:theme')
  })

  it('defaults to system and resolves from matchMedia', () => {
    media = mockMatchMedia(true)
    const { result } = renderHook(() => useTheme())
    expect(result.current.choice).toBe('system')
    expect(result.current.resolved).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('setChoice("dark") persists ppu:theme=dark and sets data-theme', () => {
    media = mockMatchMedia(false)
    const { result } = renderHook(() => useTheme())
    act(() => result.current.setChoice('dark'))
    expect(localStorage.getItem('ppu:theme')).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(result.current.choice).toBe('dark')
    expect(result.current.resolved).toBe('dark')
  })

  it('reads a stored choice on mount', () => {
    media = mockMatchMedia(true)
    localStorage.setItem('ppu:theme', 'light')
    const { result } = renderHook(() => useTheme())
    expect(result.current.choice).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('ignores invalid stored values', () => {
    media = mockMatchMedia(false)
    localStorage.setItem('ppu:theme', 'purple')
    const { result } = renderHook(() => useTheme())
    expect(result.current.choice).toBe('system')
    expect(result.current.resolved).toBe('light')
  })

  it('follows matchMedia changes while on system', () => {
    media = mockMatchMedia(false)
    const { result } = renderHook(() => useTheme())
    expect(result.current.resolved).toBe('light')
    act(() => media.setMatches(true))
    expect(result.current.resolved).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('does not follow matchMedia when an explicit choice is set', () => {
    media = mockMatchMedia(false)
    const { result } = renderHook(() => useTheme())
    act(() => result.current.setChoice('light'))
    act(() => media.setMatches(true))
    expect(result.current.resolved).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
  })
})
