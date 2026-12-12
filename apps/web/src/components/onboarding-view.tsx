'use client';
// The first-run guide: check the coding agents on this machine, add a project, then approve the
// commands its drafted repo profile gives agents and, optionally, fill its ticket settings from the
// repository. Actions and navigation come in as props.
import Link from 'next/link';
import { Check, CircleCheck, FileText, FolderSearch, RefreshCw, TriangleAlert } from 'lucide-react';
import { useState, useTransition, type ReactNode } from 'react';
import { PROVIDER_NAMES, TASK_MANAGER_LABELS, USER_PROVIDERS, type UserProvider } from '@factory/core';
import type { ActionState, FilledSettings } from '@/app/actions';
import { AddProjectForm } from '@/components/add-project-form';
import { ProfileSummary } from '@/components/profile-summary';
import { ProviderChecks, type TestProvider } from '@/components/provider-checks';
import { providerReady, readyProviders, type OnboardingStep } from '@/lib/onboarding';
import type { ProfileStatus, ProjectSettings } from '@/lib/settings';
import type { UserEnvironment } from '@/lib/user-settings';
import { Badge } from '@factory/ui/components/badge';
import { Button, buttonVariants } from '@factory/ui/components/button';
import { LatticeLoader } from '@factory/ui/components/lattice-loader';
import { cn } from '@factory/ui/lib/utils';

export interface OnboardingActions {
  testProvider: TestProvider;
  addProject: (prev: ActionState, form: FormData) => Promise<ActionState>;
  draftProfile: (project: string) => Promise<ActionState>;
  approveProfile: (project: string) => Promise<ActionState>;
  fillProjectSettings: (project: string) => Promise<{ error?: string; filled?: FilledSettings }>;
}

export interface OnboardingNavigation {
  /** Reads the page's server data again, e.g. after the person fixed a check or edited the profile file. */
  refresh: () => void;
  push: (href: string) => void;
}

/** The project the guide reached: its name and its profile, or why the profile could not be read. */
export interface OnboardingProject {
  name: string;
  profile?: ProfileStatus;
  profileError?: string;
  settings?: ProjectSettings;
}

export interface OnboardingViewProps {
  step: OnboardingStep;
  /** The page the guide is on, `/` or `/welcome`; step links add their query to it. */
  base: string;
  environment?: UserEnvironment;
  environmentError?: string;
  project?: OnboardingProject;
  actions: OnboardingActions;
  navigation: OnboardingNavigation;
}

const STEP_TITLES: Record<OnboardingStep, string> = {
  agents: 'Check your agents',
  project: 'Add a project',
  profile: 'Approve commands',
};

const PROVIDER_USES: Record<UserProvider, string> = {
  claude: 'Writes code in tasks, reviews pull requests, and runs agents and chats.',
  codex: 'Classifies tasks, reviews, writes pull requests and runs read-only child tasks.',
  pi: 'Routes model calls to the providers it has a login or API key for.',
};

export const boardHref = (project: string) => `/projects/${project}/tasks`;

export function OnboardingView(props: OnboardingViewProps) {
  const { step, base, environment, project } = props;
  const ready = readyProviders(environment).length > 0 || !environment;
  const done: Record<OnboardingStep, boolean> = {
    agents: Boolean(environment) && ready,
    project: Boolean(project),
    profile: project?.profile?.state === 'approved',
  };
  const href: Record<OnboardingStep, string | undefined> = {
    agents: base,
    project: ready ? `${base}?step=project` : undefined,
    profile: project ? `/welcome?project=${project.name}` : undefined,
  };
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Set up Harbor Lighthouse</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Three steps before agents can take tasks from your board.
        </p>
      </div>
      <nav aria-label="Setup steps">
        <ol className="grid gap-2 sm:grid-cols-3">
          {(['agents', 'project', 'profile'] as const).map((id, i) => (
            <StepLink
              key={id}
              n={i + 1}
              title={STEP_TITLES[id]}
              current={id === step}
              done={done[id]}
              href={href[id]}
            />
          ))}
        </ol>
      </nav>
      <section aria-labelledby="onboarding-step">
        <h2 id="onboarding-step" className="sr-only">
          {STEP_TITLES[step]}
        </h2>
        {step === 'agents' && <AgentsStep {...props} canContinue={ready} next={`${base}?step=project`} />}
        {step === 'project' && <ProjectStep {...props} />}
        {step === 'profile' && project && <ProfileStep {...props} project={project} />}
      </section>
    </div>
  );
}

function StepLink({
  n,
  title,
  current,
  done,
  href,
}: {
  n: number;
  title: string;
  current: boolean;
  done: boolean;
  href: string | undefined;
}) {
  const body = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums',
          done && 'border-transparent bg-emerald-600 text-white',
          current && !done && 'border-primary bg-primary text-primary-foreground',
        )}
      >
        {done ? <Check className="size-3.5" /> : n}
      </span>
      <span className="min-w-0 truncate">{title}</span>
      {done && <span className="sr-only">(done)</span>}
    </>
  );
  const look = cn(
    'flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors pointer-coarse:min-h-11',
    current ? 'border-primary/60 bg-accent font-medium' : 'text-muted-foreground',
  );
  return (
    <li>
      {href && !current ? (
        <Link href={href} className={cn(look, 'hover:bg-accent hover:text-foreground')}>
          {body}
        </Link>
      ) : (
        <span className={look} aria-current={current ? 'step' : undefined}>
          {body}
        </span>
      )}
    </li>
  );
}

function Feedback({ result }: { result: ActionState }) {
  if (!result.error && !result.message) return null;
  return (
    <p
      role={result.error ? 'alert' : 'status'}
      className={cn('text-sm', result.error ? 'text-destructive' : 'text-muted-foreground')}
    >
      {result.error ?? result.message}
    </p>
  );
}

function AgentsStep({
  environment,
  environmentError,
  actions,
  navigation,
  canContinue,
  next,
}: OnboardingViewProps & { canContinue: boolean; next: string }) {
  const claudeReady = environment ? providerReady(environment.providers.claude) : false;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Agents run on the coding CLIs installed on this machine. One that is installed and signed in is enough
        to start. The checks below are free; Test sends a real prompt and is optional.
      </p>
      {environmentError && (
        <p role="alert" className="text-sm text-destructive">
          Could not check this machine: {environmentError}
        </p>
      )}
      {environment && (
        <ul className="flex flex-col gap-3">
          {USER_PROVIDERS.map((provider) => {
            const env = environment.providers[provider];
            const ok = providerReady(env);
            return (
              <li key={provider} className="rounded-xl border bg-card">
                <div className="flex items-start gap-3 px-4 pt-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {PROVIDER_NAMES[provider]}
                      {env.version && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">{env.version}</span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{PROVIDER_USES[provider]}</p>
                  </div>
                  <Badge
                    variant={ok ? 'secondary' : 'outline'}
                    className={cn(ok && 'text-emerald-700 dark:text-emerald-400')}
                  >
                    {ok ? 'Ready' : 'Not ready'}
                  </Badge>
                </div>
                <ProviderChecks
                  provider={provider}
                  checks={env.checks}
                  test={actions.testProvider}
                  className="px-4 pt-1 pb-3"
                />
              </li>
            );
          })}
        </ul>
      )}
      <p
        className={cn(
          'flex gap-2 rounded-lg border px-3 py-2 text-sm',
          !claudeReady && 'border-amber-500/40 bg-amber-500/10',
        )}
      >
        {claudeReady ? (
          <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-600" />
        ) : (
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-600" />
        )}
        <span>
          The coder, which writes the code in a task, and automated pull request reviews run only on Claude
          Code, because only Claude screens each tool call and enforces the deny rules.
          {!claudeReady && ' Without it, tasks can be planned and reviewed but not coded.'}
        </span>
      </p>
      <StepFooter>
        <Button type="button" variant="outline" onClick={navigation.refresh}>
          <RefreshCw aria-hidden="true" /> Check again
        </Button>
        {canContinue ? (
          <Link href={next} className={buttonVariants()}>
            Continue
          </Link>
        ) : (
          <>
            <Button disabled>Continue</Button>
            <span className="text-xs text-muted-foreground">Fix one agent above, then check again.</span>
          </>
        )}
      </StepFooter>
    </div>
  );
}

function StepFooter({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3 border-t pt-4">{children}</div>;
}

function ProjectStep({ actions }: OnboardingViewProps) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        A project is a local Git checkout. Adding it drafts a repo profile from the repository: the base
        branch and the commands that set up, test and check it. No model is called.
      </p>
      <AddProjectForm action={actions.addProject} />
    </div>
  );
}

function ProfileStep({ project, actions, navigation }: OnboardingViewProps & { project: OnboardingProject }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionState>({});
  const { name, profile, profileError } = project;
  const draft = () =>
    start(async () => {
      setResult(await actions.draftProfile(name));
      navigation.refresh();
    });
  const approve = () =>
    start(async () => {
      const approved = await actions.approveProfile(name);
      setResult(approved);
      if (approved.error) navigation.refresh();
      else navigation.push(boardHref(name));
    });

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        Project <span className="font-mono font-medium">{name}</span>
      </p>
      {profileError && (
        <p role="alert" className="text-sm text-destructive">
          Could not read the profile: {profileError}
        </p>
      )}
      {profile && <ProfileDetails profile={profile} />}
      <SettingsFill project={project} fill={actions.fillProjectSettings} onFilled={navigation.refresh} />
      <StepFooter>
        <ProfileButtons
          project={name}
          state={profile?.state}
          pending={pending}
          onDraft={draft}
          onApprove={approve}
          onCheckAgain={navigation.refresh}
        />
        <Feedback result={result} />
      </StepFooter>
    </div>
  );
}

function ProfileDetails({ profile }: { profile: ProfileStatus }) {
  switch (profile.state) {
    case 'missing':
      return (
        <p className="text-sm text-muted-foreground">
          This project has no repo profile yet: drafting it did not finish. Draft it from the repository; no
          model is called.
        </p>
      );
    case 'draft':
      return (
        <>
          <p className="text-sm text-muted-foreground">
            Drafted from the repository. Check that these are the commands you run yourself.
          </p>
          <div className="rounded-xl border bg-card p-4">
            <ProfileSummary summary={profile.summary} />
          </div>
          <p className="text-sm font-medium">
            Approving lets agents run these commands in this repository on every task.
          </p>
          <ProfilePath path={profile.path} lead="To change a value, edit the file, then check again: " />
        </>
      );
    case 'invalid':
      return (
        <>
          <p role="alert" className="text-sm text-destructive">
            The profile is invalid: {profile.error}
          </p>
          <ProfilePath path={profile.path} lead="Fix the file, then check again: " />
        </>
      );
    case 'approved':
      return (
        <>
          <p className="flex items-center gap-2 text-sm">
            <CircleCheck aria-hidden="true" className="size-4 text-emerald-600" />
            Approved on {profile.approved_at}. Agents can take tasks.
          </p>
          <ProfilePath path={profile.path} lead="Profile file: " />
        </>
      );
  }
}

function ProfilePath({ path, lead }: { path: string; lead: string }) {
  return (
    <p className="text-xs text-muted-foreground">
      {lead}
      <span className="font-mono break-all">{path}</span>
    </p>
  );
}

/** The step's main button for the profile's state, then Check again; an approved profile opens the board. */
function ProfileButtons({
  project,
  state,
  pending,
  onDraft,
  onApprove,
  onCheckAgain,
}: {
  project: string;
  state: ProfileStatus['state'] | undefined;
  pending: boolean;
  onDraft: () => void;
  onApprove: () => void;
  onCheckAgain: () => void;
}) {
  if (state === 'approved')
    return (
      <Link href={boardHref(project)} className={buttonVariants()}>
        Open the board
      </Link>
    );
  return (
    <>
      {state === 'draft' && (
        <Button type="button" disabled={pending} onClick={onApprove}>
          {pending ? (
            <LatticeLoader label="Approving…" fontSize={13} showTimer={false} />
          ) : (
            <>
              <CircleCheck aria-hidden="true" /> Approve and open the board
            </>
          )}
        </Button>
      )}
      {state === 'missing' && (
        <Button type="button" disabled={pending} onClick={onDraft}>
          {pending ? (
            <LatticeLoader label="Drafting…" fontSize={13} />
          ) : (
            <>
              <FileText aria-hidden="true" /> Draft profile
            </>
          )}
        </Button>
      )}
      <Button type="button" variant="outline" disabled={pending} onClick={onCheckAgain}>
        <RefreshCw aria-hidden="true" /> Check again
      </Button>
    </>
  );
}

/**
 * Optional: an agent finds the project's task manager and ticket commands, display name and icon in
 * the repository, and saves them into settings left unset. It is the one step here that calls a model.
 */
function SettingsFill({
  project,
  fill,
  onFilled,
}: {
  project: OnboardingProject;
  fill: OnboardingActions['fillProjectSettings'];
  onFilled: () => void;
}) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ error?: string; filled?: FilledSettings }>({});
  const tm = result.filled?.task_manager ?? project.settings?.task_manager;
  const configured = tm && tm.kind !== 'none';
  const run = () =>
    start(async () => {
      const next = await fill(project.name);
      setResult(next);
      if (next.filled) onFilled();
    });
  return (
    <section aria-labelledby="settings-fill" className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div>
        <h3 id="settings-fill" className="text-sm font-medium">
          Tickets and project details <span className="font-normal text-muted-foreground">(optional)</span>
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          An agent reads the repository, without changing it, to find your task manager (Jira, GitHub Issues,
          Linear) and the commands that list and create tickets, plus a name and icon. It uses Claude Sonnet,
          costs up to $2 and takes a few minutes. Settings you already chose stay.
        </p>
      </div>
      {configured && (
        <p className="flex items-center gap-2 text-sm">
          <CircleCheck aria-hidden="true" className="size-4 text-emerald-600" />
          Tickets from {TASK_MANAGER_LABELS[tm.kind]}
          {tm.project_key && <span className="font-mono text-xs">{tm.project_key}</span>}
        </p>
      )}
      {result.filled && (
        <div role="status" className="flex flex-col gap-1 text-sm">
          {!result.filled.task_manager_saved && (
            <p className="text-muted-foreground">Kept the task manager already set.</p>
          )}
          {(result.filled.icon || result.filled.display_name) && (
            <p>
              {result.filled.icon} {result.filled.display_name}
            </p>
          )}
          <p className="text-muted-foreground">{result.filled.summary}</p>
        </div>
      )}
      {result.error && (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" disabled={pending} onClick={run}>
          {pending ? (
            <LatticeLoader label="Exploring the repository…" fontSize={13} />
          ) : (
            <>
              <FolderSearch aria-hidden="true" /> {configured ? 'Fill again' : 'Fill from repository'}
            </>
          )}
        </Button>
        <Link
          href={`/projects/${project.name}/settings`}
          className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          Edit in Project settings
        </Link>
      </div>
    </section>
  );
}
