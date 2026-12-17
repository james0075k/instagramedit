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
