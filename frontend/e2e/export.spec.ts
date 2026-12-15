import { readFile } from 'node:fs/promises'
import { expect, pngFiles, test, upload } from './fixtures.ts'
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
  await page.getByText('Vertical', { exact: true }).click()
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
  // totalDurationMs(3, 1) = 3500 ms
  expect(info.durationSec).toBeGreaterThan(3.4)
  expect(info.durationSec).toBeLessThan(3.6)
  await expect(page.getByRole('status')).toContainText('Your video is ready.')
})

test('cancelling an export re-enables the controls and a new export succeeds', async ({ page }) => {
  // Many photos make the export long enough to cancel mid-way.
  await upload(page, pngFiles(30, 200))
  await expect(page.getByText('30 / 50', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Download video' }).first().click()
  const progress = page.getByRole('group', { name: 'Making your video' })
  await expect(progress).toBeVisible()
  await expect(page.getByRole('button', { name: 'Upload photos' })).toBeDisabled()
  await progress.getByRole('button', { name: 'Cancel' }).click()

  await expect(progress).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('Video export cancelled.')
  await expect(page.getByRole('button', { name: 'Upload photos' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Download video' }).first()).toBeEnabled()
  await expect(page.getByRole('radio', { name: 'Vertical' })).toBeEnabled()

  const downloadPromise = page.waitForEvent('download', { timeout: 150_000 })
  await page.getByRole('button', { name: 'Download video' }).first().click()
  const download = await downloadPromise
  const info = inspectMp4(await readFile(await download.path()))
  expect(info.hasMoov).toBe(true)
  expect(info.width).toBeGreaterThan(0)
})
