import { readFile } from 'node:fs/promises'
import { exifRotatedJpeg, expect, pngFiles, test, upload } from './fixtures.ts'
import { inspectMp4 } from './mp4.ts'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ppu:followed', '1'))
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Upload photos' })).toBeEnabled()
})

test.afterEach(({ consoleErrors }) => {
  expect(consoleErrors).toEqual([])
})

test('exports a real vertical HD MP4', async ({ page }) => {
  await upload(page, pngFiles(3, 200))
  await expect(page.getByText('3 / 50', { exact: true })).toBeVisible()
  await page.getByRole('radiogroup', { name: 'Format' }).getByText('Vertical', { exact: true }).click()
  await page.getByText('HD', { exact: true }).click()

  const downloadPromise = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: 'Download video' }).first().click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^photo-pile-up-vertical-hd\.mp4$/)

  const path = await download.path()
  const info = inspectMp4(await readFile(path))
  expect(info.hasFtyp).toBe(true)
  expect(info.hasMoov).toBe(true)
  expect(info.moovBeforeMdat).toBe(true)
  expect(info.width).toBe(1200)
  expect(info.height).toBe(1600)
  // totalDurationMs(3, 1) = 3 * 180 + 1215 + 1350 = 3105 ms
  expect(info.durationSec).toBeGreaterThan(3.0)
  expect(info.durationSec).toBeLessThan(3.2)
  await expect(page.getByRole('status')).toContainText('Your video is ready.')
})

test('cancelling an export re-enables the controls and a new export succeeds', async ({ page }) => {
  // 50 photos make a 72 s video (2154 frames), so Cancel always lands mid-export.
  await upload(page, pngFiles(50, 200))
  await expect(page.getByText('50 / 50', { exact: true })).toBeVisible()
  await page.getByText('HD', { exact: true }).click()
  let downloads = 0
  page.on('download', () => downloads++)

  await page.getByRole('button', { name: 'Download video' }).first().click()
  const progress = page.getByRole('group', { name: 'Making your video' })
  await expect(progress).toBeVisible()
  await expect(progress.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await expect(page.getByRole('button', { name: 'Upload photos' })).toBeDisabled()
  await progress.getByRole('button', { name: 'Cancel' }).click()

  await expect(progress).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('Video export cancelled.')
  expect(downloads).toBe(0)
  await expect(page.getByRole('button', { name: 'Upload photos' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Download video' }).first()).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Download video' }).first()).toBeFocused()
  await expect(page.getByRole('radio', { name: 'Vertical' })).toBeEnabled()

  const downloadPromise = page.waitForEvent('download', { timeout: 240_000 })
  await page.getByRole('button', { name: 'Download video' }).first().click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('photo-pile-up-horizontal-hd.mp4')
  const info = inspectMp4(await readFile(await download.path()))
  expect(info.hasMoov).toBe(true)
  expect(info.moovBeforeMdat).toBe(true)
  expect(info.width).toBe(1600)
  expect(info.height).toBe(1200)
  // totalDurationMs(50, 1) = 50 * 180 + 25 * 1215 + 24 * 1350 = 71775 ms
  expect(info.durationSec).toBeGreaterThan(71.7)
  expect(info.durationSec).toBeLessThan(71.9)
})

test('exports a video that includes an EXIF-rotated photo', async ({ page }) => {
  await upload(page, [await exifRotatedJpeg(page), ...pngFiles(1, 200)])
  await expect(page.getByText('2 / 50', { exact: true })).toBeVisible()
  await page.getByRole('radiogroup', { name: 'Format' }).getByText('Vertical', { exact: true }).click()
  await page.getByText('HD', { exact: true }).click()

  const downloadPromise = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: 'Download video' }).first().click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('photo-pile-up-vertical-hd.mp4')
  const info = inspectMp4(await readFile(await download.path()))
  expect(info.moovBeforeMdat).toBe(true)
  expect(info.width).toBe(1200)
  expect(info.height).toBe(1600)
  // totalDurationMs(2, 1) = 2 * 180 + 1215 = 1575 ms
  expect(info.durationSec).toBeGreaterThan(1.5)
  expect(info.durationSec).toBeLessThan(1.7)
  await expect(page.getByRole('status')).toContainText('Your video is ready.')
})

const media = (name: string, mimeType: string) => async () => ({
  name,
  mimeType,
  buffer: await readFile(new URL(`./media/${name}`, import.meta.url)),
})

const videosMode = (page: import('@playwright/test').Page) =>
  page.getByRole('radiogroup', { name: 'Make a video from' }).getByRole('radio', { name: 'Videos' }).click()

test('videos mode exports the clips, each playing whole', async ({ page }) => {
  const [mp4, webm] = await Promise.all([media('clip-landscape.mp4', 'video/mp4')(), media('clip-bars.webm', 'video/webm')()])
  await videosMode(page)
  await expect(page.getByRole('heading', { name: 'Videos' })).toBeVisible()
  await upload(page, [mp4, webm])
  await expect(page.getByText('2 / 10', { exact: false })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('2 videos added.')
  await page.getByText('HD', { exact: true }).click()

  const downloadPromise = page.waitForEvent('download', { timeout: 120_000 })
  await page.getByRole('button', { name: 'Download video' }).first().click()
  const download = await downloadPromise
  // Set SAVE_MP4 to a path to keep the file for a manual look.
  if (process.env.SAVE_MP4) await download.saveAs(process.env.SAVE_MP4)
  const info = inspectMp4(await readFile(await download.path()))
  expect(info.width).toBe(1600)
  expect(info.height).toBe(1200)
  // The whole 5 s MP4 + the whole 3 s WebM + one 1215 ms transition = 9215 ms.
  expect(info.durationSec).toBeGreaterThan(9.17)
  expect(info.durationSec).toBeLessThan(9.32)
  await expect(page.getByRole('status')).toContainText('Your video is ready.')
})

test('photos and videos never mix, and switching modes keeps each list', async ({ page }) => {
  const mp4 = await media('clip-landscape.mp4', 'video/mp4')()
  await upload(page, [...pngFiles(2, 200), mp4])
  await expect(page.getByRole('status')).toContainText('2 photos added. clip-landscape.mp4 is a video. Switch to Videos to add videos.')
  await expect(page.getByText('2 / 50', { exact: false })).toBeVisible()

  await videosMode(page)
  await expect(page.getByText('0 / 10', { exact: false })).toBeVisible()
  await upload(page, [...pngFiles(1, 200), mp4])
  await expect(page.getByRole('status')).toContainText('1 video added. photo-1.png is a photo. Switch to Photos to add photos.', { timeout: 60_000 })

  await page.getByRole('radiogroup', { name: 'Make a video from' }).getByRole('radio', { name: 'Photos' }).click()
  await expect(page.getByText('2 / 50', { exact: false })).toBeVisible()
})

test('an 11th video is refused with the video limit message', async ({ page }) => {
  const mp4 = await media('clip-landscape.mp4', 'video/mp4')()
  const clips = Array.from({ length: 11 }, (_, i) => ({ ...mp4, name: `clip-${i + 1}.mp4` }))
  await videosMode(page)
  await upload(page, clips)
  await expect(page.getByRole('status')).toContainText('1 video was not added. The maximum is 10.', { timeout: 60_000 })
  await expect(page.getByText('10 / 10', { exact: false })).toBeVisible()
})
