import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { RunningComposer } from '@/components/running-composer';
import { publishRunQueue } from '@/components/run-queue';

const at = '2026-12-09T16:30:00.000Z';
let queue: { id: string; text: string; at: string }[] = [];

const meta = {
  title: 'Factory/Running Composer',
  component: RunningComposer,
  parameters: {
    docs: {
      description: {
        component:
          'The reply box while a run works: Enter queues a message for when the agent’s current step ends, Send now (⌘↵) ends that step so the message goes next, and queued messages can be taken back.',
      },
    },
  },
  beforeEach: () => {
    queue = [];
    publishRunQueue({ project: 'demo', id: 'run-1', queued: [], interruptible: true });
  },
  args: {
    project: 'demo',
    id: 'run-1',
    agent: 'Devin',
    reason: 'The agent is working. Message it here, or hold the square to stop the run.',
    actions: {
      send: fn(async (_p: string, _id: string, text: string, now: boolean) => {
        queue = [...queue, { id: `m${queue.length + 1}`, text, at }];
        return { reply: { queued: queue, delivery: now ? ('interrupted' as const) : ('queued' as const) } };
      }),
      takeBack: fn(async (_p: string, _id: string, message: string) => {
        queue = queue.filter((m) => m.id !== message);
        return { queued: queue };
      }),
      stop: fn(async () => ({})),
      replied: fn(),
    },
  },
} satisfies Meta<typeof RunningComposer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Enter queues, ⌘↵ sends now, and a queued message can be taken back before the agent reads it. */
export const QueueAndSendNow: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole('textbox', { name: 'Message Devin while it works' });
    await expect(box).toBeEnabled();
    await userEvent.type(box, 'Also update the README{Enter}');
    await expect(args.actions.send).toHaveBeenCalledWith('demo', 'run-1', 'Also update the README', false);
    const waiting = await canvas.findByRole('list', { name: 'Waiting for the agent' });
    await expect(within(waiting).getByText('Also update the README')).toBeVisible();
    await expect(canvas.getByText(/Queued. The agent reads it when its current step ends/)).toBeVisible();
    await expect(box).toHaveValue('');

    await userEvent.type(box, 'Stop, use the v2 API{Meta>}{Enter}{/Meta}');
    await expect(args.actions.send).toHaveBeenLastCalledWith('demo', 'run-1', 'Stop, use the v2 API', true);
    await expect(canvas.getByText(/Sent. The agent stops its current step/)).toBeVisible();

    await userEvent.click(within(waiting).getAllByRole('button', { name: 'Take back this message' })[0]!);
    await expect(args.actions.takeBack).toHaveBeenCalledWith('demo', 'run-1', 'm1');
    await waitFor(() => expect(within(waiting).queryByText('Also update the README')).toBeNull());
  },
};

/** During the factory's own checks there is no agent turn to pause: Send now says it stops the run. */
export const DuringChecks: Story = {
  beforeEach: () => publishRunQueue({ project: 'demo', id: 'run-1', queued: [], interruptible: false }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('textbox'), 'x');
    await expect(canvas.getByRole('button', { name: /Send now/ })).toHaveAccessibleDescription(
      /this stops the run, and your message starts a reply/,
    );
  },
};
