# Issue authoring (the planning gate)

How a feature becomes a spec and tickets *before any code is written*. This is the calm, human-in-the-loop moment where the judgement that is unreliable at coding time gets made once and made visible (ADR-0030, ADR-0086).

`/to-spec` and `/to-tickets` are generic, user-global skills. They own the process: vertical tracer-bullet slicing, sizing each ticket to one fresh context, and blocking edges. `/grill-with-docs` and `/prototype` settle design questions first. This document is only what their output must **also** meet in this repo. **When authoring issues here, produce issues that meet every requirement below, then get the human's approval before building.**

## When the gate applies

- **Non-trivial features** go through the gate: a spec and tickets, approved by the human, then `/implement-spec` (see `building.md`).
- **Trivial fixes** (one file, no new UI, no schema change) skip it and go straight to a `fix/` branch.

If unsure whether something is trivial, treat it as a feature and plan it.

When planning a non-trivial feature, consult `docs/north-star.md` (the Wave 2 / P2 direction) for **plumb-it-forward** opportunities. That means a cheap nullable field, a generic shape, or a preserved timestamp now that makes a future pillar materially easier later, without bending the current feature out of shape. The North Star is directional, not a constraint.

## Shape on GitHub

- **The spec is the parent issue.** Its body is the spec, with no task list of tickets.
- **Tickets are native sub-issues of the parent.** Their order is native **"blocked by"** links only; ticket bodies have no `## Blocked by` section. The recipes are in `issue-tracker.md`.
- **A ticket's label says who builds it:** `ready-for-agent` or `ready-for-human`. **The parent's label says whether the spec is ready to build:** `needs-triage` / `escalate-to-grill` / `ready-for-agent`. A parent never gets `ready-for-human` merely because one of its tickets has it. See `triage-labels.md`.
- **Tickets that touch `prisma/schema` are chained** with "blocked by" links, never left buildable at the same time (`building.md` → *Schema lock*).
- **Work that must wait for a later release is never a sub-issue.** The typical case is the second half of an expand/contract schema change. Such work is a standalone issue with a native "blocked by <parent>" link. Its body states the real condition: "after the release carrying #N is on prod". It stays `ready-for-human` until the human confirms that release is out.
- **Tickets stay tool- and model-neutral.** Any of them may be built in Claude Code or OpenCode, on any model.

## What every ticket must carry

### 1. Reuse-annotated (UI tickets)
Before writing the ticket, do the **component inventory pass**: read `apps/web/src/components/ui` and `components/common`, and Storybook. Name the components the ticket should use directly in its body, e.g. "empty state via `EmptyState`", "wrap in `Card`", "header via `PageHeader`". The reuse decision is made here, once, where the human can catch a missed component at planning time rather than in a diff. If a genuinely new shared component is needed, the ticket says so explicitly and flags it for approval (creating `components/common` or `components/ui` files requires approval; see CLAUDE.md). A new or changed component ships with its `.stories.tsx` in the same ticket.

### 2. Journey-annotated (does this ticket change a user journey?)
End-to-end coverage is **not** a per-ticket tier. It is the curated real-stack Playwright suite (**ADR-0048**). So at planning time, ask of each ticket: **does it change a money-path user journey?** That means booking lifecycle, contract signing via the portal, invoice issue → send → paid, contact management, or onboarding. If yes, the ticket records a deliberate decision on two independent questions:
- **A new/updated curated spec?** If the ticket alters a flow the suite covers (or should), name the spec to add or update as an explicit task. If it doesn't warrant one, say so: silence is not a decision.
- **A CLI walkthrough now?** For new-development breakage the suite doesn't yet guard (the ADR-0048 motivating case), the ticket may direct a one-off `npm run test:e2e -- --ui` walkthrough before merge. This is separate from adding to the permanent suite.

Most tickets touch no journey and record "no journey change."

## Auto-escalation (the bright line batch triage cannot cross)

Batch triage (`building.md`) may propose `ready-for-agent` verdicts for the human to rapid-fire approve, **except** for issues touching any of:

- `prisma/schema` / migrations,
- a lifecycle or state machine (booking status, invoice transitions, checklist evaluation),
- cross-feature behaviour (a change whose correctness depends on another feature's assumptions).

These **must** go through a full `/grill-with-docs` before they can be labelled `ready-for-agent`. The triage pass's job on such an issue is to say "escalate", not to resolve the design itself. This guards against the triage agent's structural bias to under-escalate: everything looks like a quick fix before you've thought hard.

## Checklist for the human to approve

Before building starts, the human should be able to see, in the issues:

- [ ] Tickets are native sub-issues with native "blocked by" links; no task list, no `## Blocked by` text
- [ ] Each ticket is labelled `ready-for-agent` or `ready-for-human`, and the parent says whether the spec is ready
- [ ] Schema-touching tickets are chained; release-gated follow-ups are standalone issues, not sub-issues
- [ ] UI tickets name the components to reuse
- [ ] Journey-touching tickets record the curated-spec / CLI-walkthrough decision (ADR-0048)
- [ ] Schema/lifecycle/cross-feature issues went through the grill, not batch triage
