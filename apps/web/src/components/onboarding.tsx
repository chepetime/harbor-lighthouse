'use client';
// The first-run guide wired to the Next router; the view itself takes navigation as props.
import { useRouter } from 'next/navigation';
import { OnboardingView, type OnboardingViewProps } from '@/components/onboarding-view';

export function Onboarding(props: Omit<OnboardingViewProps, 'navigation'>) {
  const router = useRouter();
  return (
    <OnboardingView
      {...props}
      navigation={{ refresh: () => router.refresh(), push: (href) => router.push(href) }}
    />
  );
}
