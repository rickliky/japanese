import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { emptyFestival, ensureFestivalPlayer, recordFestivalAttempt, startFestivalRound } from '../src/festival-progress.ts'
import { readNewsEdition } from '../src/news-data.ts'
import { emptyProfile } from '../src/profile.ts'
import { addDays, emptyProgress, jstDate } from '../src/progress.ts'
import type { Workspace } from '../src/sync.ts'

const accountId = 'fa72608f-7514-44a2-9da4-4811fabce324'
const accountEmail = 'study@example.test'
const recoveryCode = 'test-password-recovery-code'
const testPassword = 'test account passphrase'
const user = { id: accountId, email: accountEmail, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const tokenSegment = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url')
function mockAccount(identity = user, initialWorkspace?: Workspace, initialPassword: string | null = testPassword) {
  const token = `${tokenSegment({ typ: 'JWT', alg: 'HS256' })}.${tokenSegment({ sub: identity.id, exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`
  let row: { revision: number; workspace: Workspace } | null = initialWorkspace ? { revision: 1, workspace: initialWorkspace } : null
  let challenge = ''
  let password = initialPassword
  const session = { access_token: token, refresh_token: 'mock-refresh-token', expires_in: 3600, token_type: 'bearer', user: identity }
  return async (context: BrowserContext) => {
    await context.route('https://nihongo-auth.test/**', async route => {
      const request = route.request()
      const url = new URL(request.url())
      const method = request.method()
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, PATCH, PUT, OPTIONS',
        'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
      }
      const reply = (json: unknown, status = 200) => route.fulfill({ json, status, headers })
      if (method === 'OPTIONS') return route.fulfill({ status: 204, headers })
      if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
        const entered = request.postDataJSON()
        if (!password || entered.email !== identity.email || entered.password !== password) {
          return reply({ msg: 'Invalid credentials', error_code: 'invalid_credentials' }, 400)
        }
        return reply(session)
      }
      if (url.pathname === '/auth/v1/recover') {
        expect(request.postDataJSON().email).toBe(identity.email)
        challenge = request.postDataJSON().code_challenge
        return reply({})
      }
      if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'pkce') {
        const { auth_code, code_verifier } = request.postDataJSON()
        if (auth_code !== recoveryCode || !challenge || typeof code_verifier !== 'string' || createHash('sha256').update(code_verifier).digest('base64url') !== challenge) {
          return reply({ msg: 'Missing or incorrect test PKCE verifier' }, 401)
        }
        challenge = ''
        return reply(session)
      }
      if (url.pathname === '/auth/v1/verify' && method === 'GET') {
        if (!challenge || url.searchParams.get('token') !== 'mock-reset-link' || url.searchParams.get('type') !== 'recovery') {
          return reply({ msg: 'Invalid test link' }, 403)
        }
        const callback = new URL(url.searchParams.get('redirect_to')!)
        callback.searchParams.set('code', recoveryCode)
        // WebKit does not allow route.fulfill to return a redirect status.
        return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(callback.href)})</script>` })
      }
      if (url.pathname === '/auth/v1/user') {
        if (method === 'PUT') {
          if (request.headers().authorization !== `Bearer ${token}`) return reply({ msg: 'Private account required' }, 401)
          password = request.postDataJSON().password
        }
        return reply(identity)
      }
      if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers })
      if (url.pathname !== '/rest/v1/study_workspaces' || request.headers().authorization !== `Bearer ${token}`) {
        return reply({ message: 'Private account required' }, 401)
      }
      if (method === 'GET') return reply(row ? [row] : [])
      if (method === 'POST') {
        if (row) return reply({ code: '23505', message: 'Already exists' }, 409)
        const { revision, workspace } = request.postDataJSON()
        row = { revision, workspace }
        return reply({}, 201)
      }
      if (method === 'PATCH') {
        if (url.searchParams.get('revision') !== `eq.${row?.revision}`) return reply([])
        row = request.postDataJSON()
        return reply([{ revision: row!.revision }])
      }
      return reply({ message: 'Unexpected test request' }, 500)
    })
  }
}

async function signIn(page: Page, email = accountEmail, password = testPassword) {
  await expect(page.getByText(`Signed in as ${email}`, { exact: true })).toHaveCount(0)
  const signInBox = page.getByText('Sign in to sync your progress', { exact: true })
  await expect(signInBox).toBeVisible()
  if (!await page.getByLabel('Email address').isVisible()) await signInBox.click()
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  const account = page.getByRole('region', { name: 'Study account' })
  await expect(account.getByText(`Signed in as ${email}`, { exact: true })).toBeVisible()
  await expect(account.getByText('Synced', { exact: true })).toBeVisible()
}

test('an unfinished kana check and saved study dates follow a signed-in account to another browser', async ({ page, browser, context, baseURL }) => {
  const addMock = mockAccount()
  await addMock(context)
  await page.goto('./#lesson/day-001/study/kana')
  await expect(page.getByRole('region', { name: 'Kana and reading' })).toBeFocused()
  await page.goto('./#progress/plan')
  await signIn(page)
  await page.goto('./#progress/plan')
  await page.getByRole('button', { name: 'Use today for Day 1' }).click()
  await page.getByRole('button', { name: 'Save and sync plan' }).click()
  await expect(page.locator('.daily-schedule time')).toHaveCount(3)
  const startDate = await page.locator('.daily-schedule time').first().getAttribute('datetime')
  await page.getByRole('link', { name: 'Study profile' }).click()
  await page.getByLabel('What should we call you?').fill('Test Learner')
  await page.getByLabel('Your name in Japanese').fill('テスト')
  await page.getByLabel('Person 1 name').fill('Example Relative')
  await page.getByRole('combobox', { name: 'Person 1 relationship' }).selectOption('daughter')
  await page.getByRole('button', { name: 'Save study profile' }).click()
  await expect(page.getByText('Profile saved and synced.')).toBeVisible()
  await page.clock.install()
  await page.goto('./#lesson/day-001/study/kana')
  const timer = page.getByRole('region', { name: 'Study timer' })
  await expect(timer).toContainText('Tracking time on this step.')
  await page.clock.runFor(61_000)
  await page.getByRole('button', { name: 'Next: Vocabulary & retrieval' }).click()
  await page.goto('./#lesson/day-001/check/kana')
  await page.getByRole('button', { name: 'Start randomized kana check' }).click()
  const readings: Record<string, string> = { あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o' }
  for (let index = 0; index < 3; index++) {
    const glyph = await page.locator('.quiz-glyph').textContent()
    await page.getByRole('button', { name: readings[glyph!], exact: true }).click()
    await page.getByRole('button', { name: 'Next kana' }).click()
  }
  await expect(page.getByText('Draft synced. You can continue on another device.')).toBeVisible()
  await expect(page.getByText('Question 4 / 5')).toBeVisible()
  const glyph = await page.locator('.quiz-glyph').textContent()

  const second = await browser.newContext({ baseURL })
  try {
    await addMock(second)
    const desktop = await second.newPage()
    await desktop.addInitScript(() => {
      const played: { text: string; local: boolean }[] = []
      Reflect.set(window, 'personalPlayback', played)
      const voices = [
        { name: 'Network Japanese', voiceURI: 'test-network', lang: 'ja-JP', localService: false },
        { name: 'On-device Japanese', voiceURI: 'test-local', lang: 'ja-JP', localService: true },
      ]
      const synth = Object.assign(new EventTarget(), {
        getVoices: () => voices,
        speak(utterance: SpeechSynthesisUtterance) {
          played.push({ text: utterance.text, local: utterance.voice?.localService ?? false })
        },
        cancel() {},
      })
      Object.defineProperty(window, 'speechSynthesis', { value: synth })
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(public text: string) {} } })
    })
    await desktop.goto('./')
    await signIn(desktop)
    await expect(desktop.getByRole('heading', { name: '231-0823 Dashboard' })).toBeVisible()
    await desktop.getByRole('link', { name: 'Continue Day 1', exact: true }).click()
    await expect(desktop).toHaveURL(/#lesson\/day-001\/check\/kana$/)
    await expect(desktop.getByText('Question 4 / 5')).toBeVisible()
    await expect(desktop.getByRole('region', { name: 'Study timer' }).locator('strong')).toHaveText(/^1:\d\d$/)
    await desktop.getByRole('navigation', { name: 'Dashboard navigation' }).getByRole('link', { name: 'Dashboard', exact: true }).click()
    await expect(desktop).toHaveURL(/#dashboard$/)
    await desktop.getByRole('link', { name: 'Continue Day 1', exact: true }).click()
    await expect(desktop.getByText('Question 4 / 5')).toBeVisible()
    await expect(desktop.locator('.quiz-glyph')).toHaveText(glyph!)
    await expect(desktop.locator('.lesson-cover time')).toHaveAttribute('datetime', startDate!)
    await desktop.goto('./#progress')
    await desktop.reload()
    await expect(desktop.getByRole('heading', { name: 'Progress and evidence' })).toBeVisible()
    await desktop.goto('./')
    await desktop.getByRole('link', { name: 'Continue Day 1', exact: true }).click()
    await expect(desktop.getByText('Question 4 / 5')).toBeVisible()
    await desktop.getByRole('button', { name: readings[glyph!], exact: true }).click()
    await desktop.getByRole('navigation', { name: 'Lesson shortcuts' }).getByRole('button', { name: 'Results' }).click()
    await desktop.getByRole('button', { name: 'Review time or add notes' }).click()
    await expect(desktop.getByText('4 check attempts in this draft')).toBeVisible()
    await desktop.getByText('Adjust recorded time or date (optional)', { exact: true }).click()
    await desktop.getByLabel('Kana & reading').fill('15')
    await desktop.getByRole('button', { name: 'Save study session and sync' }).click()
    await expect(desktop.getByText('Study session saved.')).toBeVisible()
    await desktop.getByRole('link', { name: 'View saved progress' }).click()
    await expect(desktop.getByText('15 min · 4 attempts')).toBeVisible()
    await expect(desktop.locator('.daily-schedule li').first()).toContainText('1/6 study steps marked done')
    await desktop.goto('./#lesson/day-001/study/grammar')
    await expect(desktop.locator('.name-slot')).toHaveText('テスト')
    await desktop.goto('./#lesson/day-001/study/speaking')
    const speaking = desktop.getByRole('region', { name: 'Speaking practice' })
    await speaking.getByText('Your introduction', { exact: true }).click()
    await expect(speaking.getByText('テスト', { exact: true })).toBeVisible()
    await speaking.getByRole('button', { name: 'Listen slowly: your own name answer' }).click()
    await desktop.getByRole('region', { name: 'Interview practice and wrap-up' }).getByText('Your introduction', { exact: true }).click()
    await desktop.getByRole('region', { name: 'Interview practice and wrap-up' }).getByRole('button', { name: 'Listen slowly: your own name answer' }).click()
    expect(await desktop.evaluate(() => Reflect.get(window, 'personalPlayback'))).toEqual([
      { text: '私はテストです。', local: true },
      { text: '私はテストです。', local: true },
    ])
    await desktop.getByRole('link', { name: 'Study profile' }).click()
    await expect(desktop.getByLabel('Person 1 name')).toHaveValue('Example Relative')
    await desktop.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(desktop.getByLabel('Person 1 name')).toHaveCount(0)
    await desktop.goto('./#lesson/day-001/study/grammar')
    await expect(desktop.locator('.name-slot')).toHaveText('[your name]')
    await page.goto('./#progress')
    await page.reload()
    await expect(page.getByText('15 min · 4 attempts')).toHaveCount(1)
    await expect(page.getByText(`Signed in as ${accountEmail}`, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(page.getByText(`Signed in as ${accountEmail}`, { exact: true })).toHaveCount(0)
  } finally {
    await second.close()
  }
})

test('festival opens the synced learner profile and preserves earlier shared results', async ({ page, context }) => {
  const earlierId = crypto.randomUUID()
  const anotherEarlierId = crypto.randomUUID()
  const prior = ensureFestivalPlayer(ensureFestivalPlayer(emptyFestival, earlierId, 'Earlier Player'), anotherEarlierId, 'Other Earlier Player')
  const festival = recordFestivalAttempt(startFestivalRound(prior, earlierId, 0, '2026-12-01'), earlierId, 0, {
    id: crypto.randomUUID(), clueId: 'gate-a', at: '2026-12-01T01:00:00.000Z', help: 'none', plays: 0, slow: false,
    response: { type: 'choice', option: 0 },
  })
  await mockAccount(user, { schemaVersion: 1, progress: emptyProgress, drafts: {}, profile: { ...emptyProfile, name: 'Synced Learner' }, festival })(context)
  await page.goto('./#festival')
  await expect(page.getByRole('heading', { name: 'Family Festival' })).toBeVisible()
  await expect(page.getByLabel('Email address')).toBeVisible()
  await expect(page.getByLabel('Player nickname')).toHaveCount(0)
  await signIn(page)

  await expect(page.getByRole('heading', { name: 'Welcome, Synced Learner' })).toBeVisible()
  await expect(page.getByLabel('Player nickname')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Continue mission' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Start Day 1' }).click()
  const clue = page.locator('.festival-puzzle')
  await expect(clue).toContainText('Clue 1 of 7')
  await clue.getByRole('button', { name: 'a', exact: true }).click()
  await expect(clue.getByText('You found the clue!', { exact: false })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Synced Learner’s festival trail' })).toBeVisible()
  await page.getByRole('button', { name: 'Continue mission' }).click()
  await expect(clue).toContainText('Clue 2 of 7')
  for (let index = 0; index < 3; index++) {
    await clue.getByRole('button', { name: 'Skip this clue' }).click()
    await clue.getByRole('button', { name: 'Next clue' }).click()
  }

  const listeningAnswer = clue.getByRole('button', { name: 'Japanese language' })
  await expect(clue.locator('[lang=ja]')).toHaveCount(0)
  await expect(listeningAnswer).toHaveCount(0)
  await clue.getByRole('button', { name: /Listen at natural speed/ }).click()
  await expect(listeningAnswer).toBeEnabled()
  await listeningAnswer.click()
  await expect(clue.locator('[lang=ja]')).toContainText('日本語')
  await clue.getByRole('button', { name: 'Next clue' }).click()
  await clue.getByRole('button', { name: 'Skip this clue' }).click()
  await clue.getByRole('button', { name: 'Next clue' }).click()
  await clue.getByText('Help and partner feedback').click()
  await clue.getByLabel('Who heard the answer?').selectOption('partner')
  await clue.getByRole('button', { name: 'I said part of it or needed a little help' }).click()
  await expect(clue.getByRole('button', { name: 'Listen slowly: the example answer' })).toBeVisible()
  await clue.getByRole('button', { name: 'See my stamp' }).click()
  await expect(page.getByText('Next mission opens', { exact: false })).toBeVisible()
  await page.getByText('Placement notes for a parent', { exact: true }).click()
  await expect(page.getByText('Partner observed: 2/4', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Switch player' })).toHaveCount(0)
  await page.getByText('Earlier Festival results on this account', { exact: true }).click()
  await page.getByText('Earlier Player', { exact: true }).click()
  await expect(page.getByText('Day 1 · 2026-12-01 JST', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByText('Earlier Player', { exact: false })).toHaveCount(0)
  await expect(page.getByText('Synced Learner', { exact: false })).toHaveCount(0)
})

test('festival-only accounts open a single private trail and can resume on another device', async ({ page, context, browser, baseURL }) => {
  const email = 'festival-player@example.test'
  const account = mockAccount({
    ...user, id: '12079d2e-e887-4f1a-b78b-87f12aadc63c', email,
    app_metadata: { study_access: 'festival', festival_name: 'Festival Tester' },
    user_metadata: { study_access: 'full' },
  })
  await account(context)
  await page.clock.install()
  await page.goto('./')
  await signIn(page, email)
  await expect(page.getByRole('heading', { name: '231-0823 Dashboard' })).toBeVisible()
  await page.getByRole('link', { name: 'Open Family Festival' }).click()
  await expect(page).toHaveURL(/#festival$/)
  await expect(page.getByRole('heading', { name: 'Welcome, Festival Tester' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Nihongo navigation' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Study profile' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Maths', exact: true }).click()
  await page.getByRole('link', { name: 'Open Linear Equation (Criterion B)' }).click()
  await expect(page.getByRole('button', { name: 'Start: Parts and totals' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Dashboard navigation' }).getByRole('link', { name: 'Nihongo' }).click()
  await expect(page.getByLabel('Player nickname')).toHaveCount(0)
  await page.getByRole('button', { name: 'Start Day 1' }).click()
  const clue = page.locator('.festival-puzzle')
  await expect(clue).toContainText('Clue 1 of 7')
  const timer = page.getByRole('region', { name: 'Festival study timer' })
  await expect(timer).toContainText('Tracking')
  await page.clock.runFor(17_000)
  await expect(timer.locator('strong')).toHaveText(/^0:(1[6-9]|2\d)$/)
  await clue.getByRole('button', { name: 'a', exact: true }).click()
  await expect(clue.getByText('You found the clue!', { exact: false })).toBeVisible()
  await timer.getByRole('button', { name: 'Back to trail' }).click()
  const savedTime = await timer.locator('strong').innerText()
  await expect(timer).toContainText('Starts during practice')
  await page.clock.runFor(30_000)
  await expect(timer.locator('strong')).toHaveText(savedTime)
  await expect(timer).not.toContainText('syncing')
  await page.goto('./#lesson/day-001/study')
  await expect(page).toHaveURL(/#festival$/)
  await expect(page.getByRole('heading', { name: 'Introducing yourself' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Switch player' })).toHaveCount(0)

  const other = await browser.newContext({ baseURL })
  try {
    await account(other)
    const phone = await other.newPage()
    await phone.goto('./')
    await signIn(phone, email)
    await phone.getByRole('link', { name: 'Open Family Festival' }).click()
    await expect(phone).toHaveURL(/#festival$/)
    await expect(phone.getByRole('region', { name: 'Festival study timer' }).locator('strong')).toHaveText(savedTime)
    await phone.getByRole('button', { name: 'Continue mission' }).click()
    await expect(phone.locator('.festival-puzzle')).toContainText('Clue 2 of 7')
  } finally {
    await other.close()
  }
})

test('conversation accounts resume audio-first check-ins and use private encounter notes to pick a review', async ({ page, context }) => {
  const email = 'conversation-learner@example.test'
  await mockAccount({
    ...user, id: '44497de2-c874-4eee-a99a-2b2f16b698b3', email, app_metadata: { study_access: 'conversation' },
  }, { schemaVersion: 1, progress: emptyProgress, drafts: {}, profile: { ...emptyProfile, name: 'Conversation Learner' } })(context)
  await page.goto('./#conversation-study')
  await expect(page.getByRole('heading', { name: 'Conversation Practice' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start check-in' })).toHaveCount(0)
  await signIn(page, email)
  await expect(page).toHaveURL(/#conversation-study$/)
  await expect(page.getByText('Welcome, Conversation Learner.', { exact: false })).toBeVisible()
  const navigation = page.getByRole('navigation', { name: 'Dashboard navigation' })
  await expect(page.getByRole('navigation', { name: 'Nihongo navigation' })).toHaveCount(0)
  await navigation.getByRole('link', { name: 'Dashboard', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Open Conversation Practice' })).toBeVisible()
  await navigation.getByRole('link', { name: 'Maths', exact: true }).click()
  await page.getByRole('link', { name: 'Open Linear Equation (Criterion B)' }).click()
  await expect(page.getByRole('button', { name: 'Start: Parts and totals' })).toBeVisible()
  await navigation.getByRole('link', { name: 'Nihongo' }).click()
  await page.getByText('Study plan', { exact: true }).click()
  await page.getByLabel('Study length (optional)').selectOption('30')
  await page.getByLabel('Thu', { exact: true }).check()
  await page.getByRole('button', { name: 'Save my plan' }).click()
  await expect(page.getByText('Plan synced.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Build a sentence' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Start check-in' }).click()
  const diagnostic = page.getByRole('region', { name: 'Communication check-in', exact: true })
  const answer = diagnostic.getByRole('button', { name: 'Practice', exact: true })
  await expect(diagnostic.locator('[lang=ja]')).toHaveCount(0)
  await expect(answer).toHaveCount(0)
  await diagnostic.getByRole('button', { name: 'Listen at natural speed: the speaker' }).click()
  await expect(answer).toBeEnabled()
  await answer.click()
  await expect(diagnostic.locator('[lang=ja]')).toContainText('練習')
  await page.reload()
  await page.getByRole('button', { name: 'Continue check-in' }).click()
  await expect(diagnostic.getByText('Your friend is explaining a plan.', { exact: false })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Conversation study timer' })).toContainText('30 min plan')
  for (let question = 2; question <= 6; question++) {
    await expect(diagnostic.getByText(new RegExp(`· ${question} of 6`))).toBeVisible()
    await diagnostic.getByRole('button', { name: 'Skip for now' }).click()
    await diagnostic.getByRole('button', { name: question === 6 ? 'Continue to coach practice' : 'Next question' }).click()
  }
  const coach = page.getByRole('region', { name: 'Coach rehearsal' })
  await expect(coach.getByRole('heading', { name: 'What does the coach want you to work on?' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to today' }).click()
  await page.getByRole('button', { name: 'Build a sentence' }).click()
  await expect(page.getByRole('heading', { name: 'Build a sentence' })).toBeFocused()
  await expect(page.getByRole('region', { name: 'Conversation study timer' })).toContainText('Tracking')
  await page.getByRole('button', { name: 'Back to today' }).click()
  await page.getByRole('button', { name: 'Coach phrase card' }).click()
  const card = page.getByRole('region', { name: 'Take it to practice' })
  await expect(card.getByRole('button', { name: 'Listen slowly: What should I work on?' })).toBeEnabled()
  await card.getByRole('button', { name: 'Log an encounter' }).click()
  await page.getByText('Optional details', { exact: false }).click()
  await page.getByLabel('Encounter date (JST)').fill(addDays(jstDate(), -1))
  await page.getByLabel('What help did you need?').selectOption('with a cue or repetition')
  await page.getByLabel('What was hard to understand or say?').fill('I heard the day but missed whether it had changed.')
  await page.getByLabel('What should we practise next?').selectOption('clarification')
  await page.getByRole('button', { name: 'Save encounter reflection' }).click()
  await expect(page.getByText('Encounter saved.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Start today’s review' }).click()
  const review = page.getByRole('region', { name: 'Phrase review', exact: true })
  await expect(review.getByText('The coach changes the practice plan.', { exact: false })).toBeVisible()
  await review.getByRole('button', { name: 'Skip for now' }).click()
  await expect(review.getByRole('button', { name: 'Listen slowly: an example answer' })).toBeVisible()
  await review.getByRole('button', { name: 'Finish review' }).click()
  await expect(page.getByText('Review scheduled for', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByText('Conversation Learner', { exact: false })).toHaveCount(0)
  await expect(page.getByText('I heard the day', { exact: false })).toHaveCount(0)
})

test('conversation timing runs on practice screens and keeps unsynced time through reload', async ({ page, context, browser, baseURL }) => {
  const identity = { ...user, id: 'a9fbb6c6-dc21-4ef7-b8d3-7c99b5399e8f', email: 'time-learner@example.test',
    app_metadata: { study_access: 'conversation' } }
  const addMock = mockAccount(identity, { schemaVersion: 1, progress: emptyProgress, drafts: {} })
  await addMock(context)
  await page.clock.install()
  await page.goto('./#conversation-study')
  await signIn(page, identity.email)
  const timer = page.getByRole('region', { name: 'Conversation study timer' })
  const clock = timer.locator('strong')
  await expect(clock).toHaveText('0:00')
  await page.getByRole('button', { name: 'Coach phrase card' }).click()
  await expect(timer).toContainText('Tracking')
  await page.clock.runFor(5_000)
  await expect(clock).toHaveText(/^0:0[5-9]$/)
  await timer.getByRole('button', { name: 'Pause timer' }).click()
  const paused = await clock.innerText()
  await page.clock.runFor(20_000)
  await expect(clock).toHaveText(paused)
  await timer.getByRole('button', { name: 'Resume timer' }).click()

  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(timer).toContainText('Waiting for this tab')
  const beforeAway = await clock.innerText()
  await page.clock.runFor(30_000)
  await expect(clock).toHaveText(beforeAway)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))

  let disconnected = true
  await context.route('https://nihongo-auth.test/rest/v1/study_workspaces?*', route =>
    disconnected && route.request().method() === 'PATCH'
      ? route.fulfill({ status: 400, json: { message: 'Test connection interrupted' }, headers: { 'access-control-allow-origin': '*' } })
      : route.fallback())
  await page.getByRole('button', { name: 'Start off-page timer' }).click()
  await expect(timer).toContainText('Off-page practice')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.clock.runFor(63_000)
  await expect.poll(async () => {
    const [minutes, seconds] = (await clock.innerText()).split(':').map(Number)
    return minutes * 60 + seconds
  }).toBeGreaterThanOrEqual(67)
  await timer.getByRole('button', { name: 'Back to today' }).click()
  await expect(timer).toContainText('Starts during practice')
  await expect(timer).toContainText('waiting to sync')
  const expected = await clock.innerText()
  await page.clock.runFor(20_000)
  await expect(clock).toHaveText(expected)
  disconnected = false
  await page.reload()
  await expect(clock).toHaveText(expected)
  await expect(timer).not.toContainText('syncing')

  const nextDevice = await browser.newContext({ baseURL })
  try {
    await addMock(nextDevice)
    const device = await nextDevice.newPage()
    await device.goto('./#conversation-study')
    await signIn(device, identity.email)
    await expect(device.getByRole('region', { name: 'Conversation study timer' }).locator('strong')).toHaveText(expected)
  } finally {
    await nextDevice.close()
  }
})

test('maths sign-in returns to the mission map and saves equations, hints and time to the correct account', async ({ page, context, browser, baseURL }) => {
  const email = 'maths-learner@example.test'
  const addMock = mockAccount({ ...user, id: '03c591a4-a679-4c30-a581-4055fb3d5690', email })
  await addMock(context)
  await page.clock.install()
  await page.goto('./')
  await page.getByRole('link', { name: 'Maths', exact: true }).click()
  await page.getByRole('link', { name: 'Open Linear Equation (Criterion B)' }).click()
  await expect(page.getByRole('heading', { name: 'Start with a worked example' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start: Parts and totals' })).toHaveCount(0)
  await page.getByText('Try a sample problem', { exact: true }).click()
  await page.getByRole('button', { name: '9 + x = 17', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'That fits!' })).toBeVisible()
  await signIn(page, email)
  await expect(page).toHaveURL(/#maths\/linear-equation$/)

  await page.getByRole('button', { name: 'Start: Parts and totals' }).click()
  const timer = page.getByRole('region', { name: 'Maths study timer' })
  await expect(timer).toContainText('Tracking')
  await page.clock.runFor(16_000)
  await page.getByRole('button', { name: '9 + x = 17', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'That fits!' })).toBeVisible()
  await expect(page.getByText('Check: 9 + 8 = 17.', { exact: false })).toBeVisible()
  await timer.getByRole('button', { name: 'Back to missions' }).click()
  await expect(timer).not.toContainText('syncing')
  const tracked = await timer.locator('strong').innerText()
  expect(tracked).not.toBe('0:00')

  const another = await browser.newContext({ baseURL })
  try {
    await addMock(another)
    const learner = await another.newPage()
    await learner.goto('./#maths')
    await signIn(learner, email)
    await expect(learner.getByText('1 of 28 problems reached')).toBeVisible()
    await learner.getByRole('link', { name: 'Continue Linear Equation (Criterion B)' }).click()
    await expect(learner.getByRole('region', { name: 'Maths study timer' }).locator('strong')).toHaveText(tracked)
    await learner.getByRole('button', { name: 'Continue: Parts and totals' }).click()
    await expect(learner.getByRole('heading', { name: 'Packing library books' })).toBeVisible()
    await learner.getByText('Need a hint?', { exact: true }).click()
    await learner.getByText('Show the quantity map', { exact: true }).click()
    await expect(learner.getByText('Picture books + novels = books in the box', { exact: true })).toBeVisible()
    const answer = learner.getByLabel('Your answer (books)')
    await answer.fill('not known')
    await learner.getByRole('button', { name: 'Check answer' }).click()
    await expect(learner.getByRole('alert')).toContainText('Enter a whole number')
    await answer.fill('１４')
    await answer.press('Enter')
    await expect(learner.getByRole('heading', { name: 'That fits!' })).toBeVisible()
    await learner.getByRole('button', { name: 'Next problem' }).click()
    await learner.getByRole('button', { name: 'Skip for now' }).click()
    await learner.getByRole('button', { name: 'See mission results' }).click()
    await expect(learner.getByText('1 solved with a hint', { exact: false })).toContainText('1 skipped')
    await expect(learner.getByRole('button', { name: 'Start: Before, change, after' })).toBeVisible()

    await learner.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(learner.getByRole('heading', { name: 'Start with a worked example' })).toBeVisible()
    await expect(learner.getByRole('region', { name: 'Maths study timer' })).toHaveCount(0)
    await another.unroute('https://nihongo-auth.test/**')
    const otherEmail = 'another-maths-learner@example.test'
    await mockAccount({ ...user, id: 'f542c7ba-9016-4c03-9df4-84f5415796e8', email: otherEmail,
      app_metadata: { study_access: 'festival', festival_name: 'New Learner' } })(another)
    await signIn(learner, otherEmail)
    await expect(learner).toHaveURL(/#maths\/linear-equation$/)
    await expect(learner.getByRole('button', { name: 'Start: Parts and totals' })).toBeVisible()
    await expect(learner.getByRole('region', { name: 'Maths study timer' }).locator('strong')).toHaveText('0:00')
  } finally {
    await another.close()
  }
})

test('maths learners can write an equation and save the article’s writing challenges', async ({ page, context }) => {
  await mockAccount()(context)
  await page.goto('./#maths/linear-equation')
  await signIn(page)
  await page.getByRole('button', { name: 'Start: Linked unknowns and fractions' }).click()
  const equation = page.getByLabel('Your equation')
  await equation.fill('x = 15')
  await page.getByRole('button', { name: 'Check equation' }).click()
  await expect(page.getByRole('alert')).toContainText('Write the relationship before you calculate')
  await equation.fill('57 = 2x + x + 12')
  await equation.press('Enter')
  await expect(page.getByRole('heading', { name: 'That fits!' })).toBeVisible()
  await page.getByRole('button', { name: 'Next problem' }).click()
  await equation.fill('48 = p + (1/3)p')
  await equation.press('Enter')
  await expect(page.getByRole('heading', { name: 'That fits!' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to missions' }).click()
  await expect(page.getByRole('button', { name: 'Continue: Linked unknowns and fractions' })).toBeVisible()
  await page.getByRole('button', { name: 'Open the story-writing workshop' }).click()
  const prompt = page.getByLabel('Choose a writing challenge')
  await expect(prompt.locator('option')).toHaveCount(4)
  await prompt.selectOption('sale-price')
  await expect(page.getByText('Original price − discount rate × original price = sale price', { exact: true })).toBeVisible()
  const story = 'A book originally cost ¥1,000. It is 20% off. How much do you pay?'
  await page.getByLabel('Story 1', { exact: true }).fill(story)
  await page.getByLabel('Story 2', { exact: true }).fill('A ticket was ¥1,200 before a 25% discount. What is the new price?')
  await page.getByLabel('Story 3', { exact: true }).fill('A team jersey costs ¥2,000 before a 10% discount. Find its sale price.')
  await page.getByRole('button', { name: 'Save three stories' }).click()
  await expect(page.getByText('Stories saved privately.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('1 of 4 story sets saved.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Open the story-writing workshop' }).click()
  await prompt.selectOption('sale-price')
  await expect(page.getByRole('textbox', { name: 'Story 1', exact: true })).toHaveValue(story)
})

test('reading a news article syncs to the reader without marking it read for another learner', async ({ page, browser, context, baseURL }) => {
  const firstAccount = mockAccount({
    ...user, app_metadata: { study_access: 'festival', festival_name: 'First Reader' },
  })
  const preview = readNewsEdition(JSON.parse(await readFile(new URL('../content/news-first-edition.json', import.meta.url), 'utf8')))
  const edition = { ...preview, date: addDays(preview.date, -1) }
  const story = edition.stories[0]
  const route = `#news/${edition.date}/${story.id}`
  async function mockEditions(target: BrowserContext) {
    await target.route('https://thumb.wikimedia.org/**', request => request.abort())
    await target.route('https://nihongo-auth.test/rest/v1/news_editions?**', request => {
      const list = new URL(request.request().url()).searchParams.get('select') === 'edition_date'
      return request.fulfill({
        json: list ? [{ edition_date: edition.date }] : [{ edition }],
        headers: { 'access-control-allow-origin': '*' },
      })
    })
  }
  await firstAccount(context)
  await mockEditions(context)
  await page.clock.install()
  await page.goto('./#news')
  await signIn(page)
  await page.getByLabel('Recent editions').selectOption(edition.date)
  await expect(page.locator('.news-grid li')).toHaveCount(10)
  await expect(page.getByText('0 of 10 read')).toBeVisible()
  await page.getByRole('link', { name: story.title, exact: true }).click()
  await expect(page.getByRole('heading', { name: story.title, exact: true })).toBeVisible()
  const workspaceEndpoint = /\/rest\/v1\/study_workspaces(?:\?|$)/
  await page.route(workspaceEndpoint, request => ['PATCH', 'POST'].includes(request.request().method())
    ? request.fulfill({ status: 503, json: { message: 'Test sync unavailable' }, headers: { 'access-control-allow-origin': '*' } })
    : request.fallback())
  await page.locator('.news-reading-end').scrollIntoViewIfNeeded()
  await expect(page.getByText('Read · saved to your account')).toHaveCount(0)
  await page.clock.runFor(30_000)
  await expect(page.getByText('Read · waiting to sync')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Retry sync' })).toBeVisible()
  await page.unroute(workspaceEndpoint)
  await page.reload()
  await expect(page.getByText('Read · saved to your account')).toBeVisible()
  await page.getByRole('link', { name: 'Back to this edition' }).click()
  await expect(page.getByText('1 of 10 read')).toBeVisible()

  const second = await browser.newContext({ baseURL })
  try {
    await firstAccount(second)
    await mockEditions(second)
    const anotherDevice = await second.newPage()
    await anotherDevice.goto(`./${route}`)
    await signIn(anotherDevice)
    await expect(anotherDevice.getByText('Read · saved to your account')).toBeVisible()

    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    const otherEmail = 'second-reader@example.test'
    await context.unroute('https://nihongo-auth.test/**')
    await mockAccount({ ...user, id: '80176dfb-9428-45e9-b162-f392d2d55587', email: otherEmail,
      app_metadata: { study_access: 'festival', festival_name: 'Second Reader' } })(context)
    await mockEditions(context)
    await signIn(page, otherEmail)
    await expect(page.getByText('0 of 10 read')).toBeVisible()
  } finally {
    await second.close()
  }
})

test('a signed-in learner can change a password and sign in without an email', async ({ page, context }) => {
  const email = 'password-player@example.test'
  await mockAccount({
    ...user, id: '37d445bb-5023-482a-8e80-279cedd403f9', email,
    app_metadata: { study_access: 'festival', festival_name: 'Password Player' },
  })(context)
  await page.goto('./#festival')
  await signIn(page, email)
  await page.getByRole('button', { name: 'Set or change password' }).click()
  const replacement = 'changed test passphrase'
  await page.getByLabel('New password', { exact: true }).fill(replacement)
  await page.getByLabel('Confirm new password', { exact: true }).fill(testPassword)
  await page.getByRole('button', { name: 'Save password' }).click()
  await expect(page.getByRole('alert')).toContainText('The passwords don’t match.')
  await page.getByLabel('Confirm new password', { exact: true }).fill(replacement)
  await page.getByRole('button', { name: 'Save password' }).click()
  await expect(page.getByText('Password saved.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('')
  await page.getByLabel('Password', { exact: true }).fill(testPassword)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Email or password not recognized.')
  await signIn(page, email, replacement)
  await expect(page.getByRole('heading', { name: 'Welcome, Password Player' })).toBeVisible()
})

test('a learner can set a first password with a pasted recovery link and return to their maths progress', async ({ page, context }) => {
  const email = 'setup-player@example.test'
  await mockAccount({
    ...user, id: 'f8c44638-9a74-4d8f-8177-8612ab06aad5', email,
    app_metadata: { study_access: 'festival', festival_name: 'Setup Player' },
  }, { schemaVersion: 1, progress: emptyProgress, drafts: {}, maths: {
    version: 1, time: [], attempts: [{ id: '07fbca31-8d6b-4b7e-aac3-6fefbde1150e', problemId: 'parts-seats',
      at: new Date().toISOString(), version: 1, response: 1, usedHint: false }],
  } }, null)(context)
  await page.goto('./#maths/linear-equation')
  const callback = new URL('./', page.url()).href
  await page.getByRole('button', { name: 'Set or reset password' }).click()
  await page.getByLabel('Email address').fill(email)
  await page.getByRole('button', { name: 'Send password link' }).click()
  await expect(page.getByText('check for the newest password link', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Paste password link instead' }).click()
  const field = page.getByLabel('Password link from your email')
  const verify = page.getByRole('button', { name: 'Open password link' })
  const link = new URL('https://nihongo-auth.test/auth/v1/verify')
  link.search = new URLSearchParams({ type: 'recovery', token: 'mock-reset-link', redirect_to: 'https://example.test/' }).toString()
  await field.fill(link.href)
  await verify.click()
  await expect(page.getByRole('alert')).toContainText('Copy the link from the newest password email')
  link.searchParams.set('redirect_to', callback)
  await field.fill(link.href)
  await verify.click()
  await expect(page.getByRole('heading', { name: 'Set your password' })).toBeVisible()
  expect(new URL(page.url()).searchParams.has('code')).toBe(false)
  await expect(page.getByRole('button', { name: 'Continue: Parts and totals' })).toHaveCount(0)
  const otherTab = await context.newPage()
  await otherTab.goto('./#maths/linear-equation')
  await expect(otherTab.getByRole('heading', { name: 'Set your password' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Set your password' })).toBeVisible()
  await page.getByLabel('New password', { exact: true }).fill(testPassword)
  await page.getByLabel('Confirm new password', { exact: true }).fill(testPassword)
  await page.getByRole('button', { name: 'Save password' }).click()
  await expect(page).toHaveURL(/#maths\/linear-equation$/)
  await expect(page.getByRole('button', { name: 'Continue: Parts and totals' })).toBeVisible()
  await expect(otherTab.getByRole('button', { name: 'Continue: Parts and totals' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await signIn(page, email)
  await expect(page.getByRole('button', { name: 'Continue: Parts and totals' })).toBeVisible()
})
