---
name: local-worktree-integrator
description: 'Use when treating multiple local Git worktrees as local pull requests: inventorying their branches, reviewing deltas, determining dependency order, validating selected work, merging it into a local master or other integration branch, synchronizing reusable worktrees afterward, or safely retiring already-integrated worktrees and branches. Also use for periodic local integration and cleanup without GitHub PRs.'
---

# Local Worktree Integrator

Treat each selected worktree branch as a local pull request. Inventory live state, review and validate each delta, preserve one merge boundary per branch, integrate in dependency order, verify the combined result, and clean up only after Git proves the branch is contained in the integration branch.

Read [the state model and runbook](references/state-model.md) before mutating a repository. If `.agents/worktree-integrator.yaml` exists in the target repository, load it before planning. [The example configuration](references/config.example.yaml) documents supported policy choices.

## Defaults

Unless repository rules, configuration, or the user say otherwise:

- integrate into the local `master` branch;
- operate only on explicitly named worktrees, or inventory all worktrees when the user asks for a report;
- keep all operations local: do not fetch, pull, push, open or close PRs, or mutate remotes;
- use one `--no-ff` merge commit per worktree branch so the local PR boundary remains visible;
- run the narrowest repository-owned checks that cover both the branch delta and the combined integration result;
- after a successful merge, keep a reusable worktree and fast-forward its branch to the new `master` tip;
- never force-remove a worktree, force-delete a branch, hard-reset, or rewrite published history.

These are defaults, not permission. A request to inspect does not authorize merging; a request to merge does not authorize pushing or deletion.

## Safety Invariants

Require all of the following before starting a merge:

1. Resolve the exact repository root and common Git directory. Every selected worktree must belong to that repository.
2. Resolve the integration branch and the one worktree that currently checks it out. Do not integrate through a feature worktree or a detached HEAD.
3. Require the integration worktree to be clean and free of an active merge, rebase, cherry-pick, or bisect.
4. Require each selected feature worktree to be clean and on the expected local branch. A dirty or detached worktree blocks that candidate without authorizing cleanup of its files.
5. Record exact branch and integration HEAD object IDs. Re-check them at every phase boundary; if a selected ref moved concurrently, stop and re-plan.
6. Inspect applicable repository instructions and determine the checks required for each changed surface.
7. Never discard local changes, untracked files, conflict resolutions, commits, reflog reachability, or another process's ref update.

Use explicit repository and worktree paths. Do not use broad globs, unresolved environment variables, `~`, or filesystem roots as cleanup targets.

## Phase 1: Inventory

Run read-only discovery from the repository:

```sh
git rev-parse --show-toplevel
git rev-parse --git-common-dir
git worktree list --porcelain
git for-each-ref --format='%(refname:short)%09%(objectname)%09%(upstream:short)%09%(worktreepath)' refs/heads
```

For every selected worktree, inspect:

```sh
git -C <worktree-path> status --porcelain=v2 --branch
git -C <worktree-path> rev-parse HEAD
git -C <worktree-path> symbolic-ref --quiet --short HEAD
```

Report path, branch, HEAD, dirty state, upstream when present, and whether the worktree holds the integration branch. Do not assume a directory name equals its branch name.

## Phase 2: Classify Each Branch

Compare the exact recorded branch tip with the integration tip. Treat exit status `0` as true, `1` as false, and any other status as an error:

```sh
git merge-base --is-ancestor <branch-oid> <integration-oid>
git merge-base --is-ancestor <integration-oid> <branch-oid>
```

Classify the branch:

- **Integrated:** branch tip is already an ancestor of the integration tip. No merge is needed.
- **Ahead:** integration tip is an ancestor of the branch tip. The branch contains the current integration state plus new commits.
- **Diverged:** neither is an ancestor. It can still be merged, but combined validation and possible conflict resolution are required.
- **Equal:** both ancestry checks succeed. There is no work to merge.
- **Blocked:** dirty, detached, missing, in-progress Git operation, wrong repository, unreadable ref, or concurrently moved.

Do not equate “a similarly named commit was merged” with branch containment. The exact candidate tip must be reachable from the current integration tip.

## Phase 3: Determine Dependency Order

For each pair of selected branch tips, test ancestry in both directions. If branch A is an ancestor of branch B, B depends on A and A integrates first. Build a bottom-to-top partial order from these relations.

Ancestry proves containment, not semantic independence. For branches with no ancestry relation:

- inspect changed paths and their merge bases;
- identify overlapping files, schemas, generated artifacts, migrations, and shared APIs;
- honor a user-specified order;
- if order materially changes behavior or conflict resolution and repository evidence does not decide it, stop for user direction.

Cycles cannot exist in commit ancestry. Contradictory labels or a claimed dependency not represented by ancestry require explanation rather than automatic branch rewriting.

## Phase 4: Local PR Review

Review each branch against the current integration state:

```sh
git log --oneline --decorate <integration>..<branch>
git diff --name-status <integration>...<branch>
git diff --stat <integration>...<branch>
git diff --check <integration>...<branch>
```

Read the changed code and enough surrounding context to verify behavior, lifecycle, compatibility, generated outputs, tests, and documentation. Determine the narrowest checks that cover the delta. Do not trust an agent or commit message as proof that implementation or tests are complete.

When `find-code-simplifications` is installed and the user requests code cleanup, apply it only to the selected branch delta and directly affected code. Keep cleanup fixes on the branch that introduced them, commit them separately, and re-record the branch HEAD before integration. Do not expand a local PR cleanup into an unrelated repository-wide refactor.

## Phase 5: Validate The Candidate

Run repository-owned focused checks in the feature worktree before merging. Select tests from the changed behavior and public surface; do not reflexively run the full suite unless repository policy, change scope, CI diagnosis, or the user requires it.

If a check modifies tracked files, inspect and commit the intended generated or formatted changes on the feature branch before continuing. Re-run only checks invalidated by those changes. A failing required check blocks the merge.

## Phase 6: Stage And Validate The Merge

Immediately before each merge, re-check the integration and candidate refs and require the integration worktree to remain clean. Integrate one branch at a time:

```sh
git -C <integration-worktree> merge --no-ff --no-commit <branch>
```

`--no-ff --no-commit` keeps the local PR boundary and lets the combined tree be validated before its merge commit exists.

If conflicts occur:

- inspect every conflict and the originating branch;
- resolve only when the correct combined behavior is supported by code, tests, and repository rules;
- keep conflict-resolution changes in the pending merge commit;
- if resolution needs a product choice or exceeds the requested scope, abort the pending merge and report the blocker.

Before committing, require the candidate ref to still equal the recorded candidate OID and the integration first parent to equal the recorded integration OID. Run the relevant combined-tree checks. If a required check fails, abort the uncommitted merge after preserving diagnostic output; fix the cause on the feature branch, validate it there, and start a fresh integration attempt.

Create the merge commit only after combined validation passes:

```sh
git -C <integration-worktree> commit -m "Merge local worktree '<branch>' into <integration>"
```

Record the merge commit, then recompute the state of every remaining candidate against the new integration tip. A later candidate may now be fully integrated or may expose a smaller delta.

## Phase 7: Verify Integration

For every selected branch expected to be merged, require:

```sh
git merge-base --is-ancestor <merged-branch-oid> <new-integration-oid>
```

Inspect the integration log and final status. Run any cross-branch check invalidated by the combined sequence. A created merge commit is not a completed integration until required checks pass and every selected tip is reachable from the integration branch.

Do not push unless the user separately authorizes it. If a push is requested, follow the repository's pre-push rules, fetch or compare the live remote ref first, and never use raw `--force`.

## Phase 8: Reuse Or Retire Worktrees

Handle cleanup only after containment verification and only according to the requested mode.

### `keep`

Leave the worktree branch at its integrated tip. This preserves the exact local PR head but the worktree does not yet contain the integration merge commit.

### `sync` — default for periodic reuse

Require the feature worktree to remain clean and its current tip to be an ancestor of the new integration tip, then fast-forward it:

```sh
git -C <feature-worktree> merge --ff-only <integration>
```

This moves the reusable branch to the new integration tip without rewriting or discarding commits. Verify equal HEADs afterward. If new feature commits appeared, stop; do not reset them.

### `retire` — explicit destructive housekeeping

Only when the user explicitly requests removal:

1. Reconfirm the worktree is clean, on the expected branch, and fully integrated.
2. Confirm no active Git operation and no untracked files requiring preservation.
3. Remove the exact worktree path without `--force`.
4. Delete the exact local branch with `git branch -d`, never `-D`.
5. Verify the path, worktree registry entry, and branch outcome separately.

If ordinary removal or `branch -d` refuses, stop and report why. Do not weaken the guard.

## Failure And Recovery Rules

- Before the merge commit exists, an integration attempt may use `git merge --abort` only because the preflight required a clean integration worktree. Report the abort.
- After a merge commit exists, never erase it with reset or history rewriting. A rollback requires an explicitly authorized revert or a new corrective commit.
- If the integration branch advances during an attempt, preserve any completed committed checkpoint, refresh the inventory, and integrate the newer tip in a separate step.
- If a feature ref advances concurrently, do not claim the old snapshot represents the worktree's current result. Re-plan from the new tip.
- Do not use `git clean`, `reset --hard`, `checkout --`, `worktree remove --force`, `branch -D`, or raw force-push in this workflow.

## Report

Return a local-PR ledger containing:

- repository and integration worktree paths;
- integration branch and before/after OIDs;
- every selected worktree path, branch, recorded tip, classification, dependency position, and changed scope;
- candidate and combined-tree checks actually run, with pass/fail/skip status;
- merge commits created, branches skipped as already integrated, and conflicts resolved or blocked;
- post-merge mode and exact sync/removal/deletion outcomes;
- remote operations, normally `none`;
- remaining dirty, diverged, blocked, or unselected worktrees.
