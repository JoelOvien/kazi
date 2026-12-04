import type { Review } from '../../shared/types.ts';
import { Muted, Tag, Warning } from './common.tsx';

const SEVERITY_TONE = { blocker: 'danger', major: 'warning', minor: 'neutral' } as const;

export function ReviewIssues({ review }: { review: Review }) {
  return (
    <div className="space-y-3">
      {review.unsupportedClaims.length > 0 && (
        <Warning title="Claims the reviewer could not find in your profile">
          <ul className="list-disc space-y-0.5 pl-4">
            {review.unsupportedClaims.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </Warning>
      )}
      {review.issues.length === 0 ? (
        <Muted>No review issues.</Muted>
      ) : (
        <ul className="divide-y rounded-lg border">
          {review.issues.map((x, i) => (
            <li key={i} className="flex gap-3 px-3 py-2.5">
              <Tag tone={SEVERITY_TONE[x.severity]} className="mt-0.5 h-fit w-16 capitalize">
                {x.severity}
              </Tag>
              <div className="min-w-0">
                <span className="text-muted-foreground">{x.where === 'resume' ? 'Resume' : 'Cover letter'} · </span>
                {x.problem}
                {x.fix && <p className="mt-0.5 text-muted-foreground">Fix: {x.fix}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ReviewBadge({ review }: { review: { passed: boolean } | null }) {
  if (!review) return null;
  return review.passed ? <Tag tone="success">Passed review</Tag> : <Tag tone="warning">Below the bar</Tag>;
}
