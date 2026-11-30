# Building — how a spec becomes a merged PR

A non-trivial feature is a **spec** (a parent issue) with **tickets** (its native sub-issues), built by `/implement-spec` in Claude Code or OpenCode. The orchestrator works the **frontier** (open tickets whose blockers are all closed), runs a fresh implementer per ticket in its own worktree, and merges each finished ticket into the spec's **integration branch**. The result is one PR. The decisions and their reasons are in **ADR-0086**; this doc is the working detail.

Issue shape (labels, links, follow-ups) is in `issue-authoring.md` and `triage-labels.md`. The GitHub mechanics are in `issue-tracker.md`.

## Running a spec

- **Integration branch:** `feature/<parent>-<slug>` from `main`. It's the only pushed branch and the only PR. Open the draft PR after the first ticket merges, with `Closes #<parent>`.
- **Ticket branches** live only in the implementer's worktree, under `.claude/worktrees/<name>`. Each merges into the integration branch as **one merge commit naming the ticket** (`Merge #1056: <title>`), so the integration branch's merge commits read one line per ticket.
- **Closing:** at that merge, the merger closes the ticket with a comment naming the merge commit. Tickets don't carry `Closes #N` in commit messages.
- **Only `ready-for-agent` tickets are built.** When a `ready-for-human` ticket reaches the frontier, the orchestrator reports it to the human, and its dependants wait until the human closes it.
- **Stopping is safe.** All state is on GitHub (which tickets are closed and open, the links between them) and in git (the integration branch). Rerunning `/implement-spec` on the parent picks up the remaining frontier.
- **Reach into another worktree by branch name, never by path.** The merger merges ticket branches from the shared repo, and the orchestrator never `cd`s or `git -C`s into an implementer's worktree (see CLAUDE.md → *Stay inside the working directory*).

**Two specs at once** means two sessions, each running `/implement-spec` in its own worktree. Whether they overlap is the human's call when opening them. The one hard constraint is the schema lock below.

## Schema lock

Two migrations made in parallel can both pass CI and still be wrong once sequenced. Ordering them is cheaper than any clever fix:

- **Within a spec:** tickets that touch `prisma/schema` are chained with "blocked by" links, never left on the frontier together.
- **Across specs:** at most one open PR touches `prisma/schema` at a time.

## Worktree bootstrap (once per new worktree, before building)

A fresh worktree needs its **own local install artefacts**. It does not inherit the main checkout's:

```bash
npm install        # installs into the worktree; npm's cache keeps repeat installs fast
npx prisma generate -w apps/api
```

This is a trap rather than an inconvenience, because **the unit test project passes without either step.** You discover the gap only when the Storybook suite runs, or when a Prisma type resolves stale.

The Storybook case is the non-obvious one. The failure looks like a missing `@storybook/addon-vitest` file at a `/@fs/Users/.../gigman/node_modules/...` path, *even when that exact file exists* in the main checkout. Vite's browser mode only serves `/@fs/` paths inside its allowed workspace root. A worktree lives at `.claude/worktrees/<name>`, so the main repo's `node_modules` sits **above** that root and is refused on principle, not for absence. Node's plain upward resolution would have found it; Vite's fs boundary won't. A worktree-local `npm install` puts the file inside the boundary and the suite goes green.

## Merge window

PRs are merged in **one sitting**, daily as the baseline cadence, not as they land.

- The human reviews and merges the batch in whatever order they like.
- When an integration branch falls behind `main` or conflicts with a merged PR, an **agent** brings it up to date before the next window. The human never resolves a conflict by hand.
- A PR that would go semantically stale (another PR changed its assumptions) is flagged during that update, not discovered on preprod.

## Attention protocol — front-load, then dark to the checkpoint

A run's demand on the human is concentrated at its **ends**:

- **Start:** the orchestrator presents its reading of the spec and the ticket graph, in one approval exchange.
- **Finish:** the PR is ready, with deviations from the spec summarised on it.

Between those, the run is autonomous apart from `ready-for-human` tickets. **A mid-build question is a defect in the spec.** When one genuinely can't be avoided, the answer is *written back onto the issue*, so the decision is durable and the gap is patched. It is never just spoken into the session. The only legitimate mid-build stops are:
- a `ready-for-human` ticket reaching the frontier
- a Hard Rule / CONTEXT.md contradiction (CLAUDE.md already mandates flagging those)
- a design fork that triage should have escalated

## Stewardship — leave it better, by capturing not detouring

This codebase will outlive any one run. You improve it by **capture, not detour** (ADR-0030: refactoring is its own deliberate work):

- **Within your ticket**, leave what you touched clean: good names, a story, tests, no lowered bar. This is the existing quality rules (CLAUDE.md → *No silent shortcuts*) applied with care.
- **Beyond it**, when you spot a bug, a refactor target, or any decay outside your scope, **file a `needs-triage` issue and keep building your ticket.** Fixing it now breaks the ticket's focus; dropping it isn't stewardship.

Filing to `needs-triage` needs **no permission**. It's the lowest-commitment state, and a human still triages it before any work happens. Guardrails:

- **`needs-triage` only.** A finding stays at `needs-triage` and waits for triage; nobody starts work on it.
- **Your scope stays put.** The finding is parked, and you keep building your ticket.
- **Dedup first.** Check open issues and `.out-of-scope/`, so you don't file a known or already-rejected thing.
- **Worth a glance.** File a real bug or a concrete refactor target with a reason, not every micro-nit; noise defeats the purpose.
- **Provenance.** Note it was surfaced while working #X, and prefix the body with `> *AI-filed while working #X.*`

## Batch triage

The generic `/triage` skill is the engine, untouched. The repo-side convention is:

1. **Fan out** the investigation: one sub-agent per `needs-triage` issue. Each returns a draft verdict (`ready-for-agent` / `needs-info` / `wontfix` / **`escalate-to-grill`**) and a draft agent brief. Each verdict is a label, including the escalate one (see `triage-labels.md`). Post the triage notes, so a grill starts from them rather than re-deriving them.
2. **Rapid-fire sitting:** the human approves or vetoes pre-baked verdicts, not raw issues.
3. **Auto-escalation is a bright line** (see `issue-authoring.md`): anything touching schema, a lifecycle/state machine, or cross-feature behaviour cannot be batch-approved to `ready-for-agent`. It goes to a full `/grill-with-docs`.
