# Fleet — concurrent interactive sessions

How several **interactive (HITL) Claude Code sessions** work the backlog simultaneously without treading on each other. This is not Ralph: the AFK loop (ADR-0040/0045) is on ice. But the fleet deliberately runs on the same substrate the loop used — **GitHub labels are the state machine; there is no side-channel coordination state** — so the conventions here transfer if the loop returns.

The human dispatches: they decide when to open a session and on what. Everything below exists so that dispatching, and running several sessions at once, costs the human almost no attention.

## The rules at a glance

| Rule | Value |
| --- | --- |
| Concurrency | Sessions run in parallel only on issues with **disjoint Surfaces** |
| Schema lock | At most **one** in-flight PR may touch `prisma/schema` / migrations |
| WIP cap | **5** unmerged implementation PRs — counted as distinct in-flight claim branches (one branch = one PR = one review desk-crossing), **advisory** (warn + confirm, not a hard block) |
| Claim token | `in-progress` label + assignee + branch/worktree comment |
| Merging | Batched **merge window** — daily, or on saturation, whichever comes first; only the human merges |
| Conflicts | **An agent rebases — never the human.** |
| Workspace | One git worktree per session, under `.claude/worktrees/<name>` (`claude --worktree`) — never a sibling `../gigman-*` directory, which sits outside the read boundary (CLAUDE.md → *Stay inside the working directory*) |

"Surfaces" are the modules an issue expects to touch, declared on the issue at planning time (see `issue-authoring.md` §8). Disjoint-by-construction parallelism is the whole trick: conflicts are prevented at planning, when attention is cheap, not resolved at merge, when it is scarce.

## Claim protocol (first act of every implementation session)

Before writing any code:

0. **Normalise the branch.** A session started via `claude --worktree` lands on a random `worktree-<name>` branch. Rename it to the naming convention (`fix/<issue>-<slug>` / `feat/…`, type from the issue's category label) *before* claiming, so the claim comment and eventual PR carry a convention-compliant branch.
1. **Read the in-flight set** — all open issues labelled `in-progress` — and their declared Surfaces.
2. **Verify claimability:** the target issue's Surfaces are disjoint from every in-flight claim; the WIP cap has a free slot; the schema lock is free if this issue touches schema. The cap is counted in **distinct in-flight claim branches** — one branch = one PR = one review desk-crossing — so several sub-issues claimed on the same branch (CLAUDE.md: *"one feature = one branch = one PR"*) consume **one** slot, not one each; a claim whose branch can't be recovered counts as one. Re-validate the declared Surfaces against the current codebase while you're at it — they were declared at planning time and may have staled.
3. **Claim:** swap `ready-for-agent` → `in-progress`, self-assign, and comment the branch and worktree being used.
4. A **surface overlap or a held schema lock is a hard stop** — do not start coding on an overlapping surface, and do not silently pick a different issue; stop and tell the human. A **WIP-cap hit is advisory**: it has no correctness consequence (it budgets the human's review attention, and the human is right there to be asked), so the precheck warns and still reports the issue claimable — surface the extra review-desk crossing and let the human confirm rather than treating it as a block.

The **`fleet-claim`** skill mechanises steps 0–3: it renames the branch, runs a claimability precheck (`.claude/skills/fleet-claim/scripts/claimability.sh` — prints the in-flight map, each issue's declared Surfaces, and a `CLAIMABLE`/`BLOCKED` verdict), posts the claim, then builds from the agent brief. A session dispatched with a bare issue reference invokes it automatically (see CLAUDE.md → *Dispatch shorthand*).

If mid-build work turns out to need a surface that wasn't declared, treat it exactly like step 4: stop, flag the overlap to the human, and record the widened surface on the issue.

**Stale claims:** an `in-progress` issue whose branch has gone quiet is visible by construction (label + branch comment). The human un-claims it (label back to `ready-for-agent`); nothing else needs cleanup.

## Worktree bootstrap (once per new worktree, before building)

A fresh worktree needs its **own local install artefacts** — it does not inherit the main checkout's:

```bash
bun install        # ~5s; bun hardlinks from cache, so the disk cost is small
npx prisma generate -w apps/api
```

This is a trap rather than an inconvenience, because **the unit test project passes without either step.** You discover the gap only when the Storybook suite runs, or when a Prisma type resolves stale.

The Storybook case is the non-obvious one, so it's worth recording the mechanism: the failure looks like a missing `@storybook/addon-vitest` file at a `/@fs/Users/.../gigman/node_modules/...` path — *even when that exact file exists* in the main checkout. Vite's browser mode only serves `/@fs/` paths inside its allowed workspace root. A fleet worktree lives at `.claude/worktrees/<name>`, so the main repo's `node_modules` sits **above** that root and is refused on principle, not for absence. Node's plain upward resolution would have found it; Vite's fs boundary won't. A worktree-local `bun install` puts the file inside the boundary and the suite goes green.

## Merge window (daily, or on saturation)

PRs are merged in **one sitting**, not as they land. Between windows, sessions keep filling free slots — nobody waits on a merge.

The window opens on **either** trigger, whichever comes first:

- **Daily**, as the baseline cadence.
- **On saturation** — the moment the WIP cap is reached, because at that point every slot is held by an unmerged PR and each further claim only piles more onto the same review sitting. The cap is advisory, so a session *can* still claim past it on the human's confirm — but that's the signal to open the window, not to keep stacking. Waiting for the daily slot would stall the fleet's review throughput. (This is not hypothetical: the fleet saturated on its first concurrent day, with the cap reached hours after the previous window.)

- The human reviews and merges the batch in whatever order they like.
- If a merge conflicts a sibling PR, an agent gets a **rebase pass** before the next window. The human never resolves a conflict by hand.
- A PR that would go semantically stale (a sibling changed its assumptions) is flagged during its rebase pass, not discovered on preprod.

## Attention protocol — front-load, then dark to the checkpoint

A session's demand on the human is concentrated at its **ends**:

- **Claim time:** the session presents its reading of the agent brief, the surface check, and its plan — one approval exchange.
- **Checkpoint time:** commit done, deviations from the brief summarised (and flagged on the PR, per existing convention).

Between those, the session runs autonomously. **A mid-build question is a defect in the brief.** When one genuinely can't be avoided, the answer is *written back onto the issue* — so the decision is durable and the brief's gap is patched — never just spoken into the session. The only legitimate mid-build stops are: a discovered surface overlap, a Hard Rule / CONTEXT.md contradiction (CLAUDE.md already mandates flagging those), or a design fork that triage should have escalated.

## Stewardship — leave it better, by capturing not detouring

This codebase will outlive any one session. A fleet session cares about its long-term health — but the fleet's discipline (surface-disjoint claims, one commit per issue, and ADR-0030's "refactoring is its own deliberate work") means you improve it by **capture, not detour**:

- **Within your claimed surface** — leave what you touched clean: good names, a story, tests, no lowered bar. This is just the existing quality rules (CLAUDE.md → *No silent shortcuts*) applied with care.
- **Beyond it** — when you spot a bug, a refactor target, or any decay outside your scope, **file a `needs-triage` issue and keep building your claimed issue.** Don't fix it now (that breaks surface discipline and your commit's focus); don't drop it (that isn't stewardship).

Filing to `needs-triage` needs **no permission** — it is the lowest-commitment state in the machine, and a human still triages it before any work happens. It is the *production* side of the same bucket that batch triage *consumes*. Guardrails:

- **`needs-triage` only.** Never self-promote a finding to `ready-for-agent`, and never start work on it.
- **Don't change your session's scope.** The finding is parked, not actioned — the session keeps building its claimed issue.
- **Dedup first.** Check open issues and `.out-of-scope/` — don't file a known or already-rejected thing (the same redundancy check triage runs).
- **Worth a glance.** A real bug or a concrete refactor target with a reason — not every micro-nit; noise defeats the purpose.
- **Provenance.** Note it was surfaced while working #X, and prefix the body with `> *AI-filed by a fleet session (working #X).*`

## Batch triage (feeding the fleet)

The pipeline starves without a stock of claimable issues, so triage runs in batches. The generic `/triage` skill is the engine, untouched; the repo-side convention is:

1. **Fan out** the investigation: one sub-agent per `needs-triage` issue, each returning a draft verdict (`ready-for-agent` / `needs-info` / `wontfix` / **`escalate-to-grill`**), a draft agent brief, and proposed Surfaces. Each verdict is a label — including the escalate one (see `triage-labels.md`); post the triage notes so the grill starts from them rather than re-deriving them.
2. **Rapid-fire sitting:** the human approves/vetoes pre-baked verdicts, not raw issues.
3. **Auto-escalation is a bright line** (see `issue-authoring.md`): anything touching schema, a lifecycle/state machine, or cross-feature behaviour cannot be batch-approved to `ready-for-agent` — it goes to a full `/grill-with-docs`.

## Why it's shaped this way

- **Self-claim over a dispatcher.** A dispatcher process holds a private model of what's running — exactly the drift disease ADR-0045 diagnosed in `ralph.sh`. Labels + assignees drift from nothing; any session (or the human, from a phone) can read the whole in-flight map from GitHub.
- **Declared surfaces over optimistic merging.** Optimistic concurrency surfaces conflicts at merge/preprod time, where the human's attention is the scarce resource. Surface declaration costs ~nothing at grilling (the files are already under discussion) and makes the parallel-safety decision mechanical. Proven in practice before it was named: #713/#714, #715/#716, #725/#726/#727 were all built concurrently as disjoint sets and merged cleanly in arbitrary order.
- **WIP cap 5, derived from review bandwidth, not agent capacity.** Every PR crosses the human's desk, so the cap budgets *review*, not parallelism — which is why it is denominated in **PRs, i.e. distinct in-flight claim branches, not `in-progress` issues.** A feature correctly sliced into N sub-issues on one branch is one PR and one desk-crossing; counting it as N would let good slicing deadlock the whole fleet until that feature merges, the opposite of what surface-disjoint parallelism is for. The precheck therefore de-duplicates the in-flight set by claim branch before comparing to the cap. It started at 3 (from pre-fleet manual batches) and was raised after the first saturated day: that batch was 3 PRs totalling 9 changed files, two of them isolated copy changes — plainly under-using a sitting. The number is a proxy, and a crude one, because review cost tracks PR *size* while the cap counts PR *count*; 5 is a recalibration of the proxy, not a new principle. Raise it again only on the same evidence — a sitting that finished with obvious headroom — and lower it the first time a batch doesn't get absorbed in one go. And because it protects attention rather than correctness, the cap is **advisory**: the precheck warns and still reports the issue claimable, leaving the call with the human — unlike surface overlap and the schema lock, which hard-block.
- **Expect surface exhaustion to bind before review bandwidth does.** Every additional in-flight claim must be disjoint from *all* the others, and most GigLoop work lands in `apps/web/src/features/*`. Well before the cap, the binding constraint becomes "is there a claimable issue whose Surfaces are still free?" — and its failure mode is a session stopping to ask, which spends the very attention the cap protects. If claims start bouncing on disjointness rather than on the cap, the fix is deeper triage stock across varied surfaces, not a higher number.
- **The schema lock.** Migration ordering under squash-merge is the one conflict class that is structurally nasty rather than textually trivial — two parallel migration folders can both pass CI and still be wrong when sequenced. One-at-a-time is cheaper than any clever fix.
- **No ADR.** This is workflow/ops, not architecture — nothing in the running system knows these rules exist. If the fleet model ever starts governing autonomous machinery again (Ralph revived), that's the moment it graduates to an ADR.
