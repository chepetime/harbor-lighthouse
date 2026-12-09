// The first-run guide's steps and the state of each, derived from the machine check and the project's profile.
import { USER_PROVIDERS, type UserProvider } from '@factory/core';
import type { UserEnvironment } from '@/lib/user-settings';

export const ONBOARDING_STEPS = ['agents', 'project', 'profile'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** A provider is ready when its CLI is installed and signed in; the paid "responds" test is not required. */
export function providerReady(env: UserEnvironment['providers'][UserProvider]): boolean {
  const passed = (name: 'installed' | 'signed_in') => env.checks.some((c) => c.name === name && c.ok);
  return env.installed && passed('installed') && passed('signed_in');
}

export function readyProviders(env: UserEnvironment | undefined): UserProvider[] {
  return env ? USER_PROVIDERS.filter((p) => providerReady(env.providers[p])) : [];
}

/**
 * The step to show. A project in the URL means it was just added, so its profile is next. When the
 * check found no ready agent the guide stays on the agents step, whatever the URL asks for; when the
 * check itself failed it does not hold the person back.
 */
export function onboardingStep(
  search: { step?: string | string[]; project?: string | string[] },
  env: UserEnvironment | undefined,
): OnboardingStep {
  if (env && readyProviders(env).length === 0) return 'agents';
  if (typeof search.project === 'string' && search.project) return 'profile';
  return search.step === 'project' ? 'project' : 'agents';
}
