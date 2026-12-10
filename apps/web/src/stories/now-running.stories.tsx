import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { NowRunning, type NowEntry } from '@/components/now-running';

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
const testCall = (startedAgo: number): NowEntry[] => [
  { at: ago(startedAgo + 5), kind: 'text', text: 'Running the tests.' },
  {
    at: ago(startedAgo),
    kind: 'tool',
    tool: 'Bash',
    call: 'c1',
    input: 'pnpm run test 2>&1 | grep -E "^ℹ (pass|fail)"',
  },
];

const meta = {
  title: 'Factory/Now Running',
  component: NowRunning,
  parameters: {
    docs: {
      description: {
        component:
          'The bottom of a live run: the step the agent waits on, how long it has run, and the processes its command started in the worktree.',
      },
    },
  },
  args: { author: 'Devin', polledAt: Date.now(), entries: testCall(136) },
} satisfies Meta<typeof NowRunning>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A test run piped through grep: no output until it ends, so the processes show it is moving. */
export const LongCommand: Story = {
  args: {
    processes: [
      { pid: 1, elapsed_s: 136, command: 'pnpm run test', depth: 0 },
      { pid: 2, elapsed_s: 136, command: 'grep --color=auto -E ^ℹ (pass|fail)', depth: 0 },
      {
        pid: 3,
        elapsed_s: 135,
        command: '/opt/homebrew/bin/node --test --test-reporter=spec packages/*/test/**/*.test.ts',
        depth: 1,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Running Bash')).toBeVisible();
    await expect(canvas.getByText(/2:1\d/, { selector: '[title="Elapsed"]' })).toBeVisible();
    await expect(canvas.getByRole('list', { name: 'Processes in the worktree' })).toBeVisible();
    await expect(canvas.getByText(/goes through grep, so it shows when the command ends/)).toBeVisible();
  },
};

/** Between tool calls the agent is thinking; the time counts from its last update. */
export const Thinking: Story = {
  args: { entries: [{ at: ago(12), kind: 'text', text: 'Looking at the failure.' }] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('Devin is thinking')).toBeVisible();
  },
};

/** Ten minutes on one command and nothing running in the worktree: say it may be stuck. */
export const MaybeStuck: Story = {
  args: { entries: testCall(900), processes: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/may be waiting for input or stuck/)).toBeVisible();
  },
};
