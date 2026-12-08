import type { StudyExpectation } from '../content/lessons.ts'

export function StudyFocus({ expectation }: { expectation: StudyExpectation }) {
  return <aside className="study-focus" aria-label="Focus and expectations">
    <p className="eyebrow">Focus here</p>
    <p className="focus-headline"><strong>{expectation.focus}</strong></p>
    <dl>
      <div>
        <dt>Enough for today</dt><dd>{expectation.enough}</dd>
      </div>
      <div>
        <dt>Leave for later</dt><dd>{expectation.later}</dd>
      </div>
    </dl>
  </aside>
}
