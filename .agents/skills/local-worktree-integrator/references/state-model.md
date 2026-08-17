# Local Worktree Integration State Model

This runbook replaces remote pull-request and stack metadata with facts Git can prove locally.

## Authorities

| Question | Authority |
|---|---|
| Which worktrees exist? | `git worktree list --porcelain` |
| Which branch does a worktree hold? | `git -C <path> symbolic-ref --short HEAD` |
| What exact result is under review? | Recorded branch-tip object ID |
| Is the worktree clean? | `git -C <path> status --porcelain=v2 --branch` |
| Is a result integrated? | `git merge-base --is-ancestor <tip> <integration-tip>` |
| Does one local PR depend on another? | Commit ancestry plus semantic changed-scope inspection |
| Are checks complete? | Actual repository-owned command results on the recorded tree |
| Can a reusable branch sync safely? | Its current tip is an ancestor of integration and `merge --ff-only` succeeds |
| Can a worktree retire? | Explicit request, clean state, no operation in progress, and full containment |

Branch names, directory names, commit messages, and an agent's report are discovery hints, not state authorities.

## States

```text
discovered
  -> blocked       dirty | detached | wrong repo | operation in progress | ref moved
  -> equal         branch tip == integration tip
  -> integrated    branch tip is an ancestor of integration tip
  -> ahead         integration tip is an ancestor of branch tip
  -> diverged      neither tip is an ancestor of the other

ahead | diverged
  -> reviewed
  -> candidate-validated
  -> merge-pending
      -> blocked   conflict or combined check needs a decision
      -> merged    merge commit created after combined checks

merged | integrated
  -> kept
  -> synced        reusable worktree fast-forwarded to integration
  -> retired       explicit worktree removal and safe branch deletion
```

## Local Stack Ordering

Given selected tips A and B:

- if A is an ancestor of B, integrate A before B;
- if B is an ancestor of A, integrate B before A;
- if neither contains the other, ancestry provides no order.

After integrating a lower layer, recompute every remaining branch against the new integration tip. A higher layer's effective local-PR diff should shrink to only its unique commits. If it becomes fully contained, skip its merge and report why.

Overlapping paths without ancestry can indicate parallel edits, not dependency. Review shared APIs, schemas, migrations, lockfiles, generated artifacts, and behavior before choosing an order.

## Transaction Boundary

The clean integration worktree plus `merge --no-ff --no-commit` forms the pre-commit transaction:

1. Git prepares the combined tree.
2. The agent resolves supported conflicts.
3. Required combined checks run.
4. The candidate ref and integration first parent are revalidated.
5. Only then is the merge commit created.

Before step 5, a failed attempt can return to the clean starting point with `git merge --abort`. After step 5, the commit is durable local history; correction uses new history rather than reset.

## Periodic Reuse Cycle

For a long-lived worktree:

```text
sync to master
  -> implement and commit a bounded change
  -> local-PR review
  -> candidate checks
  -> staged merge and combined checks on master
  -> merge commit
  -> prove feature tip is contained
  -> fast-forward feature worktree to new master
  -> next cycle
```

Fast-forward synchronization is safe only while no new commits or dirty files appeared in the worktree after integration. A concurrent new cycle blocks sync until the new result is reviewed separately.

## Cleanup Is Separate From Integration

Integration proves commits are reachable from the target branch. Cleanup changes the developer's local workspace and naming state, so it is a separate permission:

- `keep` preserves the feature tip and worktree;
- `sync` preserves the worktree but advances its branch to the integration tip;
- `retire` removes the worktree and then safely deletes the merged branch.

Never infer `retire` from “merge,” “land,” “integrate,” or “clean up code.” Require an explicit request to remove the worktree or delete the branch.
