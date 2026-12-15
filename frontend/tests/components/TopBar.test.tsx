import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TopBar } from '../../src/components/TopBar'
import { mockMatchMedia, type MockMediaQuery } from '../helpers/matchMedia'

describe('TopBar', () => {
  let media: MockMediaQuery

  beforeEach(() => {
    localStorage.clear()
    media = mockMatchMedia(false)
  })

  afterEach(() => media.restore())

  it('renders the wordmark', () => {
    render(<TopBar onDownload={() => {}} downloadDisabled={false} downloadLabel="Download video" />)
    expect(screen.getByText(/Photo/)).toBeInTheDocument()
    expect(screen.getByRole('banner')).toHaveTextContent('Photo Pile Up')
  })

  it('disables the download button when downloadDisabled', () => {
    render(<TopBar onDownload={() => {}} downloadDisabled downloadLabel="Download video" />)
    expect(screen.getByRole('button', { name: 'Download video' })).toBeDisabled()
  })

  it('calls onDownload when enabled and clicked', async () => {
    const onDownload = vi.fn()
    render(<TopBar onDownload={onDownload} downloadDisabled={false} downloadLabel="Export 40%" />)
    await userEvent.click(screen.getByRole('button', { name: 'Export 40%' }))
    expect(onDownload).toHaveBeenCalledOnce()
  })

  it('has a theme button with an accessible name containing "theme" that cycles', async () => {
    render(<TopBar onDownload={() => {}} downloadDisabled={false} downloadLabel="Download video" />)
    const btn = screen.getByRole('button', { name: /theme/i })
    expect(btn).toHaveAccessibleName(/system/i)
    await userEvent.click(btn)
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(btn).toHaveAccessibleName(/Theme: light/)
    await userEvent.click(btn)
    expect(document.documentElement.dataset.theme).toBe('dark')
    await userEvent.click(btn)
    expect(btn).toHaveAccessibleName(/Theme: system/)
  })
})
