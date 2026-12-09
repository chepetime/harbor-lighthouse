// Loads what the first-run guide shows: the machine's agent checks and, once added, the project's profile.
import { addProjectFromGuide, approveProfile, draftProfile, testProvider } from '@/app/actions';
import { HomePanel } from '@/components/home-panel';
import { HomeScene } from '@/components/home-projects';
import { Onboarding } from '@/components/onboarding';
import type { OnboardingProject } from '@/components/onboarding-view';
import { isProjectName } from '@/lib/factory';
import { onboardingStep } from '@/lib/onboarding';
import { profileStatus } from '@/lib/settings';
import { userEnvironment } from '@/lib/user-settings';

export type OnboardingSearch = { step?: string | string[]; project?: string | string[] };

async function loadProject(name: string | string[] | undefined): Promise<OnboardingProject | undefined> {
  if (typeof name !== 'string' || !isProjectName(name)) return undefined;
  const profile = await profileStatus(name);
  return profile.ok ? { name, profile: profile.value } : { name, profileError: profile.error };
}

export async function OnboardingPage({ base, search }: { base: string; search: OnboardingSearch }) {
  const [environment, project] = await Promise.all([userEnvironment(), loadProject(search.project)]);
  const env = environment.ok ? environment.value : undefined;
  const step = onboardingStep({ step: search.step, project: project?.name }, env);
  return (
    <HomeScene>
      <HomePanel className="mx-auto w-full max-w-2xl">
        <Onboarding
          step={step}
          base={base}
          environment={env}
          environmentError={environment.ok ? undefined : environment.error}
          project={project}
          actions={{ testProvider, addProject: addProjectFromGuide, approveProfile, draftProfile }}
        />
      </HomePanel>
    </HomeScene>
  );
}
