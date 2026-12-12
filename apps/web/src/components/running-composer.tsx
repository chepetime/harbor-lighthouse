'use client';
// The reply box while a task's run works. Enter queues a message for when the agent's current
// step ends; Send now (⌘/Ctrl+Enter) ends that step so the message goes next. Queued messages show
// above the box until the agent takes them, and can be taken back. Holding the square stops the run.
import { CornerDownLeft, LoaderCircle, Square, X, Zap } from 'lucide-react';
import { useActionState, useEffect, useRef, useState } from 'react';
import type { ActionState } from '@/app/actions';
import type { SendReply } from '@/lib/run-session';
import { onRunQueue, type QueuedMessage } from '@/components/run-queue';
import { Button } from '@factory/ui/components/button';
import { HoldButton } from '@factory/ui/components/hold-button';
import { Textarea } from '@factory/ui/components/textarea';

const DELIVERED = {
  queued: 'Queued. The agent reads it when its current step ends.',
  interrupted: 'Sent. The agent stops its current step and reads it next.',
  stopped: 'Stopping the run. Your message starts a reply when it ends.',
  replied: 'The run had ended, so your message started a reply.',
} as const;

export interface RunningComposerActions {
  send: (
    project: string,
    id: string,
    text: string,
    now: boolean,
  ) => Promise<{ error?: string; reply?: SendReply }>;
  takeBack: (
    project: string,
    id: string,
    message: string,
  ) => Promise<{ error?: string; queued?: QueuedMessage[] }>;
  stop: (prev: ActionState, form: FormData) => Promise<ActionState>;
  /** A message started a reply: the page's stage and actions change. */
  replied: () => void;
}

export interface RunningComposerProps {
  project: string;
  id: string;
  actions: RunningComposerActions;
  /** The agent's name, for the placeholder. */
  agent?: string;
  /** Why the run is busy, shown until something else needs saying. */
  reason: string;
}

export function RunningComposer({ project, id, actions, agent = 'the agent', reason }: RunningComposerProps) {
  const [text, setText] = useState('');
  const [queued, setQueued] = useState<QueuedMessage[]>([]);
  const [interruptible, setInterruptible] = useState(false);
  const [notice, setNotice] = useState<{ error?: boolean; text: string }>();
  const [sending, setSending] = useState(false);
  const [stopState, stopAction, stopPending] = useActionState<ActionState, FormData>(actions.stop, {});
  const stopping = stopPending || Boolean(stopState.message);
  const body = text.trim();

  useEffect(
    () =>
      onRunQueue(project, id, (queue) => {
        setQueued(queue.queued);
        setInterruptible(queue.interruptible);
      }),
    [project, id],
  );

  const send = async (now: boolean) => {
    if (!body || sending) return;
    setSending(true);
    setNotice(undefined);
    try {
      const result = await actions.send(project, id, body, now);
      if (result.error || !result.reply) {
        setNotice({ error: true, text: result.error ?? 'The message was not sent.' });
        return;
      }
      setText('');
      setQueued(result.reply.queued);
      setNotice({ text: DELIVERED[result.reply.delivery] });
      if (result.reply.delivery === 'replied') actions.replied();
    } finally {
      setSending(false);
    }
  };
  const takeBack = async (message: string) => {
    const result = await actions.takeBack(project, id, message);
    if (result.queued) setQueued(result.queued);
    else setNotice({ error: true, text: result.error ?? 'The message was not taken back.' });
  };

  const nowHint = interruptible
    ? `Ends ${agent}'s current step; your message goes next.`
    : `${agent} is not in a turn it can pause (the factory is running checks): this stops the run, and your message starts a reply.`;
  const status = stopState.error
    ? { error: true, text: stopState.error }
    : stopping
      ? { text: 'Stopping the run. The page updates when it ends.' }
      : (notice ?? { text: reason });

  return (
    <div className="flex flex-col gap-2">
      <QueuedList queued={queued} onTakeBack={(m) => void takeBack(m)} />
      <div className="rounded-2xl border bg-background shadow-sm focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
        <label htmlFor="running-input" className="sr-only">
          Message {agent} while it works
        </label>
        <Textarea
          id="running-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            void send(e.metaKey || e.ctrlKey);
          }}
          placeholder={`Message ${agent}… Enter queues it, ⌘↵ sends it now`}
          rows={2}
          maxLength={20_000}
          className="max-h-48 min-h-14 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0"
        />
        <div className="flex items-center gap-2 px-2 pb-2">
          <p
            role={status.error ? 'alert' : 'status'}
            className={`min-w-0 flex-1 pl-1 text-xs ${status.error ? 'text-destructive' : 'text-muted-foreground'}`}
          >
            {status.text}
          </p>
          <Button
            size="sm"
            variant="outline"
            disabled={!body || sending || stopping}
            title={nowHint}
            aria-describedby="send-now-hint"
            onClick={() => void send(true)}
          >
            <Zap aria-hidden /> Send now
          </Button>
          <span id="send-now-hint" className="sr-only">
            {nowHint}
          </span>
          <Button size="sm" disabled={!body || sending || stopping} onClick={() => void send(false)}>
            {sending ? (
              <LoaderCircle className="motion-safe:animate-spin" aria-hidden />
            ) : (
              <CornerDownLeft aria-hidden />
            )}
            Queue
          </Button>
          <StopControl project={project} id={id} stopping={stopping} action={stopAction} />
        </div>
      </div>
    </div>
  );
}

function QueuedList({
  queued,
  onTakeBack,
}: {
  queued: QueuedMessage[];
  onTakeBack: (message: string) => void;
}) {
  if (!queued.length) return null;
  return (
    <ul aria-label="Waiting for the agent" className="flex flex-col gap-1">
      {queued.map((m) => (
        <li
          key={m.id}
          className="flex items-start gap-2 rounded-xl border border-dashed bg-muted/40 py-1.5 pr-1 pl-3 text-sm"
        >
          <span className="shrink-0 pt-0.5 text-xs font-medium text-muted-foreground">Queued</span>
          <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{m.text}</span>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Take back this message"
            title="Take back"
            onClick={() => onTakeBack(m.id)}
          >
            <X aria-hidden />
          </Button>
        </li>
      ))}
    </ul>
  );
}

function StopControl({
  project,
  id,
  stopping,
  action,
}: {
  project: string;
  id: string;
  stopping: boolean;
  action: (form: FormData) => void;
}) {
  const stopForm = useRef<HTMLFormElement>(null);
  return (
    <form ref={stopForm} action={action}>
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="id" value={id} />
      {stopping ? (
        <Button
          size="icon-sm"
          variant="destructive"
          className="rounded-full"
          disabled
          aria-label="Stopping the run"
        >
          <LoaderCircle className="motion-safe:animate-spin" />
        </Button>
      ) : (
        // A short hold, so a slip of the cursor does not kill a working agent.
        <HoldButton
          size="icon"
          radius={999}
          fillDirection="up"
          holdTime={800}
          backgroundColor="color-mix(in srgb, var(--destructive) 14%, transparent)"
          textColor="var(--destructive)"
          fillColor="var(--destructive)"
          fillTextColor="var(--background)"
          glow={false}
          waveAmplitude={3}
          resetAfter={0}
          doneLabel={<Square className="fill-current" aria-hidden />}
          aria-label="Hold to stop the run"
          title="Hold to stop the run"
          onHold={() => stopForm.current?.requestSubmit()}
        >
          <Square className="fill-current" aria-hidden />
        </HoldButton>
      )}
    </form>
  );
}
