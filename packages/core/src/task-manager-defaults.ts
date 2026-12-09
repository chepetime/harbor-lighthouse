// Starting commands for a task manager kind, for when the repository documents none. Only kinds
// with a standard CLI whose flags are known get defaults: GitHub through `gh`, run from the
// checkout so it needs no repository argument. Jira, Linear and others stay for the person to fill.
import type { TaskManager } from './pull-requests.ts';

type Commands = Omit<TaskManager, 'kind' | 'project_key' | 'docs'>;

export const TASK_MANAGER_DEFAULTS: Partial<Record<TaskManager['kind'], Commands>> = {
  github: {
    cli: 'gh',
    read_ticket: 'gh issue view {key} --json number,title,body,state,labels,assignees,author,comments,url',
    list_tickets:
      'gh issue list --state open --limit 200 --json number,title,labels,state,url,assignees,author,updatedAt,comments',
    search: 'gh issue list --state all --limit 50 --search "{query}" --json number,title,labels,state,url',
    create_ticket: 'gh issue create --title "{summary}" --body "{description}"',
    notes:
      'Keys look like #123. Pass gh the number without the #: an unquoted # starts a shell comment. GitHub has no epics; use a label or a tracking issue.',
  },
};

/** The kind's defaults in every field left empty; a value already set stays. */
export function withTaskManagerDefaults(tm: TaskManager): TaskManager {
  const defaults = TASK_MANAGER_DEFAULTS[tm.kind];
  if (!defaults) return tm;
  const filled: TaskManager = { ...tm };
  for (const [field, value] of Object.entries(defaults) as [keyof Commands, string][])
    if (!filled[field]?.trim()) filled[field] = value;
  return filled;
}

/**
 * The task manager after the person picks `kind`: commands still equal to the old kind's defaults
 * go, since they belong to the other tool, and the new kind's defaults fill what is empty. Anything
 * the person typed stays.
 */
export function switchTaskManagerKind(tm: TaskManager, kind: TaskManager['kind']): TaskManager {
  const old = TASK_MANAGER_DEFAULTS[tm.kind] ?? {};
  const kept: TaskManager = { ...tm, kind };
  for (const [field, value] of Object.entries(old) as [keyof Commands, string][])
    if (kept[field] === value) delete kept[field];
  return withTaskManagerDefaults(kept);
}

/** `owner/repo` of a GitHub remote URL (https, ssh or scp-like); undefined for any other host. */
export function githubRepoOf(remote: string | undefined): string | undefined {
  const match =
    /^(?:https?:\/\/(?:[^@/]+@)?|ssh:\/\/git@|git@)github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      remote?.trim() ?? '',
    );
  return match ? `${match[1]}/${match[2]}` : undefined;
}
