// The panel the homepage puts text in over its background, such as the first-run guide and errors.
import type { ReactNode } from 'react';
import { cn } from '@factory/ui/lib/utils';

export function HomePanel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('rounded-xl border bg-background/90 p-6 shadow-sm backdrop-blur-sm', className)}>
      {children}
    </div>
  );
}
