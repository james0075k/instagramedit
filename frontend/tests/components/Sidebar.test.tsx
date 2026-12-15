import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Sidebar } from '../../src/components/Sidebar'
import * as client from '../../src/api/client'

beforeEach(() => {
  vi.restoreAllMocks()
})

const byline = () => screen.getByRole('link', { name: /Made by James/ }).parentElement!
const separators = () => byline().querySelectorAll('[data-separator]')

describe('Sidebar byline', () => {
  it('renders no separator after "Made by James" when nothing follows it', async () => {
    const spy = vi.spyOn(client, 'getStats').mockResolvedValue(null)
    render(<Sidebar />)
    await waitFor(() => expect(spy).toHaveBeenCalled())
    expect(separators()).toHaveLength(0)
    // The credit is the last thing on its row.
    expect(byline().lastElementChild).toBe(screen.getByRole('link', { name: /Made by James/ }))
  })

  it('renders one separator, followed by the badge, when the stats badge shows', async () => {
    vi.spyOn(client, 'getStats').mockResolvedValue({ videosCreated: 1234, followClicks: 0, uploads: 0 })
    render(<Sidebar />)
    const badge = await screen.findByText(`${new Intl.NumberFormat().format(1234)} piles made`)
    expect(separators()).toHaveLength(1)
    expect(separators()[0].nextElementSibling).toBe(badge)
  })

  it('keeps the privacy note and links the credit to Instagram in a new tab', async () => {
    vi.spyOn(client, 'getStats').mockResolvedValue(null)
    render(<Sidebar />)
    expect(screen.getByText('Your photos never leave your device.')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: /Made by James/ })
    expect(link).toHaveAttribute('href', 'https://www.instagram.com/james.oo.7/')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })
})
