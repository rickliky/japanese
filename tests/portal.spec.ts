import { expect, test } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { addDays, jstDate } from '../src/progress.ts'

test('Pages subpath, reload, ruby and small-screen layout', async ({ page }) => {
  await page.goto('./#lesson/day-001/study')
  await expect(page.getByRole('heading', { name: 'Introducing yourself' })).toBeVisible()
  await expect(page.locator('ruby rt').filter({ hasText: 'わたし' }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'What you’ll learn' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'What counts as enough today?' })).toBeVisible()
  await page.getByRole('button', { name: 'See today’s plan' }).click()
  await expect(page.getByRole('region', { name: 'Your 60-minute plan' })).toBeFocused()
  await expect(page.getByRole('button', { name: /Kana & reading.*15 min/ })).toBeVisible()
  await page.getByRole('button', { name: /Listening & shadowing.*10 min/ }).click()
  await expect(page.getByRole('region', { name: 'Listening and shadowing' })).toBeFocused()
  await page.getByRole('link', { name: 'Open audio-only check' }).click()
  await expect(page.getByRole('navigation', { name: 'Check type' }).getByRole('link', { name: /^listening$/i })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: 'Back to this activity' }).click()
  await expect(page.getByRole('region', { name: 'Listening and shadowing' })).toBeFocused()
  await page.getByText('Reading & audio settings', { exact: true }).click()
  await page.getByLabel('Furigana', { exact: true }).uncheck()
  await expect(page.locator('ruby rt')).toHaveCount(0)
  await page.getByText('Japanese-only partner sheet', { exact: true }).click()
  await expect(page.getByText('お名前は何ですか？', { exact: false })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
  if (page.viewportSize()!.width <= 540) {
    const headerNav = page.getByRole('navigation', { name: 'Main navigation' })
    expect(await headerNav.locator('a').evaluateAll(links => new Set(links.map(link => link.getBoundingClientRect().top)).size)).toBe(2)
  }
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Introducing yourself' })).toBeVisible()
  await expect(page.locator('ruby rt')).toHaveCount(0)
  await page.getByRole('link', { name: 'Lessons', exact: true }).click()
  await page.getByRole('link', { name: 'Where you live and work' }).click()
  await expect(page.getByRole('heading', { name: 'Where you live and work' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'One Cantonese 喺, two Japanese patterns' })).toBeVisible()
  await page.goto('./#lesson/day-003/study')
  await expect(page.getByRole('heading', { name: 'Use 嘅 and 都 as quick prompts' })).toBeVisible()
  await page.goto('./#lesson/day-003/check')
  await expect(page.getByRole('heading', { name: 'Family and personal information' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Daily check' })).toBeVisible()
  await page.goto('./#lesson/day-004/study')
  await expect(page.getByRole('heading', { name: 'Lesson unavailable' })).toBeVisible()
  await page.goto('./#progress/plan')
  const plan = page.getByRole('region', { name: 'Study plan' })
  await expect(plan).toBeFocused()
  const today = jstDate()
  await plan.getByRole('button', { name: 'Use today for Day 1' }).click()
  await expect(plan.getByLabel('Day 1 study date (JST)')).toHaveValue(today)
  await plan.getByLabel('Day 1 study date (JST)').fill(addDays(today, -1))
  await plan.getByRole('button', { name: 'Save plan locally' }).click()
  const schedule = page.locator('.daily-schedule li')
  await expect(schedule.nth(0).getByText('Overdue', { exact: true })).toBeVisible()
  await expect(schedule.nth(1).locator('time')).toHaveAttribute('datetime', today)
  await expect(schedule.nth(1).getByText('Scheduled today', { exact: true })).toBeVisible()
  await expect(schedule.nth(2).locator('time')).toHaveAttribute('datetime', addDays(today, 1))
  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await page.getByRole('link', { name: 'Open today’s lesson · Day 2' }).click()
  await expect(page.locator('.lesson-cover time')).toHaveAttribute('datetime', today)
})

test('Day 1 attempts autosave, progress round-trips, and a conflict leaves data intact', async ({ page, browser }, testInfo) => {
  // Lesson clips must work even on a device without a Japanese speech engine.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined })
    const BrowserAudio = window.Audio
    const heardClips: string[] = []
    Object.defineProperty(window, 'heardClips', { value: heardClips })
    Object.defineProperty(window, 'Audio', { value: function (source: string) {
      const player = new BrowserAudio(source)
      player.addEventListener('ended', () => heardClips.push(player.currentSrc))
      return player
    } })
  })
  await page.goto('./')
  await page.getByRole('link', { name: 'Start Day 1' }).click()
  await page.getByRole('link', { name: 'Daily check', exact: true }).click()
  await page.getByRole('button', { name: 'Start randomized kana check' }).click()
  const readings: Record<string, string> = { あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o' }
  for (let index = 0; index < 5; index++) {
    const glyph = await page.locator('.quiz-glyph').textContent()
    await page.getByRole('button', { name: readings[glyph!], exact: true }).click()
    await page.getByRole('button', { name: index === 4 ? 'See results' : 'Next kana' }).click()
  }
  await expect(page.getByRole('heading', { name: '5/5 correct' })).toBeVisible()
  const checkMenu = page.getByRole('navigation', { name: 'Check type' })
  await checkMenu.getByRole('link', { name: /^reading$/i }).click()
  await page.getByRole('button', { name: 'I’m Alex and I’m from Hong Kong.' }).click()
  await checkMenu.getByRole('link', { name: /^listening$/i }).click()
  await expect(page.locator('[lang=ja]').filter({ hasText: /出身/ })).toHaveCount(0)
  const answer = page.getByRole('button', { name: 'Where are you from?' })
  await expect(answer).toBeDisabled()
  const heardClips = () => page.evaluate(() => Reflect.get(window, 'heardClips') as string[])
  const verifyPlayback = async (button: string, expectedClips: number) => {
    await page.getByRole('button', { name: button }).click()
    // WebKit may fetch media outside the network events exposed to Playwright.
    // Wait for the native playback to finish rather than intercepting the fetch.
    await expect.poll(async () => (await heardClips()).length, { timeout: 10000 }).toBe(expectedClips)
    await expect(answer).toBeEnabled({ timeout: 10000 })
    const clip = (await heardClips()).at(-1)
    expect(clip).toMatch(/\/japanese\/audio\/clip-[a-f0-9]{16}\.mp3$/)
    return clip
  }
  const slow = await verifyPlayback('Play slow', 1)
  const natural = await verifyPlayback('Play natural speed', 2)
  expect(slow).not.toBe(natural)
  await answer.click()
  await expect(page.locator('ruby rt').filter({ hasText: 'しゅっしん' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Did you meet today’s targets?' }).getByText('3 of 4 targets met')).toBeVisible()
  await page.getByRole('link', { name: 'Open session log' }).click()
  await page.getByLabel('Kana & reading').fill('15')
  await page.getByLabel('Speaking · plan').fill('10')
  await page.getByLabel('I studied this lesson’s kana').check()
  await page.getByLabel('Result and help needed').selectOption('2')
  await page.getByRole('button', { name: 'Add evidence to draft' }).click()
  await expect(page.getByText('8 check attempts in this draft')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Did you meet today’s targets?' }).getByText('4 of 4 targets met')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)
  await page.reload()
  await expect(page.getByText('Draft restored on this browser.')).toBeVisible()
  await expect(page.getByText('25 minutes')).toBeVisible()
  await expect(page.getByText('8 check attempts in this draft')).toBeVisible()
  await page.getByRole('button', { name: 'Save study session locally' }).click()
  await expect(page.getByRole('heading', { name: 'Progress and evidence' })).toBeVisible()
  await expect(page.getByText('25 min · 8 attempts')).toBeVisible()
  await expect(page.locator('.daily-schedule li').first()).toContainText('4/4 assessment targets met · 25/60 study min')
  await expect(page.locator('.daily-schedule li').first()).not.toContainText('Day finished')
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export progress JSON' }).click()
  const download = await downloaded
  const path = await download.path()
  const original = await readFile(path)
  const exported = JSON.parse(original.toString())
  expect(exported.sessions).toHaveLength(1)
  expect(exported.sessions[0].checks).toHaveLength(8)
  const store = testInfo.outputPath('private-test-store')
  const canonical = spawnSync(process.execPath, [
    'scripts/progress.ts', 'import', path, '--store', store, '--as-of', exported.sessions[0].date,
  ], { encoding: 'utf8' })
  expect(canonical.status, canonical.stderr).toBe(0)
  const state = JSON.parse(await readFile(`${store}/current-state.json`, 'utf8'))
  expect(state.studyMinutes).toBe(25)
  expect(state.nextLessonId).toBe('day-002')

  const fresh = await browser.newPage()
  try {
    await fresh.goto('./#progress')
    const field = fresh.getByLabel('Import progress JSON')
    const valid = { name: 'progress.json', mimeType: 'application/json', buffer: original }
    await field.setInputFiles(valid)
    await expect(fresh.getByText('25 min · 8 attempts')).toHaveCount(1)
    await field.setInputFiles(valid)
    await expect(fresh.getByText('25 min · 8 attempts')).toHaveCount(1)
    exported.sessions[0].notes = 'Synthetic conflict'
    await field.setInputFiles({ ...valid, buffer: Buffer.from(JSON.stringify(exported)) })
    await expect(fresh.getByRole('alert')).toContainText('Conflicting session ID')
    await expect(fresh.getByText('25 min · 8 attempts')).toHaveCount(1)
    await fresh.getByRole('link', { name: 'Home', exact: true }).click()
    await expect(fresh.getByRole('heading', { name: 'Day 2 · Where you live and work' })).toBeVisible()
  } finally {
    await fresh.close()
  }
})
