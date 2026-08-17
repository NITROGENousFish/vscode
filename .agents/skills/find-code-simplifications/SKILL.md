---
name: find-code-simplifications
description: Use when auditing a codebase for evidence-backed simplifications, dead or duplicated APIs, speculative abstractions, redundant lifecycle state, test-only public surface, obsolete compatibility paths, or hand-rolled infrastructure that a maintained dependency can replace. Also use to turn findings into scoped proposals or to implement an explicitly selected simplification.
---

# Find Code Simplifications

Find a small number of well-proven opportunities to remove, fold, demote, or replace existing code. Prefer net deletion and a smaller owned contract over cosmetic refactors. Treat tests and existing design records as evidence, not unquestionable authority.

Read [the evidence playbook](references/evidence-playbook.md) before starting a repository-wide audit. Use [the proposal template](references/proposal-template.md) when the target repository has no stronger ADR, RFC, or decision-record convention.

## Establish Repository Context

Before judging code:

1. Read every applicable `AGENTS.md`, contribution guide, architecture overview, testing policy, defensive-programming guide, ADR/RFC index, package boundary rule, and release or compatibility policy.
2. Inspect the repository layout, build system, package graph, generated-code boundaries, public entry points, runtime loaders, and shipped examples.
3. Identify deliberately duplicated implementations, supported backends, compatibility promises, security controls, and lifecycle machinery that existing decisions protect.
4. Determine whether the repository is released, pre-release, internal-only, or externally consumed. Do not infer permission to break compatibility from this Skill.

Local repository rules and user instructions override this generic workflow.

## Respect The Requested Authority

An audit or review request authorizes read-only inspection and a report. It does not authorize deleting code, editing files, opening or closing pull requests, committing, pushing, or changing external state.

When the user explicitly requests implementation, change only the selected candidate and its required tests, documentation, generated artifacts, and decision record. Do not silently implement every finding from a broad audit.

## Find Strong Candidates

A strong candidate removes real maintenance cost and has call-site or ownership evidence. Typical signals include:

- A public method, event, config option, result field, helper, export, package, or durable record has no production consumer.
- Tests and documentation are the only consumers of behavior that is not load-bearing.
- Two representations mirror the same fact, especially durable and transient state.
- Every implementation supports a method or hook that no consumer calls.
- A package exists only to hold test, demo, adapter, or support code and adds publication or dependency overhead.
- A feature or abstraction anticipates product generality with no current owner or reachable use case.
- An invariant, rollback path, cache, invalidation mechanism, compatibility shim, or special-case test protects an unused surface.
- Multiple sentinels, promises, flags, and callbacks represent the same lifecycle transition.
- Hand-rolled parsers, retry loops, framers, glob matchers, diff engines, or protocol helpers can be replaced by a maintained dependency or platform builtin with net deletion.
- A feature was added and later removed, but implementation residue, documentation, formats, or obsolete decision records remain.

Reject thin guesses. A typo, one unused local variable, a tool's raw unused-symbol report, or “this looks complex” without consumer evidence is not a durable simplification proposal.

## Survey Broadly

Start with the largest production-code and contract surfaces rather than stopping at the first unused symbol. Useful domains include:

- request, session, event, and state-machine lifecycles;
- public APIs, SDKs, protocols, schemas, serialization, and persistence;
- model, tool, prompt, registry, plugin, and adapter composition;
- subprocess, shell, filesystem, background work, cancellation, and teardown;
- packages, examples, scripts, generators, tests, fixtures, and documentation.

When the user requests broad coverage or many candidates, delegate independent domains to subagents if available. Require each subagent to return evidence in the same format. The primary agent must verify the strongest findings against the actual tree before reporting them.

## Prove Consumer Status

For every candidate, classify all matches:

- **Production:** shipped source, runtime configuration, loaders, plugin manifests, command entry points, examples used as product paths, generated runtime code, and external protocol surfaces.
- **Non-production:** tests, fixtures, snapshots, comments, documentation, historical decision records, and generated reports.
- **Ambiguous:** examples, scripts, reflection, dependency injection, dynamic imports, registries, config keys, templates, and string-addressed APIs. Inspect how they are reached before classifying them.

Search the exact symbol and its wire/config spelling, package export, method call forms, event name, schema key, and dynamic registration name. Read call sites rather than counting matches. Static unused-code tools help discover candidates but do not prove that reflection, configuration, external consumers, or generated code cannot reach them.

Record both confirming and disconfirming evidence. Downgrade or reject the candidate when a production caller exists, a current compatibility or security obligation owns it, or the proposed churn does not reduce the public surface or required behavior.

## Audit Ownership And Lifecycle

For each defensive copy, freeze, validation step, cache, callback capture, and rollback path, identify where the value originates, who owns it next, and whether it crosses a parser, configuration, queue, model/tool JSON, durable storage, worker, process, wire, trust, security, transaction, or lifecycle boundary.

For asynchronous code, map each sentinel, readiness promise, cancellation branch, disposer, registry entry, and state flag to an owner and transition. Several mechanisms may be safely collapsed only when they encode the same fact. Preserve independent machinery that protects publication rollback, callback containment, first-terminal-outcome arbitration, worker or process ownership, durable recovery, or disposal-to-quiescence.

## Evaluate Dependency Replacements

A dependency is a simplification only when it deletes owned implementation, dedicated tests, and documentation after accounting for remaining glue.

For each candidate dependency or platform builtin:

- name the exact owned behavior it replaces and the semantics it does not cover;
- check maintenance, adoption, release cadence, licensing, security posture, transitive footprint, and engine/runtime compatibility;
- prefer a platform builtin when the supported runtime floor provides a suitable implementation;
- preserve deliberately vendored, patched, or architecture-defining components unless new evidence defeats their recorded rationale;
- reject wrappers that merely relocate the same complexity.

Use current primary sources when package health, licensing, security, or platform behavior may have changed.

## Classify The Outcome

Place each investigated item into one of four buckets:

1. **Strong proposal:** meaningful net deletion, proven consumer status, explicit trade-off, bounded implementation scope, and observable acceptance criteria.
2. **Local cleanup:** small, safe, and actionable; implement only when authorized or leave the repository's preferred TODO/FIXME/issue marker.
3. **Feature or architecture decision:** a production consumer exists or behavior would materially change; present it as a product choice, not cleanup.
4. **Rejected:** evidence, current design rationale, compatibility, security, or net cost does not support removal.

Prefer a few strong proposals over a long list of low-confidence suggestions. Include rejected representative candidates so readers can see that the audit tested counterexamples rather than optimizing for finding count.

## Write A Decision-Ready Proposal

Follow the target repository's ADR, RFC, issue, or design-note convention. If none exists, use the local proposal template.

Every durable proposal must state:

- the exact current API or mechanism and its locations;
- production, non-production, and ambiguous consumer evidence;
- what will be removed, folded, demoted, or replaced;
- tests, docs, exports, schemas, snapshots, generated artifacts, formats, and migrations affected;
- the strongest reason to keep the current design and what capability the change gives up;
- acceptance criteria and the narrowest checks that would detect a regression;
- compatibility, security, lifecycle, performance, and reintroduction risks.

Do not preserve review history or reasoning transcripts in repository prose. Record current facts, the decision, alternatives, consequences, and stable rationale.

## Implement Only Selected Work

When implementation is requested:

1. Reconfirm the candidate against the current tree and working state.
2. Preserve unrelated user changes.
3. Remove the implementation and all obsolete tests, exports, docs, fixtures, schemas, generated records, and configuration together.
4. Update the owning decision record rather than creating a duplicate.
5. Search again for exact symbols, old wire/config names, paths, and documentation claims.
6. Run focused behavioral tests plus the target repository's required type, lint, build, documentation, compatibility, and hygiene checks that match the changed surface.
7. Report only commands actually run and distinguish passing, failing, skipped, and unavailable evidence.

## Report

For an audit, report:

- areas surveyed and intentionally excluded;
- strong proposals, local cleanups, feature decisions, and rejected candidates;
- evidence paths and relevant call sites for every strong proposal;
- expected net deletion and behavior change;
- open questions that require a product or compatibility decision;
- whether the working tree was modified.

For implementation, additionally report changed files, behavior removed or retained, checks run, and remaining risks.
