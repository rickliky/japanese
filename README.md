# 231-0823 Dashboard

A family dashboard for **Nihongo**, **Maths**, and **News**. Nihongo opens the lesson course, Family Festival or Conversation Practice according to the signed-in account. Maths lists practice topics, starting with **Linear Equation (Criterion B)**: how to set up algebraic equations to match word problems. News presents ten short world stories in each dated edition, with sources, key words and a discussion question. Signed-in progress is private to each account.

The Nihongo lesson course includes three 60-minute lessons, a 12-week roadmap, and Japanese-only practice sheets for conversation partners. Day 1 covers names and origin, Day 2 covers where you live and work, and Day 3 covers family and personal information. The initial state has no start date, study records or assessed skills.

## Start locally

Use Node.js 24 and npm:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. On Windows PowerShell, `npm.cmd` works if script execution blocks `npm.ps1`. The default development server is local to this computer.

1. Open **Nihongo → Start Day 1**. Each lesson begins with its learning goals, a memory tip for Cantonese speakers, a tappable 60-minute plan and the end-of-lesson target. Look for **Focus here**, **Enough for today** and **Leave for later**. Choose **Next** after practising to mark the step done and move on. The plan shows separate study and assessment badges. Save your session to include the checklist in Progress.
2. Follow **Next** through the lesson. Open the kana, listening, speaking and reading checks in their study steps. Vocabulary and grammar recall are optional. Lesson prompts have dedicated slow and natural recordings that work without an installed Japanese voice.
3. Study time is tracked automatically as you move through the lesson. The timer pauses when you leave the tab or stop interacting for three minutes. In Speaking, you can start a separate timer for practice with a friend or voice tutor away from the portal. Choose **Save session** in the timer bar or in **Results**. In **Results**, choose **Review time or add notes** to make changes before saving. Save the session before exporting it.
4. Open **Progress → Study plan** to choose your Day 1 date in JST. Each next lesson is scheduled one calendar day apart. The Nihongo overview highlights today’s scheduled lesson; **Progress → Daily schedule and results** shows the dates, assessment results, actual minutes and overdue lessons.

**Check results** shows four required passes: at least 80% of taught kana in one run, a correct reading answer, understanding the listening prompt, and a speaking result of at least 2/4 (partial or supported). Save passes for all four to unlock the next lesson. Jump back to any outstanding check from the results, or save unfinished work and return later. Vocabulary, grammar and interview attempts feed the review. A day is marked finished once its assessment is passed and 60 actual minutes are saved, including any catch-up sessions. Pronunciation remains unassessed unless native feedback or reviewed audio is logged.

## Private progress transfer

- **Signed in with sync enabled:** Use the same account on each device. **Continue Day …** on the dashboard or the Nihongo overview resumes the last synced lesson draft, including the position in a randomized kana check. A direct link to Progress or another lesson still opens that page. If a connection fails, keep the tab open and retry; the page will identify a concurrent edit instead of replacing it. A sign-in on a shared computer can be ended with **Sign out**.
- **Study profile:** Use the account bar’s **Study profile** button to set your preferred name, place of origin, city and names you want to practise with. These details live in your private synced workspace. They’re used for text practice, excluded from progress JSON exports, and never sent to a speech engine. Signed-out lessons and checks use the standard examples.
- **One-time migration:** After signing in, use **Progress → Bring over this browser’s progress** on any device that already has records. Identical plans and session IDs do not duplicate results. If the two devices have different unfinished drafts for the same lesson, finish the synced draft before bringing over the other one. Exports are still useful for backups or for sharing finished records with a teacher; signing in does not share records with a teacher automatically.
- **Signed-out draft:** Auto-saved in this browser for the chosen lesson. A draft is separate from saved progress and is excluded from exports. If tabs conflict, keep the currently stored draft and copy out any notes you still need before reloading.
- **Saved:** The browser stores validated sessions locally. Use **Correct this session** to supersede a saved record without erasing the old one. Historical versions still import even when the portal no longer has that lesson version.
- **Exported:** This produces a JSON download. There is no automatic sync. To move between browsers or devices, import the JSON on the other device. Start on the second device by importing the existing plan, rather than creating an independent one. A duplicate import changes no totals. Divergent revisions and conflicting IDs are rejected without a partial merge.
- **Canonical:** Keep records in an approved private store, never in the public repository or Pages artifact. On this machine the default store is the ignored `private/` directory. To share canonical state with a teacher or another device, use an independently verified private repository and authorized commit/pull, or transfer the validated export directly.

```sh
npm run progress -- import "/path/to/nihongo-progress-YYYY-MM-DD.json"
npm run progress -- report
npm run progress -- state
```

`import` appends valid records to `private/progress.json` and derives `private/current-state.json`. `report` reads the canonical records and prints a short teacher summary; `state` regenerates the machine-readable summary. Set `--as-of YYYY-MM-DD` for a deterministic JST cutoff, or `--store "/path/to/verified-private-store"` for a separate local private repository. Review its remote and visibility before committing, and commit the canonical `progress.json`; generated summaries can be refreshed from it. Import the canonical JSON in the portal when switching devices. The CLI cannot read a browser draft, and the browser cannot verify a canonical commit.

Check `current-state.json` and the relevant raw sessions before adapting the next lesson. Use `report` with the recorded checks to identify strengths, evidence gaps, and review priorities. The roadmap reserves every seventh day for review and assessment as more lessons are added.

## Content and implementation

- `content/lessons.ts`: versioned lesson plans and generic interview prompts. Japanese readings are stored as `漢字{かな}` and rendered as React text and HTML ruby. IDs identify taught items; retain them when editing an existing item and bump the lesson version if changing an assessed prompt or answer.
- `content/kana.ts` and `content/curriculum.ts`: modern kana reference, roadmap, checkpoint targets and rubric anchors.
- `schemas/progress-v1.json`: versioned transfer structure. `src/progress.ts` also checks semantic constraints and conflict rules. `src/learning.ts` derives minutes, assessments, next lesson and review state from active revisions. Historical times use ISO UTC timestamps; study days and scheduling use JST.
- The default schedule is 1, 3, 6, 13, 29 and 59 days from introduction when reviews land on time. Independent review on or after a due date advances the next interval; an unsuccessful or assisted retrieval brings it back the next day. Same-day attempts cannot advance more than one interval. A passing review is evidence about that item, not a proficiency score. Vocabulary and grammar mastery require independent application on distinct dates and delayed evidence of transfer.

## Verify and publish

### Daily News editions

The first edition is bundled at `content/news-first-edition.json`. Later editions use the same format and are published separately from Pages: apply `supabase/migrations/20261210100000_news_editions.sql` to enable the feed, then validate and publish from an authorised environment. The feed contains editorial content only. Reading completion is inferred from visible time on the article and reaching its end, then synced to the reader's existing private workspace. It does not measure comprehension.

```sh
node scripts/news.ts validate /path/to/edition.json
node scripts/news.ts publish /path/to/edition.json
```

The publish command uses server-side `NEWS_SUPABASE_PROJECT` and `NEWS_SUPABASE_SERVICE_KEY` environment variables. Never put them in Pages variables or a browser bundle. It inserts one edition per JST date and treats an identical retry as already published. For an update to the same topic in a later edition, write about the new development. Keep each published story ID stable so saved progress continues to point to it.

Rank ten distinct developments by significance and usefulness to student readers. Prefer reporting and announcements from the last 24 hours; when using recent context, give its actual date. Mix countries and fields. Write the main article in clear English for younger readers, and add optional **Go deeper** context and a question that asks older readers to compare evidence, consider a trade-off or spot an unanswered question. Keep the main article complete on its own. For scheduled drafts, use the audience preferences in the ignored `private/news-editorial.md`, if available. Do not copy private learner information into any edition.

Write original summaries, explain terms, distinguish planned events from confirmed outcomes, and link to specific credible sources. For photos, use a verified open licence or public-domain source and credit the creator. Label file photos or illustrations and leave the image out if there is no suitable one.

### Portal checks

```sh
npm test
npm run build
npx playwright install chromium webkit
npm run test:browser
npm run test:sync
```

The browser tests use the production artifact under `/japanese/` and play the actual slow and natural MP3 files with system speech disabled.

The production build copies allowlisted site files into an isolated staging directory, checks the module graph, and emits `dist/index.html`, hashed JavaScript/CSS and the MP3s listed in `content/study-audio.json`. It checks relative asset paths, rejects source maps and common credential markers, and never copies the workspace handover, private store, browser exports, or notes. Git ignores the original handover and local records. Review staged changes before making any public commit; the Pages artifact boundary does not protect files you commit to a public source repository.

### Study audio

Audio is synthesized with [VOICEVOX Nemo](https://voicevox.hiroshiba.jp/nemo/term/), female voice 2 (style `10007`), with credit on the site. Hiragana and katakana share the same model for each sound. The slow version of a lesson prompt is synthesized at its own pace, with no browser speed adjustments required. To regenerate the clips, start VOICEVOX Nemo Engine 0.26.0 on `127.0.0.1:50021` and run `node scripts/generate-audio.mjs 10007` with FFmpeg installed. The model and engine are not part of the site.

Once publishing the generic site is approved, push the reviewed public files, set **Settings → Pages → Source → GitHub Actions**, and manually run **Deploy public lessons to Pages** from `main`. Check the reported URL and reload a lesson deep link. GitHub Pages does not make this portal private, and this workflow does not change source visibility. For a fully private portal, keep it local until authenticated hosting is approved and verified.

## Enable account sync

Use a dedicated Supabase project for study records. Apply `supabase/migrations/20261208120000_study_workspace.sql`; review `supabase/config.toml` to keep self-registration disabled and the site URL configured. Learners sign in with their existing confirmed Auth email and a password. Existing users can set a password from their signed-in account; users without an active session can request a one-time setup or reset email using the default Supabase recovery template. This link uses PKCE and can be opened or pasted in the browser that requested it. Verify workspace access with `supabase/tests/study_workspaces.sql`.

Set the repo Actions variables `NIHONGO_PUBLIC_SUPABASE_URL` and `NIHONGO_PUBLIC_SUPABASE_KEY` to the HTTPS project URL and its **publishable** key. The deploy workflow builds them into the public client. Administration credentials and real progress never go in the repository. The database grants workspace access only to the authenticated owner; the public site alone does not provide access. Browser authentication is stored separately from study exports. A version check protects each write against concurrent changes. Without these variables, signed-out browser storage remains available and account sync is disabled.

`npm run test:sync` exercises signing in, resuming a quiz in a second browser, and saving back to both browsers against a simulated service. It does not verify the hosted project or email delivery.
