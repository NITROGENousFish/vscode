# Simplification Proposal Template

Use the target repository's established ADR, RFC, issue, or design-note format when one exists. Otherwise copy and adapt this template.

```markdown
# Simplification: <action-oriented title>

Status: proposed

## Problem

Name the current API, mechanism, duplicated state, package, or compatibility path. Explain its concrete maintenance cost.

## Evidence

### Production consumers

List exact paths and call sites, or define the searched production corpus and show that no caller exists.

### Non-production consumers

List tests, fixtures, snapshots, docs, examples, and historical decision records.

### Ambiguous or external consumers

Cover dynamic loading, reflection, configuration, generated clients, wire protocols, and compatibility obligations.

### Counterevidence

State the strongest facts that argue for keeping the current design.

## Proposal

State exactly what will be removed, folded, demoted, replaced, or rehomed. Include public exports, tests, docs, schemas, fixtures, generated files, configuration, formats, and migrations.

## Retained behavior

Describe the user-, model-, protocol-, and operator-visible behavior that remains.

## What we give up

Name the lost capability, compatibility, extension point, operational property, or future option.

## Alternatives considered

Record genuine alternatives and why they lose, including keeping the current design.

## Acceptance criteria

- Removed identifiers and wire/config names are absent from the intended corpus.
- Retained behavior passes its focused tests.
- Public docs, exports, schemas, generated outputs, and examples match the simplified implementation.
- Required repository gates pass.

## Risks and reintroduction conditions

Cover compatibility, security, lifecycle, durability, performance, migration, external consumers, and the evidence that would justify bringing the capability back.
```
