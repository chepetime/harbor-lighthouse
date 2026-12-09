import type { Metadata } from 'next';
import { OnboardingPage, type OnboardingSearch } from '@/components/onboarding-page';

export const metadata: Metadata = { title: 'Set up' };
export const dynamic = 'force-dynamic';

/** The first-run guide, reopened from Settings or reached after adding a project from it. */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<OnboardingSearch> }) {
  return <OnboardingPage base="/welcome" search={await searchParams} />;
}
