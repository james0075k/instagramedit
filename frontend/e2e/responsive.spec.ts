import { expect, test } from './fixtures.ts'

// Owner feedback round 1: the layout must work on every device. At these key sizes the page never scrolls
// sideways, and the play button and the Download control are on screen together on load.
const SIZES = [
  { width: 375, height: 812, phone: true },
  { width: 768, height: 1024, phone: false },
  { width: 1366, height: 768, phone: false },
  { width: 1920, height: 1080, phone: false },
] as const

test.afterEach(({ consoleErrors }) => {
  expect(consoleErrors).toEqual([])
})

for (const size of SIZES) {
  test(`${size.width}x${size.height}: no horizontal overflow, play and Download visible`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Upload photos' })).toBeEnabled()

    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth)

    const play = page.getByRole('button', { name: /^(Play|Pause)$/ })
    await expect(play).toBeVisible()
    await expect(play).toBeInViewport({ ratio: 1 })

    // Phones download from the bottom dock; larger screens from the top bar.
    const download = page.getByRole('button', { name: size.phone ? 'Download' : 'Download video', exact: true })
    await expect(download).toBeVisible()
    await expect(download).toBeInViewport({ ratio: 1 })

    // Desktop: the whole preview sits above the fold with its controls.
    if (size.width >= 1366) {
      await expect(page.getByRole('region', { name: 'Preview' }).locator('> div').first()).toBeInViewport({ ratio: 1 })
    }
  })
}

test('1366x768: the Vertical 3:4 preview keeps its shape and stays above the fold with play', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Upload photos' })).toBeEnabled()
  await page.getByRole('radiogroup', { name: 'Format' }).getByText('Vertical', { exact: true }).click()
  // The format picker sits below the preview; clicking it scrolled the page, so go back to the top.
  await page.evaluate(() => window.scrollTo(0, 0))
  const frame = page.getByRole('region', { name: 'Preview' }).locator('> div').first()
  await expect(frame).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: /^(Play|Pause)$/ })).toBeInViewport({ ratio: 1 })
  // The frame box (canvas, skeleton or empty state) follows the chosen format.
  const box = await page.getByRole('region', { name: 'Preview' }).locator('[data-frame]').boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width / box!.height).toBeCloseTo(3 / 4, 1)
})
