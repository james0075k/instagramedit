import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FollowGateModal } from '../../src/gate/FollowGateModal'
import { StatsBadge } from '../../src/components/StatsBadge'
import * as client from '../../src/api/client'

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 202 })))
})

const LINK = /Follow @james\.oo\.7 on Instagram/

describe('FollowGateModal', () => {
  it('renders nothing when closed', () => {
    render(<FollowGateModal open={false} onClose={() => {}} onDownload={() => {}} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('has a labelled dialog with Download disabled initially and focus on the follow link', async () => {
    render(<FollowGateModal open onClose={() => {}} onDownload={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: 'One last step' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('button', { name: 'Download video' })).toBeDisabled()
    expect(screen.getByText('Tap follow to unlock your download.')).toBeInTheDocument()
    expect(dialog).toHaveTextContent('Then come back to this tab to download.')
    await waitFor(() => expect(screen.getByRole('link', { name: LINK })).toHaveFocus())
  })

  it('follow link is a real external link', () => {
    render(<FollowGateModal open onClose={() => {}} onDownload={() => {}} />)
    const link = screen.getByRole('link', { name: LINK })
    expect(link).toHaveAttribute('href', 'https://www.instagram.com/james.oo.7/')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('clicking follow unlocks Download, stores the flag and tracks the click', async () => {
    const track = vi.spyOn(client, 'trackEvent')
    const onDownload = vi.fn()
    const user = userEvent.setup()
    render(<FollowGateModal open onClose={() => {}} onDownload={onDownload} />)
    await user.click(screen.getByRole('link', { name: LINK }))
    expect(localStorage.getItem('ppu:followed')).toBe('1')
    expect(track).toHaveBeenCalledWith('follow_click')
    expect(screen.getByRole('link', { name: 'Following - thank you' })).toBeInTheDocument()
    expect(screen.queryByText('Tap follow to unlock your download.')).toBeNull()
    const download = screen.getByRole('button', { name: 'Download video' })
    expect(download).toBeEnabled()
    await user.click(download)
    expect(onDownload).toHaveBeenCalledTimes(1)
  })

  it('Escape and backdrop click close', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<FollowGateModal open onClose={onClose} onDownload={() => {}} />)
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
    await user.click(screen.getByTestId('follow-gate-backdrop'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('traps focus with Tab and Shift+Tab', async () => {
    const user = userEvent.setup()
    render(<FollowGateModal open onClose={() => {}} onDownload={() => {}} />)
    const link = screen.getByRole('link', { name: LINK })
    await waitFor(() => expect(link).toHaveFocus())
    await user.click(link) // unlock so Download is focusable
    const download = screen.getByRole('button', { name: 'Download video' })
    link.focus()
    await user.tab({ shift: true })
    expect(download).toHaveFocus()
    await user.tab()
    expect(link).toHaveFocus()
  })

  it('restores focus on close', async () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()
    const { rerender } = render(<FollowGateModal open onClose={() => {}} onDownload={() => {}} />)
    await waitFor(() => expect(screen.getByRole('link', { name: LINK })).toHaveFocus())
    rerender(<FollowGateModal open={false} onClose={() => {}} onDownload={() => {}} />)
    expect(trigger).toHaveFocus()
    trigger.remove()
  })

  it('works when localStorage throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied')
    })
    const user = userEvent.setup()
    render(<FollowGateModal open onClose={() => {}} onDownload={() => {}} />)
    await user.click(screen.getByRole('link', { name: LINK }))
    expect(screen.getByRole('button', { name: 'Download video' })).toBeEnabled()
  })

  it('contains no emoji', () => {
    render(<FollowGateModal open onClose={() => {}} onDownload={() => {}} />)
    expect(screen.getByRole('dialog').textContent ?? '').not.toMatch(/\p{Extended_Pictographic}/u)
  })
})

describe('StatsBadge', () => {
  it('renders nothing when getStats returns null', async () => {
    const spy = vi.spyOn(client, 'getStats').mockResolvedValue(null)
    const { container } = render(<StatsBadge />)
    await waitFor(() => expect(spy).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing below 100', async () => {
    const spy = vi.spyOn(client, 'getStats').mockResolvedValue({ videosCreated: 99, followClicks: 0, uploads: 0, users: 0 })
    const { container } = render(<StatsBadge />)
    await waitFor(() => expect(spy).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the count at 100 or more', async () => {
    vi.spyOn(client, 'getStats').mockResolvedValue({ videosCreated: 1234, followClicks: 0, uploads: 0, users: 0 })
    render(<StatsBadge />)
    expect(await screen.findByText(`${new Intl.NumberFormat().format(1234)} piles made`)).toBeInTheDocument()
  })
})
