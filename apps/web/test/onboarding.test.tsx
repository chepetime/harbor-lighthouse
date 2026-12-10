import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { backendCall } from '@factory/backend-client';
import { addProjectFromGuide } from '@/app/actions';
import { OnboardingView, type OnboardingViewProps } from '@/components/onboarding-view';
import { onboardingStep, readyProviders } from '@/lib/onboarding';
import type { UserEnvironment } from '@/lib/user-settings';

vi.mock('@factory/backend-client', () => ({ backendCall: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => ({ set: vi.fn() })) }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));
const rpc = vi.mocked(backendCall);
afterEach(() => vi.clearAllMocks());

const at = '2026-12-09T10:00:00.000Z';
type Env = UserEnvironment['providers']['claude'];
const ready: Env = {
  installed: true,
  version: '2.1.0',
  models: [],
  checks: [
    { name: 'installed', ok: true, checked_at: at },
    { name: 'signed_in', ok: true, checked_at: at, detail: 'Signed in' },
  ],
};
const missing: Env = {
  installed: false,
  models: [],
  checks: [{ name: 'installed', ok: false, checked_at: at, fix: 'npm i -g @openai/codex' }],
};
const signedOut: Env = {
  installed: true,
  models: [],
  checks: [
    { name: 'installed', ok: true, checked_at: at },
    { name: 'signed_in', ok: false, checked_at: at, error: 'not logged in', fix: 'claude login' },
  ],
};
function env(providers: Partial<UserEnvironment['providers']>): UserEnvironment {
  return {
    git: { project_emails: [] },
    github: {},
    providers: { claude: missing, codex: missing, pi: missing, ...providers },
  };
}

function render(props: Partial<OnboardingViewProps>) {
  const actions = {
    testProvider: vi.fn(),
    addProject: vi.fn(),
    draftProfile: vi.fn(),
    approveProfile: vi.fn(),
  };
  const html = renderToStaticMarkup(
    <OnboardingView
      step="agents"
      base="/"
      actions={actions}
      navigation={{ refresh: vi.fn(), push: vi.fn() }}
      {...props}
    />,
  );
  return { html, actions };
}

describe('onboarding steps', () => {
  it('counts an agent as ready when it is installed and signed in, without the paid test', () => {
    expect(readyProviders(env({ codex: ready, claude: signedOut }))).toEqual(['codex']);
    expect(readyProviders(undefined)).toEqual([]);
  });
  it('holds the guide on the agents step until one agent is ready', () => {
    expect(onboardingStep({ step: 'project' }, env({}))).toBe('agents');
    expect(onboardingStep({ project: 'demo' }, env({ claude: signedOut }))).toBe('agents');
    expect(onboardingStep({ step: 'project' }, env({ pi: ready }))).toBe('project');
    expect(onboardingStep({ project: 'demo' }, env({ pi: ready }))).toBe('profile');
    expect(onboardingStep({}, env({ claude: ready }))).toBe('agents');
  });
  it('does not hold the person back when the machine check itself failed', () => {
    expect(onboardingStep({ step: 'project' }, undefined)).toBe('project');
  });
});

describe('addProjectFromGuide', () => {
  it('registers the project and continues to its profile in the guide', async () => {
    rpc.mockResolvedValue({
      json: JSON.stringify({ name: 'demo', repo: '/code/demo', profile: { status: 'drafted', path: '/p' } }),
    });
    const form = new FormData();
    form.set('name', 'demo');
    form.set('repo', '/code/demo');
    await expect(addProjectFromGuide({}, form)).rejects.toThrow('redirect:/welcome?project=demo');
    expect(rpc).toHaveBeenCalledWith('AddProject', { name: 'demo', repo: '/code/demo' });
  });
});

describe('OnboardingView', () => {
  it('lists every agent with its checks and fix command, and never runs the paid test by itself', () => {
    const { html, actions } = render({ environment: env({ claude: signedOut }) });
    for (const name of ['Claude Code', 'Codex', 'Pi']) expect(html).toContain(name);
    expect(html).toContain('claude login');
    expect(html).toContain('npm i -g @openai/codex');
    expect(html).toContain('Costs a fraction of a cent.');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Continue/);
    expect(html).toContain('Without it, tasks can be planned and reviewed but not coded.');
    expect(actions.testProvider).not.toHaveBeenCalled();
  });
  it('continues to adding a project once one agent is ready', () => {
    const { html } = render({ environment: env({ codex: ready }) });
    expect(html).toContain('href="/?step=project"');
    expect(html).toContain('only on Claude Code');
  });
  it('shows the drafted commands and what approving them allows', () => {
    const { html } = render({
      step: 'profile',
      base: '/welcome',
      environment: env({ claude: ready }),
      project: {
        name: 'demo',
        profile: {
          state: 'draft',
          path: '/data/demo/profile.yaml',
          summary: {
            base_branch: 'main',
            setup: 'pnpm install',
            test: 'pnpm test',
            full_check: 'pnpm check',
            forbidden_paths: ['infra/'],
          },
        },
      },
    });
    for (const value of ['pnpm install', 'pnpm test', 'pnpm check', 'infra/', '/data/demo/profile.yaml'])
      expect(html).toContain(value);
    expect(html).toContain('Approving lets agents run these commands in this repository on every task.');
    expect(html).toContain('Approve and open the board');
  });
  it('offers to draft a missing profile and links an approved one to the board', () => {
    const project = { name: 'demo' };
    const draft = render({
      step: 'profile',
      project: { ...project, profile: { state: 'missing', path: '/p' } },
    }).html;
    expect(draft).toContain('Draft profile');
    const approved = render({
      step: 'profile',
      project: { ...project, profile: { state: 'approved', path: '/p', approved_at: '2026-12-09' } },
    }).html;
    expect(approved).toContain('href="/projects/demo/tasks"');
    expect(approved).toContain('(done)');
  });
});
