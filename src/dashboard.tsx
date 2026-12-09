import { mathsMissions, mathsProblems } from '../content/maths.ts'
import { latestMathsAttempts, type MathsProgress } from './maths-progress.ts'

export const dashboardTitle = '231-0823 Dashboard'

type NihongoTrack = 'nihongo' | 'festival' | 'conversation-study'
const nihongoTracks = {
  nihongo: {
    title: 'Guided Japanese lessons',
    description: 'Practise kana, listening and speaking with a daily plan and recorded examples.',
    action: 'Open Nihongo',
  },
  festival: {
    title: 'Family Festival',
    description: 'Follow your own trail of Japanese reading, listening and speaking games.',
    action: 'Open Family Festival',
  },
  'conversation-study': {
    title: 'Conversation Practice',
    description: 'Rehearse everyday exchanges and use what you learn in real conversations.',
    action: 'Open Conversation Practice',
  },
} satisfies Record<NihongoTrack, { title: string; description: string; action: string }>

export function Dashboard({ track, resume, maths, name }: {
  track: NihongoTrack
  resume: { day: number; href: string } | null
  maths?: MathsProgress
  name?: string
}) {
  const nihongo = nihongoTracks[track]
  const mathsReached = maths ? latestMathsAttempts(maths.attempts).size : 0

  return <div className="dashboard">
    <section className="dashboard-cover" aria-labelledby="dashboard-title">
      <div>
        <p className="eyebrow">Family hub</p>
        <h1 id="dashboard-title">{dashboardTitle}</h1>
        <p>{name ? <>Welcome, <bdi>{name}</bdi>. </> : null}Choose an area to explore or pick up where you left off.</p>
      </div>
      <div className="dashboard-mark" aria-hidden="true"><span /><span /><span /><span /></div>
    </section>

    <section aria-labelledby="dashboard-areas-title">
      <h2 id="dashboard-areas-title">Explore the dashboard</h2>
      <div className="dashboard-areas">
        <article className="dashboard-card dashboard-card-nihongo" aria-labelledby="nihongo-card-title">
          <div className="dashboard-card-heading">
            <span className="dashboard-card-icon" aria-hidden="true" lang="ja">あ</span>
            <div><h3 id="nihongo-card-title">Nihongo</h3><p>{nihongo.title}</p></div>
          </div>
          <p>{nihongo.description}</p>
          <div className="actions">
            {track === 'nihongo' && resume && <a className="button primary" href={resume.href}>Continue Day {resume.day}</a>}
            <a className={track === 'nihongo' && resume ? 'button' : 'button primary'} href={`#${track}`}>{nihongo.action}</a>
          </div>
        </article>
        <article className="dashboard-card dashboard-card-maths" aria-labelledby="maths-card-title">
          <div className="dashboard-card-heading">
            <span className="dashboard-card-icon" aria-hidden="true">×</span>
            <div><h3 id="maths-card-title">Maths</h3><p>Word problems and equations</p></div>
          </div>
          <p>Try {mathsMissions.length} short missions, get feedback on your equations, and invent your own stories.</p>
          {mathsReached > 0 && <p className="dashboard-card-progress">{mathsReached} of {mathsProblems.size} problems reached</p>}
          <div className="actions"><a className="button primary" href="#maths">{mathsReached > 0 ? 'Continue Maths' : 'Open Maths'}</a></div>
        </article>
      </div>
    </section>

    <section className="dashboard-planned" aria-labelledby="dashboard-news-title">
      <div><p className="eyebrow">Planned</p><h2 id="dashboard-news-title">News</h2></div>
      <p>A future section for headlines and updates.</p>
    </section>
  </div>
}
