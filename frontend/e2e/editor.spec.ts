import { exifRotatedJpeg, expect, isGreen, isRed, pngFiles, previewPixels, test, upload } from './fixtures.ts'

const INSTAGRAM = 'https://www.instagram.com/james.oo.7/'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  // The app mounts after the first paint; wait for real UI rather than sleeping.
  await expect(page.getByRole('button', { name: 'Upload photos' })).toBeEnabled()
})

test.afterEach(({ consoleErrors }) => {
  // /api/* is absent under `vite preview`; its 404 lines are filtered in the fixture, everything else must be clean.
  expect(consoleErrors).toEqual([])
})

test('uploading two photos replaces the samples', async ({ page }) => {
  // Sample photos are painted on an OffscreenCanvas. Where the engine lacks one (the Windows WebKit build used
  // here), the app deliberately starts empty, so the samples assertions only apply when it is supported.
  const canPaintSamples = await page.evaluate(() => typeof OffscreenCanvas !== 'undefined')
  if (canPaintSamples) await expect(page.getByText('Samples', { exact: true })).toBeVisible()
  else await expect(page.getByText('0 / 50', { exact: true })).toBeVisible()
  await upload(page, pngFiles(2))
  await expect(page.getByText('2 / 50', { exact: true })).toBeVisible()
  await expect(page.getByText('Samples', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Photo \d of 2: / })).toHaveCount(2)
})

test('the 51st photo is rejected with the maximum message', async ({ page }) => {
  await upload(page, pngFiles(50, 40))
  await expect(page.getByText('50 / 50', { exact: true })).toBeVisible()
  await upload(page, pngFiles(1, 40, 'extra'))
  await expect(page.getByRole('status')).toContainText('1 photo was not added. The maximum is 50.')
  await expect(page.getByText('50 / 50', { exact: true })).toBeVisible()
})

test('an unsupported file is rejected by name while the others are added', async ({ page }) => {
  await upload(page, [
    ...pngFiles(2),
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') },
  ])
  await expect(page.getByText('2 / 50', { exact: true })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('notes.txt is not a supported image.')
})

test('Move later reorders photos', async ({ page }) => {
  await upload(page, pngFiles(3))
  await expect(page.getByText('3 / 50', { exact: true })).toBeVisible()
  const thumb = (n: number) => page.getByRole('button', { name: new RegExp(`^Photo ${n} of 3: `) })
  await expect(thumb(1)).toHaveAttribute('aria-label', /photo-1\.png/)
  await thumb(1).click()
  await page.getByRole('button', { name: 'Move later' }).click()
  await expect(thumb(1)).toHaveAttribute('aria-label', /photo-2\.png/)
  await expect(thumb(2)).toHaveAttribute('aria-label', /photo-1\.png/)
})

test('dragging the inset on the canvas keeps the stage meta and logs no errors', async ({ page }) => {
  await upload(page, pngFiles(3, 160))
  await expect(page.getByText('3 / 50', { exact: true })).toBeVisible()
  const meta = page.getByRole('region', { name: 'Preview' }).locator('p').first()
  const before = await meta.textContent()
  await page.getByRole('button', { name: /^Photo 1 of 3: / }).click()
  await expect(page.getByText('Drag the highlighted photo, or use the Horizontal and Vertical sliders, to choose where it lands.')).toBeVisible()

  const canvas = page.getByRole('region', { name: 'Preview' }).locator('canvas')
  const box = (await canvas.boundingBox())!
  const snapshot = () => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL())
  const start = await snapshot()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3, { steps: 8 })
  await page.mouse.up()
  expect(await snapshot()).not.toBe(start)
  await expect(meta).toHaveText(before ?? "")
})

test('an EXIF-rotated photo is shown upright (portrait, red corner top-right)', async ({ page }) => {
  // Vertical 3:4 matches the upright 1500x2000 photo exactly, so the preview shows all of it.
  await page.getByRole('radiogroup', { name: 'Format' }).getByText('Vertical', { exact: true }).click()
  await upload(page, [await exifRotatedJpeg(page)])
  await expect(page.getByText('1 / 50', { exact: true })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('1 photo added.')
  // Wait for the preview to paint the photo.
  await expect.poll(async () => isRed((await previewPixels(page, [[0.75, 0.25]]))[0])).toBe(true)
  const [tl, tr, bl, br] = await previewPixels(page, [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.25, 0.75],
    [0.75, 0.75],
  ])
  // Upright: the stored top-left quadrant is now top-right. Ignoring EXIF would put red top-left.
  expect(isRed(tr)).toBe(true)
  for (const px of [tl, bl, br]) expect(isGreen(px)).toBe(true)
})

test('photos survive a reload and come back with Restore', async ({ page }) => {
  await upload(page, pngFiles(2))
  await expect(page.getByText('2 / 50', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /^Photo 1 of 2: / }).click()
  await page.getByRole('button', { name: 'Move later' }).click()
  // Saved on-device after a short pause; a hidden tab saves at once.
  await page.waitForTimeout(1500)
  await page.reload()
  const restore = page.getByRole('button', { name: 'Restore your last 2 photos' })
  await expect(restore).toBeVisible()
  await restore.click()
  await expect(page.getByText('2 / 50', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Photo 1 of 2: / })).toHaveAttribute('aria-label', /photo-2\.png/)
  await expect(page.getByRole('button', { name: /^Photo 2 of 2: / })).toHaveAttribute('aria-label', /photo-1\.png/)
  await expect(restore).toHaveCount(0)
})

test('the theme choice persists across reloads with no flash', async ({ page }) => {
  const toggle = page.getByRole('button', { name: /^Theme: / })
  await toggle.click() // system -> light
  await expect(toggle).toHaveAttribute('aria-label', /^Theme: light/)
  await toggle.click() // light -> dark
  await expect(toggle).toHaveAttribute('aria-label', /^Theme: dark/)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

  // Record data-theme the moment the document finishes parsing, before React mounts.
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      ;(window as unknown as { __themeAtDcl: string }).__themeAtDcl = document.documentElement.dataset.theme ?? ''
    })
  })
  await page.reload()
  expect(await page.evaluate(() => (window as unknown as { __themeAtDcl: string }).__themeAtDcl)).toBe('dark')
  await expect(page.getByRole('button', { name: /^Theme: dark/ })).toBeVisible()
})

test('the follow gate unlocks Download after the Instagram link is clicked', async ({ page, context, browserName }) => {
  await upload(page, pngFiles(2))
  await expect(page.getByText('2 / 50', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Download video' }).first().click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  const follow = dialog.getByRole('link', { name: /Follow @james\.oo\.7 on Instagram/ })
  await expect(follow).toHaveAttribute('href', INSTAGRAM)
  await expect(follow).toHaveAttribute('target', '_blank')
  await expect(follow).toHaveAttribute('rel', 'noopener noreferrer')
  const download = dialog.getByRole('button', { name: 'Download video' })
  await expect(download).toBeDisabled()

  // Never reach the network: serve the popup an empty page, then close it.
  await context.route('https://www.instagram.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>stub</title>' }),
  )
  const popupPromise = page.waitForEvent('popup', { timeout: 5000 }).catch(() => null)
  await follow.click()
  const popup = await popupPromise
  // Chromium reliably reports the new tab; the Windows WebKit build may not, so it stays tolerant there.
  if (browserName === 'chromium') {
    expect(popup).not.toBeNull()
    await popup!.waitForLoadState()
    expect(popup!.url()).toBe(INSTAGRAM)
  }
  await popup?.close()

  await expect(download).toBeEnabled()
  expect(await page.evaluate(() => localStorage.getItem('ppu:followed'))).toBe('1')
})
