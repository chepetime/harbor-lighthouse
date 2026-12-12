// How the person's messages, sent while an agent worked, read to that agent: one turn for all that
// waited, whichever provider delivers them.

/** How queued messages read to the agent, one turn for all that waited. */
export function personMessage(messages: readonly string[]): string {
  return messages.length === 1
    ? `The person sent you a message while you worked:\n\n${messages[0]}`
    : `The person sent you ${messages.length} messages while you worked, oldest first:\n\n${messages
        .map((m, i) => `${i + 1}. ${m}`)
        .join('\n\n')}`;
}
