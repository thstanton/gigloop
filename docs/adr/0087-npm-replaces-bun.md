# ADR-0087 — npm replaces Bun; one Node version (24) everywhere

## Status
Proposed (2026-11-30). Reverses the Package Discipline rule in `CLAUDE.md` ("use `bun add`, never `npm install`"). No earlier ADR chose Bun, so this supersedes no ADR. ADR-0026's references to `bun run` are historical; ADR-0030 has since replaced that workflow.

## Context
Bun has only ever been GigLoop's **package installer**:

- **No code needs it.** No source file uses a `Bun.*` API or a `bun:` import.
- **Scripts already run on Node.** The root `package.json` scripts call `npm run`. The git hooks deliberately use `npm run` because of Bun runtime compatibility gaps (`util.styleText`; see `scripts/hooks/prepush.sh`). Production runs on `node:22-alpine`.
- **What Bun does do:** `bun install --frozen-lockfile` in CI and in the deploy workflows, `bunx` to run CLIs (prisma, railway, vercel), and `bun add` / `bun run` in the docs.

Installing is the part that has gone wrong. During the 2026-11-30 dependency security pass (branch `claude/jolly-heisenberg-4p596t`):

1. **The lockfile's format depends on the Bun version.** CI pins Bun 1.1.3. A lockfile written by a current Bun (1.4) fails `bun install --frozen-lockfile` on 1.1.3 with "Outdated lockfile version". Every CI job, plus the preprod and release workflows, would have failed. The lockfile had to be regenerated with a downloaded 1.1.3 binary.
2. **The lockfile can't be reviewed.** `bun.lockb` is binary, so a PR shows "Bin 514920 → 523848 bytes" and nothing about what changed.
3. **Bun's commands fail silently in a workspace.** `bun update` inside a workspace folder rewrote the *root* lockfile to contain only that workspace's packages (a 10 KB lockfile). On Bun 1.1.3, `bun update` also left the vulnerable versions locked next to the patched ones.
4. **Production doesn't use the lockfile at all.** The API image builds with `apps/api` as its context (`apps/api/railway.json`, `apps/api/.dockerignore`) and runs `npm install` with no lockfile. Every Railway build resolves the newest version each `^` range allows, so prod runs code that CI never tested. A concrete case: `pdfmake` 0.3.15 pulls `fontkit` 3.0.0 (ES modules only, published 2026-11-11), which breaks 14 Jest suites. The next prod build would install it anyway. This is also a supply-chain risk: a malicious version published today reaches prod on the next deploy. And ADR-0044 calls the Dockerfile "deterministic", which it is not.

The Node version is also inconsistent: `.nvmrc` says 24, the production image runs 22, and CI has no Node setup step, so it uses whatever version the GitHub runner image ships.

## Decision

### 1. npm is the only package manager
- `package-lock.json` at the repo root, using npm workspaces (`apps/*`, `e2e`), which `package.json` already declares. `bun.lockb` is deleted.
- Add a package with `npm install <pkg> -w <workspace>`. Install in CI with `npm ci`. Run CLIs with `npx`.
- The Bun toolchain leaves CI entirely: no `oven-sh/setup-bun`, no Bun version pin.

### 2. The API image installs from the lockfile
- The Docker build context moves to the **repo root**, so the root lockfile is visible. `apps/api/Dockerfile` becomes a multi-stage build:
  1. **build:** `npm ci --workspace apps/api`, then `prisma generate` and `nest build`
  2. **prod-deps:** `npm ci --workspace apps/api --omit=dev`, from the same lockfile
  3. **runtime:** the production dependencies, the generated Prisma client (`node_modules/.prisma`, which belongs to no package and so is copied from the build stage), and `dist/`. It runs as the unprivileged `node` user.
- Dev tooling (jest, ts-jest, webpack, eslint, the Nest CLI) no longer ships in the production image. Measured on 2026-11-30: the image went from 2.31 GB to 883 MB.
- `@prisma/client` declares `prisma` and `typescript` as peer dependencies, so npm installs them in the production stage too. This is accepted: removing them would mean fighting npm's peer resolution for about 70 MB.
- `.dockerignore` moves to the repo root and excludes `apps/web` source and `e2e`.

### 3. `.nvmrc` is the single Node version
- CI sets up Node with `actions/setup-node` and `node-version-file: .nvmrc`.
- The Dockerfile's base image uses the same major version, and a CI step fails if the two disagree.
- **`.nvmrc` stays at 24, and production moves from 22 to 24 in this change.** Node 22 reaches end of life in April 2027. Node 24 is an LTS line supported until April 2028. Local development already follows `.nvmrc`, so 24 is the version the code is written and tested against day to day. Node 26 (the current Active LTS) is the next step, left for later.
- **Evidence:** on 2026-11-30, on Node 24.22.3, the full API suite (81 suites, 1,627 tests) and the web suite (213 files, 1,265 tests) passed, both apps built, and the compiled API module loaded.
- **Accepted cost:** this PR changes both the package manager and the runtime. If preprod misbehaves after merge, either could be the cause. A merge deploys to preprod only (ADR-0075), and prod waits for "Promote to prod", so preprod catches it before any user is affected. To isolate the cause, rebuild with `node:22` as the base image, a one-line change.

### 4. Out-of-repo steps (human, at merge)
- **Railway:** set the service's Root Directory to the repo root, and its config-as-code path to `apps/api/railway.json`. Prod and preprod share one service (see `docs/environments.md`), so make the change once, as the PR merges and before the next preprod deploy runs.
- **Vercel (both projects):** check that Install Command is not overridden to `bun install`. Vercel picks the package manager from the lockfile, so removing `bun.lockb` switches it to npm.

## Consequences
- **Good:** the lockfile is reviewable text. CI, local and prod install the same versions. Only one tool needs a version pin. Railway and Vercel use their default npm paths. The production image is smaller and contains no test tooling.
- **Cost:** a cold `npm ci` is slower than `bun install` (tens of seconds against roughly 10 s). The CI `node_modules` cache, now keyed on `package-lock.json`, absorbs most of that.
- **One-off risk:** `package-lock.json` is resolved fresh, within the existing ranges, because npm cannot import `bun.lockb`. Transitive versions can move. The full test and build run on the PR is the check.
- **npm hoists differently from Bun.** In the first npm lockfile, `@radix-ui/react-switch` (declared in the *root* `package.json`) and the root's duplicate Storybook dev dependencies pulled a React peer. npm resolves the root first, so React 19 went to the root, while web's React 18 sat in `apps/web/node_modules`. Every web dependency hoisted to the root then loaded the other React: 187 of 213 web test files failed with "Invalid hook call". The fix: a dependency belongs in the workspace that imports it, so the switch moved to `apps/web` and the root Storybook copies were dropped. A CI lint step now fails if the lockfile holds more than one `react` or `react-dom`.
- **Cutover risk:** the Railway Root Directory change and the PR merge must happen together. If the PR merges first, the next deploy builds with the old context and the new Dockerfile can't find the root lockfile. If the setting changes first, the old Dockerfile can't find `prisma/` or `src/`. Either way the build fails and Railway keeps serving the previous deployment, so this is a failed deploy, not an outage.
- **Rules and docs updated in the same change:** `CLAUDE.md` Package Discipline, `README.md`, the hook comments, `docs/environments.md` and the `bun run …` mentions in code comments.

## Rejected alternatives
- **Keep Bun, but upgrade CI's pin to match local.** That fixes the format clash once. It leaves the binary lockfile and the per-version format coupling in place, and the Docker image would still need Bun installed just to read the lockfile.
- **A separate `apps/api/package-lock.json`, keeping `apps/api` as the build context.** No Railway change is needed, but it adds a second lockfile, resolved independently of the first, plus a CI job to keep it in sync. That trades one drift problem for another.
- **Bun as the runtime too.** Production is Node, and the hooks already moved off `bun run` because of compatibility gaps. Nothing would be gained.
