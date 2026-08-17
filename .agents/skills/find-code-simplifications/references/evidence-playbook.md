# Simplification Evidence Playbook

Use this playbook for repository-wide or cross-package audits. Adapt commands to the target language and build system.

## Build A Repository Map

Start with repository-owned sources of truth:

```sh
pwd
rg --files -g 'AGENTS.md' -g 'CONTRIBUTING*' -g '*architecture*' -g '*testing*'
rg --files | sed -n '1,240p'
git status --short --branch
```

Identify:

- production source roots;
- tests, fixtures, snapshots, examples, generated files, and docs;
- package manifests and public export maps;
- runtime loaders, config files, registries, reflection, code generation, and wire schemas;
- release and compatibility policy;
- active design records that intentionally preserve parallel implementations.

Do not assume that directory names classify production status correctly. A test-looking example can be a shipped smoke entry, while a source-looking generator can affect only documentation.

## Search A Candidate Completely

Search more than the TypeScript, Python, Rust, or other source identifier:

```sh
rg -n 'ExactSymbol'
rg -n '\.methodName\s*\(|methodName\s*\('
rg -n 'wire_name|config-key|event/name|package-name'
rg -n 'import\(|require\(|register|resolve|load|plugin|handler' <likely-runtime-roots>
```

Also inspect:

- package-root and subpath exports;
- type-only versus runtime imports;
- string-based dispatch and configuration references;
- generated catalogs and schema projections;
- public SDK declarations and protocol documentation;
- git history for the motivation and later superseding change.

Useful history probes include:

```sh
git log --all -- <path>
git blame -L <start>,<end> <path>
git log -S'ExactSymbol' --all --oneline
git log -G'wire_name|config-key' --all --oneline
```

History explains intent but does not prove current reachability. Current code, configuration, generated outputs, and compatibility promises own the current result.

## Maintain An Evidence Ledger

For each candidate, record:

| Field | Required evidence |
|---|---|
| Candidate | Exact symbol, mechanism, field, package, or behavior |
| Production consumers | Paths and call sites, or searches showing none |
| Non-production consumers | Tests, docs, fixtures, snapshots, historical records |
| Ambiguous/dynamic consumers | Reflection, config, loaders, registries, external API |
| Current owner | Package, service, protocol, plugin, or decision record |
| Cost | Owned code, tests, docs, formats, lifecycle state, dependencies |
| Proposed deletion | Exact files, exports, fields, paths, or branches removed |
| Retained behavior | What remains observably unchanged |
| Capability lost | Strongest cost or future limitation |
| Counterevidence | Facts that weaken or reject the candidate |
| Validation | Checks that would fail on an incorrect simplification |

“No matches” is meaningful only after searching alternate spellings and dynamic access paths. Include the command scope or corpus definition so another engineer can reproduce the result.

## Trace Both Sides Of An Interface

For a method, hook, event, schema field, or config option:

1. Find the definition and every implementation.
2. Find direct callers and consumers.
3. Find adapters, generated clients, reflection, serialization, and dynamic dispatch.
4. Find tests and documentation that treat it as public.
5. Determine whether external consumers are supported even if absent from the repository.
6. Identify the failure, cancellation, timing, ownership, and disposal semantics the element carries.

An interface member with no in-repository caller can still be public compatibility surface. Classify that as a compatibility decision unless repository policy explicitly allows breaking it.

## Draw Lifecycle Ownership

For complex asynchronous candidates, make a compact ledger:

| State or mechanism | Owner | Created at | Settled or removed at | Distinct fact protected? |
|---|---|---|---|---|
| readiness promise | | | | |
| cancellation flag | | | | |
| active operation | | | | |
| disposer | | | | |
| rollback list | | | | |
| registry entry | | | | |

Collapse mechanisms only when they encode the same transition under the same owner. Similar names or close timing are not proof of duplication.

## Estimate Net Deletion

Count all owned surface that disappears:

- implementation;
- dedicated tests and fixtures;
- public types and exports;
- docs and examples;
- schemas, generated outputs, migrations, and compatibility code;
- build, publication, dependency, and CI configuration.

Subtract replacement glue, migration logic, new adapters, new tests, and new operational burden. A dependency replacement that deletes 200 lines but adds a 180-line semantic wrapper is weak even when the package itself is well maintained.

Use line counts only as a supporting estimate. Contract count, lifecycle states, public concepts, and failure modes are often more important than raw lines.

## Try To Reject The Candidate

Before reporting a strong proposal, actively search for:

- a production caller missed by the first query;
- a dynamic or external access path;
- a security or durability guarantee;
- a supported compatibility obligation;
- a design record preserving deliberate redundancy;
- a platform-specific implementation;
- a failure mode that requires apparently duplicate state;
- unrelated churn larger than the deleted surface.

If the candidate survives this pass, state the strongest counterargument in the proposal. If it does not, record it as rejected or as a feature decision rather than quietly dropping it from the audit.

## Validate An Implemented Simplification

After implementation:

1. Search every removed identifier, string key, package name, path, and wire value.
2. Inspect public exports and generated artifacts.
3. Run the narrowest tests that exercise retained behavior and removed reachability.
4. Run type checking, lint, documentation, build, packaging, compatibility, and hygiene gates required by the affected surface.
5. Re-read the diff for obsolete comments, tests that now prove nothing, and accidental unrelated changes.
6. Report the actual commands and results.
