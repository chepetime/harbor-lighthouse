import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { HomePanel } from '@/components/home-panel';
import { OnboardingView } from '@/components/onboarding-view';
import type { UserEnvironment } from '@/lib/user-settings';

const at = '2026-12-09T10:00:00.000Z';
type Env = UserEnvironment['providers']['claude'];
const ready = (version: string): Env => ({
  installed: true,
  version,
  models: [],
  checks: [
    { name: 'installed', ok: true, checked_at: at, detail: version },
    { name: 'signed_in', ok: true, checked_at: at, detail: 'Signed in' },
  ],
});
const notInstalled = (fix: string): Env => ({
  installed: false,
  models: [],
  checks: [{ name: 'installed', ok: false, checked_at: at, error: 'command not found', fix }],
});
const signedOut: Env = {
  installed: true,
  version: '2.1.0',
  models: [],
  checks: [
    { name: 'installed', ok: true, checked_at: at, detail: '2.1.0' },
    { name: 'signed_in', ok: false, checked_at: at, error: 'Not logged in.', fix: 'claude /login' },
  ],
};
const environment = (providers: Partial<UserEnvironment['providers']>): UserEnvironment => ({
  git: { project_emails: [] },
  github: { login: 'octocat' },
  providers: {
    claude: ready('2.1.0'),
    codex: notInstalled('npm i -g @openai/codex'),
    pi: notInstalled('npm i -g @mariozechner/pi-coding-agent'),
    ...providers,
  },
});

const meta = {
  title: 'Factory/Onboarding',
  component: OnboardingView,
  decorators: [
    (Story) => (
      <div className="-mx-4 -my-6 min-h-screen bg-black px-4 py-10 sm:-mx-6">
        <HomePanel className="mx-auto w-full max-w-2xl">
          <Story />
        </HomePanel>
      </div>
    ),
  ],
  args: {
    step: 'agents',
    base: '/',
    environment: environment({}),
    actions: {
      testProvider: fn(async () => ({
        check: {
          name: 'responds' as const,
          ok: true,
          checked_at: at,
          detail: 'Replied in 1.4s',
          cost_note: 'Sends one one-word prompt to the cheapest model: costs a fraction of a cent.',
        },
      })),
      addProject: fn(async () => ({})),
      draftProfile: fn(async () => ({ message: 'Drafted the profile. Review it, then approve it.' })),
      approveProfile: fn(async () => ({ message: 'Approved the profile.' })),
      fillProjectSettings: fn(async () => ({
        filled: {
          display_name: 'Demo App',
          icon: '🗳️',
          task_manager: { kind: 'github' as const, cli: 'gh', project_key: 'acme/demo' },
          summary: 'The README and AGENTS.md use gh for GitHub Issues in acme/demo.',
          task_manager_saved: true,
        },
      })),
    },
    navigation: { refresh: fn(), push: fn() },
  },
} satisfies Meta<typeof OnboardingView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AgentsReady: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/?step=project');
    await expect(args.actions.testProvider).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Test Claude Code' }));
    await expect(args.actions.testProvider).toHaveBeenCalledWith('claude');
    await expect(await canvas.findByText('Responds')).toBeInTheDocument();
  },
};

export const NoAgentReady: Story = {
  args: { environment: environment({ claude: signedOut }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await expect(canvas.getByText('claude /login')).toBeInTheDocument();
  },
};

export const CodexWithoutClaude: Story = {
  args: { environment: environment({ claude: signedOut, codex: ready('0.70.0') }) },
};

export const MachineCheckFailed: Story = {
  args: { environment: undefined, environmentError: 'The backend is not running.' },
};

export const AddProject: Story = { args: { step: 'project' } };

export const ReviewProfile: Story = {
  args: {
    step: 'profile',
    base: '/welcome',
    project: {
      name: 'demo',
      profile: {
        state: 'draft',
        path: '/Users/you/.factory/projects/demo/profile.yaml',
        summary: {
          base_branch: 'main',
          setup: 'pnpm install --frozen-lockfile',
          test: 'pnpm test',
          full_check: 'pnpm check',
          forbidden_paths: ['infra/', 'migrations/'],
        },
      },
    },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Approve and open the board' }));
    await expect(args.actions.approveProfile).toHaveBeenCalledWith('demo');
    await expect(args.navigation.push).toHaveBeenCalledWith('/projects/demo/tasks');
  },
};

/** Filling ticket settings is a button the person presses: it calls a model, so it never runs alone. */
export const FillSettings: Story = {
  args: { ...ReviewProfile.args },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(args.actions.fillProjectSettings).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: 'Fill from repository' }));
    await expect(args.actions.fillProjectSettings).toHaveBeenCalledWith('demo');
    await expect(await canvas.findByText(/Tickets from GitHub Issues/)).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Fill again' })).toBeVisible();
  },
};

export const ProfileMissing: Story = {
  args: {
    step: 'profile',
    base: '/welcome',
    project: { name: 'demo', profile: { state: 'missing', path: '/p/profile.yaml' } },
  },
};

export const ProfileInvalid: Story = {
  args: {
    step: 'profile',
    base: '/welcome',
    project: {
      name: 'demo',
      profile: {
        state: 'invalid',
        path: '/Users/you/.factory/projects/demo/profile.yaml',
        error: 'test: Required',
      },
    },
  },
};

export const ProfileApproved: Story = {
  args: {
    step: 'profile',
    base: '/welcome',
    project: {
      name: 'demo',
      profile: { state: 'approved', path: '/p/profile.yaml', approved_at: '2026-12-09' },
    },
  },
};
