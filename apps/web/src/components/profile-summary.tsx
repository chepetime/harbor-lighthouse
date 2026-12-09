// The values a repo profile draft fixes for every run: the base branch, its commands and its forbidden paths.
import type { ProfileStatus } from '@/lib/settings';

type Summary = Extract<ProfileStatus, { state: 'draft' }>['summary'];

export function ProfileSummary({ summary }: { summary: Summary }) {
  const rows: [string, string][] = [
    ['Base branch', summary.base_branch],
    ...(summary.setup ? ([['Setup', summary.setup]] as [string, string][]) : []),
    ['Test', summary.test],
    ['Full check', summary.full_check],
    ['Forbidden paths', summary.forbidden_paths.join(', ') || 'None'],
  ];
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-mono text-xs leading-5 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
