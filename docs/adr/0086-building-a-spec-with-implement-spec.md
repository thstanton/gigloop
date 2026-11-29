# ADR-0086 — Building a spec with `/implement-spec`; the fleet is retired

## Status
Accepted (2026-11-29). Decided via a grilling session. **Amends ADR-0025** (its 2026-06-01 "no sibling branches" amendment is narrowed to what it actually guards against) and **supersedes ADR-0030 §4** (session-scoped increments). Retires the fleet conventions (`docs/agents/fleet.md`, the `fleet-claim` skill, `claimability.sh`); what survives is in `docs/agents/building.md`.

## Context
The fleet ran parallel work as several human-dispatched interactive sessions, one issue each. They coordinated through GitHub labels (`in-progress` claims) and module-level **Surfaces** declared on each issue, which `claimability.sh` parsed to keep concurrent sessions disjoint. In practice:

- **The overlap check was unreliable.** It parsed free-text Surfaces: #904 made every claim report BLOCKED, and #720 missed a real overlap.
- **Every claim carried ceremony:** a branch rename, a label swap, a claim comment and a worktree bootstrap.
- **The human was the coordinator**, dispatching and watching N terminals, which was the cost the fleet set out to remove.

`/implement-spec` (a global skill, also available to OpenCode) runs parallel work *inside one session*:

- An orchestrator reads a spec's ticket graph and builds the **frontier**: the tickets whose blockers are all closed.
- Each frontier ticket gets a fresh implementer subagent in its own worktree.
- A merger folds each finished ticket into an **integration branch**, and the result is one PR.

The ticket graph's blocking links do the fleet's disjointness job, and continuous merging does its rebase-pass job.

Sub-issues also had a tracking problem. A sub-issue only closed when the parent's PR merged, so built work sat open, still labelled `ready-for-agent` and indistinguishable from unstarted work. On 2026-11-29, four of #1053's eight sub-issues had been built while its progress bar read 0/8. The graph was also recorded three times: native sub-issues, a hand-ticked task list in the parent with `Blocked by` text, and a `## Blocked by` section in each child. GitHub's native blocking links went unused.

## Decision

### 1. A feature is built with `/implement-spec`
A non-trivial feature is a **spec** (the parent issue, written via `/to-spec`) with **tickets** (its sub-issues, via `/to-tickets`), built by `/implement-spec` in Claude Code or OpenCode. Tickets and rules stay tool- and model-neutral; nothing in a ticket assumes Claude.

### 2. A ticket is done when it merges into the integration branch
The merger **closes** the ticket at that point, with a comment naming the merge commit. The parent closes when its PR merges to `main`, and is the only "not shipped yet" signal. Open means not built; the parent's progress bar is accurate.
*Accepted cost:* a closed ticket no longer guarantees its work is in `main`. If a PR is abandoned, its tickets are reopened.

### 3. Labels answer two different questions
- **A ticket's label says who builds it:** `ready-for-agent` or `ready-for-human`. `/implement-spec` builds only `ready-for-agent` tickets. When a `ready-for-human` ticket reaches the frontier, the orchestrator reports it and its dependants wait until the human closes it.
- **A parent's label says whether the spec is ready to build:** `needs-triage`, `escalate-to-grill`, or `ready-for-agent`. It never gets `ready-for-human` merely because one of its tickets has it.

*Rejected:* triage labels on the parent only. One human ticket would mark the whole spec `ready-for-human`, which is misleading.

`in-progress` is retired; the spec's draft PR shows that it's being built.

### 4. Native links are the only record of the ticket graph
- **Parent/child:** native sub-issues.
- **Ordering:** native "blocked by" links.
- **The parent's body** holds the spec, with no task list.
- **A ticket's body** has no `## Blocked by` section.

GitHub then shows the frontier by itself: closing a ticket clears the blocked badge on its dependants.

### 5. Work that must wait for a later release is never a sub-issue
The second half of an expand/contract schema change can't merge into the same integration branch as the first half, so it's a **standalone issue** with a native "blocked by <parent>" link.
- **The condition is stated in the body.** "Blocked by" only means merged; the body says "after the release carrying #N is on prod".
- **The label tracks the release.** It stays `ready-for-human` until the human confirms that release is out, then becomes `ready-for-agent`.

### 6. Branch and commit shape
- **The integration branch** keeps the `feature/<parent>-<slug>` naming. It's the only pushed branch and the only PR.
- **Ticket branches** live only in implementer worktrees. Each merges into the integration branch as **one merge commit naming the ticket**, so the integration branch's merge commits read one line per ticket.
- **Commit messages** no longer need `Closes #N`, since the merger closes tickets. The PR description closes the parent.

This replaces "one commit per issue". It also narrows **ADR-0025's "no sibling branches" amendment**, whose real hazard was dependent branches each being **squash-merged into `main`**. Ticket branches never reach `main`; only the integration branch is squash-merged, so that hazard can't arise. Splitting a too-large feature into sequential specs still follows ADR-0025.

### 7. The session-stop rule is dropped
ADR-0030 §4 (stop at every commit boundary, at most one or two sub-issues a session) was scaffolding for an earlier stage of working with agents. The human now judges context health directly, and fresh per-ticket subagents keep long contexts out of the build anyway.

One fact replaces it: a `/implement-spec` run can be **stopped and rerun** on the parent at any point. Its state lives in GitHub (which tickets are closed and open, and the links between them) and in git (the integration branch).

### 8. The fleet is retired; `docs/agents/building.md` keeps what still applies
**Deleted:** the claim protocol, Surfaces, `claimability.sh`, the WIP cap and the `fleet-claim` skill.
- With one PR per spec, the human controls review load by deciding when to start a spec.
- Running two specs at once is two sessions each running `/implement-spec`; the human judges overlap when opening them.

**Kept, in `building.md`:**
- the schema lock, reworded: schema tickets are chained within a spec, and at most one open PR touches `prisma/schema` across specs
- worktree bootstrap
- the merge window, with an agent (never the human) bringing a stale integration branch up to date
- the attention protocol
- stewardship
- batch triage

### 9. Issue authoring defers to `/to-spec` + `/to-tickets`
Those skills own slicing, sizing and ticket shape. `docs/agents/issue-authoring.md` keeps only the requirements specific to this repo:
- name the components a UI ticket should reuse
- make the e2e journey decision (ADR-0048)
- escalate schema, lifecycle and cross-feature issues to a grill, not batch triage

**Two old requirements are dropped:**
- **Per-ticket model annotations.** Some tickets are built in OpenCode on other models.
- **The story-first STOP review.** Design questions are now settled in prototypes before tickets are written. A component still ships with its story in the same ticket.
