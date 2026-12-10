'use client';
// One provider's machine checks with their fix commands, and the opt-in paid "responds" test.
import { CircleCheck, CircleX } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@factory/ui/components/button';
import { LocalTime } from '@/components/local-time';
import { PROVIDER_NAMES, type UserProvider } from '@factory/core';
import type { ProviderCheck } from '@/lib/user-settings';
import { cn } from '@factory/ui/lib/utils';

export type TestProvider = (
  provider: string,
) => Promise<{ check: ProviderCheck; error?: undefined } | { error: string; check?: undefined }>;

/** Shown before the first test; the backend's own `cost_note` replaces it once a test has run. */
export const TEST_COST_NOTE = 'Sends one one-word prompt to the cheapest model. Costs a fraction of a cent.';

const CHECK_LABELS: Record<ProviderCheck['name'], string> = {
  installed: 'Installed',
  signed_in: 'Signed in',
  responds: 'Responds',
};

export function CheckRow({ check }: { check: ProviderCheck }) {
  const Icon = check.ok ? CircleCheck : CircleX;
  return (
    <li className="py-1 text-xs">
      <div className="flex flex-wrap items-center gap-x-2">
        <Icon
          aria-hidden="true"
          className={cn('size-4 shrink-0', check.ok ? 'text-emerald-600' : 'text-destructive')}
        />
        <span className="font-medium">{CHECK_LABELS[check.name]}</span>
        <span className="sr-only">{check.ok ? 'passed' : 'failed'}</span>
        {check.ok && check.detail && <span className="text-muted-foreground">{check.detail}</span>}
        <LocalTime iso={check.checked_at} className="ml-auto text-muted-foreground" />
      </div>
      {!check.ok && (
        <div className="mt-1 ml-6 flex flex-col gap-1">
          {check.error && (
            <pre className="max-h-32 overflow-auto rounded bg-muted p-2 font-mono whitespace-pre-wrap text-destructive">
              {check.error}
            </pre>
          )}
          {check.fix && (
            <p className="text-muted-foreground">
              Fix: <code className="rounded bg-muted px-1 py-0.5 font-mono">{check.fix}</code>
            </p>
          )}
        </div>
      )}
    </li>
  );
}

/** Installed and signed in load with the page and cost nothing; Responds runs only from the Test button. */
export function ProviderChecks({
  provider,
  checks,
  test,
  className,
}: {
  provider: UserProvider;
  checks: readonly ProviderCheck[];
  test: TestProvider;
  className?: string;
}) {
  const [tested, setTested] = useState<ProviderCheck>();
  const [testError, setTestError] = useState<string>();
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const result = await test(provider);
      setTestError(result.error);
      if (result.check) setTested(result.check);
    });
  const label = PROVIDER_NAMES[provider];
  return (
    <div className={className}>
      <ul aria-label={`${label} checks`} className="flex flex-col">
        {checks.map((c) => (
          <CheckRow key={c.name} check={c} />
        ))}
        {tested && <CheckRow check={tested} />}
      </ul>
      {testError && <p className="mt-1 text-xs text-destructive">Could not run the test: {testError}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={run} disabled={pending}>
          {pending ? 'Testing…' : tested ? 'Test again' : 'Test'}
          <span className="sr-only"> {label}</span>
        </Button>
        <span className="text-xs text-muted-foreground">{tested?.cost_note ?? TEST_COST_NOTE}</span>
      </div>
    </div>
  );
}
