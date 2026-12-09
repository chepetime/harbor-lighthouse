// Projects and their repo profiles: register, list, remove, and the profile a run needs.
// BackendService's project methods call these.
import { z } from 'zod';
import { ProjectName } from '@factory/core';
import { removeWorktree } from '@factory/adapters-git';
import { reviewWorktree } from '@factory/pr-reviews';
import { Conflict } from './conflict.ts';
import {
  approveProfile as approve,
  ensureProfileDraft,
  profileStatus as readStatus,
} from './profile-draft.ts';
import type { BackendService } from './service.ts';

/** Projects with their display name, icon and picked accent from settings. */
export async function projectSummaries(s: BackendService) {
  const projects = await s.projects.list();
  return Promise.all(
    projects.map(async (p) => {
      const settings = await s.settings.get(p.name).catch(() => undefined);
      return {
        ...p,
        display_name: settings?.display_name,
        icon: settings?.icon,
        accent: settings?.accent || undefined,
      };
    }),
  );
}

/** Registers a repository. The store checks that the path is an existing absolute directory. */
export async function addProject(s: BackendService, raw: unknown) {
  const { name, repo } = z.object({ name: ProjectName, repo: z.string().trim().min(1).max(4096) }).parse(raw);
  if (!s.dispatcher.accepting) throw new Conflict('Backend is shutting down');
  const project = await s.projects.add(name, repo);
  // Every run needs an approved profile, so a new project starts with a draft to review.
  return { ...project, profile: await ensureProfileDraft(s.root, name, project.repo) };
}

/**
 * Unregisters a project and deletes what the factory keeps for it: tasks, runs, board, settings,
 * profile, reviews, and the worktrees and branches it made in the repository. The repository
 * itself is never touched, and may already be gone. Refuses while any of its runs or reviews work.
 */
export async function removeProject(s: BackendService, raw: unknown): Promise<void> {
  const { project: name } = z.object({ project: ProjectName }).parse(raw);
  if (!s.dispatcher.accepting) throw new Conflict('Backend is shutting down');
  const project = await s.projects.read(name);
  if (s.dispatcher.activeRuns().some((run) => run.startsWith(`${name}/`)))
    throw new Conflict('The factory is working in this project. Stop its runs before removing it.');
  const reviews = await s.reviews.projectReviews(name);
  if (reviews.busy) throw new Conflict(`Stop the review of PR #${reviews.busy} before removing the project.`);
  // Best effort: a repository deleted by hand took its worktrees and branches with it.
  const trees = (await s.tasks.list(name)).flatMap((task) => (task.worktree ? [task.worktree] : []));
  for (const tree of [...trees, ...reviews.branches.map((branch) => reviewWorktree(project.repo, branch))])
    await removeWorktree(project.repo, tree.path, tree.branch).catch(() => undefined);
  await s.projects.remove(name);
}

export async function profileStatus(s: BackendService, raw: unknown) {
  const { project } = z.object({ project: ProjectName }).parse(raw);
  await s.projects.read(project);
  return readStatus(s.root, project);
}

/** Drafts the project's profile if it has none, then returns its status. */
export async function draftProfile(s: BackendService, raw: unknown) {
  const { project } = z.object({ project: ProjectName }).parse(raw);
  const { repo } = await s.projects.read(project);
  const draft = await ensureProfileDraft(s.root, project, repo);
  if (draft.status === 'failed') throw new Conflict(`Could not draft the profile: ${draft.error}`);
  return readStatus(s.root, project);
}

/** Approves a valid draft with today's local date. */
export async function approveProfile(s: BackendService, raw: unknown) {
  const { project } = z.object({ project: ProjectName }).parse(raw);
  await s.projects.read(project);
  return approve(s.root, project, new Date().toLocaleDateString('en-CA')).catch((error: unknown) => {
    throw new Conflict(error instanceof Error ? error.message : String(error));
  });
}

/** Why a run cannot start in this project now, in words a person can act on; undefined when it can. */
export async function runBlocker(s: BackendService, project: string): Promise<string | undefined> {
  const status = await readStatus(s.root, project);
  if (status.state === 'missing')
    return 'There is no repo profile. Open Project settings, Setup check, and draft one.';
  if (status.state === 'draft')
    return 'The repo profile is not approved. Open Project settings, Setup check, and approve it.';
  if (status.state === 'invalid')
    return `The repo profile is invalid: ${status.error}. Fix it in ${status.path}.`;
  return undefined;
}
