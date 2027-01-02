# Backlog

Source of truth for the autonomous development cycle. Items are ordered by
priority; each is scoped to one development cycle (one PR). The nightly agent
takes the **topmost unchecked item**, runs the full cycle (design → plan →
TDD implementation → verification), and opens a PR referencing the item.
Items are checked off when their PR merges.

Rules for items:
- One PR of work or less. If an item turns out bigger, split it and re-list.
- Each item states acceptance criteria the PR must demonstrate (with tests).
- New discoveries (bugs, cleanups) get appended with a priority judgment,
  not silently fixed inside unrelated PRs.
- Completed items move to `docs/BACKLOG-ARCHIVE.md` (with their "Done" notes)
  so this file stays short enough to read in full every run.

## Items
**The engagement redesign has shipped.** All 13 items of that queue merged as
#60–#72 and are archived in `docs/BACKLOG-ARCHIVE.md` under "Cycle 4", together
with the live-site defects the shipped UI exposed once real data ran through it
(#73–#91). The visual spec those items were built against is still the
reference for anything that touches those screens:
<https://claude.ai/code/artifact/e5aeaaf9-6c4d-428f-938e-ca02f66a208f>

What remains here, in priority order: defects and design debt found by
reviewing the signed-in experience of the shipped UI, then growth work, then
infrastructure carried over from the previous queue. Take the topmost unchecked
item as always — the review findings come first because they are the shipped
product misbehaving, not new capability.

Two standing constraints for every item below:
- Match the existing design tokens in `client/src/index.css` (`--primary-color`
  `#6200ea`, `--secondary-color` `#03dac6`, `--background-color` `#f5f5f5`, 8px
  card radius, `0 2px 10px rgba(0, 0, 0, 0.1)` shadow, the `body` font stack).
  Extend that vocabulary — do not introduce new brand colours or fonts.
- Every interactive control ships at 44×44 CSS px minimum (WCAG 2.5.5), and
  every new page/component gets the raw-CSS-source assertion used in
  `client/src/__tests__/mobileTouchTargets.test.js`.

- [x] **The `security` CI job is red again — root `npm audit` now reports 18
  vulnerabilities (4 moderate, 6 high, 8 critical), unrelated to any code
  change.** Done in #132: resolved 15 of the 18 root findings and all 4
  client findings, via plain `npm audit fix` for everything resolvable
  within existing declared ranges, plus two deliberate major-version
  bumps checked against this repo's actual call sites first —
  `nodemailer` 9.x → 11.4.1 (`server/utils/sendEmail.js` only uses its
  stable `createTransport`/`sendMail` core API, never exercised under
  `NODE_ENV=test` either way) and `mongodb-memory-server` 10.x → 12.1.0
  (devDependency/test-only; `jest.setup.js`'s `create`/`getUri`/`stop`
  calls confirmed unchanged before applying). Client's `react-router`
  bump pulled in a new ESM-only transitive dep, `@remix-run/route-pattern`,
  added to the existing Jest `transformIgnorePatterns` whitelist.
  **Not fully resolved**: 3 root findings remain, deliberately left rather
  than forced — `glob`'s own code bugs plus its nested
  `minimatch`/`brace-expansion`, entirely inside Jest's internal
  test-discovery tooling (never reachable by production traffic). Fixing
  them needs an override outside `glob@10.5.0`'s own declared `minimatch`
  range, unverifiable in any sandbox that can't run the full server suite
  with coverage — see #132 for the detail. `security` may therefore still
  show red on root's side until that's picked up separately; client's
  contribution to the job is clean (0 vulnerabilities).

- [x] **Root `npm audit` still reports 3 findings, all inside Jest's own
  internal `glob` dependency (test-discovery tooling, never reachable by
  production traffic).** Done in #135: added `overrides.glob: "^15.0.14"`
  (the lowest glob release clearing all three advisories — AbortSignal
  bypass, `includeChildMatches` leak, `childrenIgnored()` bypass), which
  pulls in an already-patched `minimatch` (`^11.0.26`) and `brace-expansion`
  (`^5.1.6`) for free, no separate nested override needed for glob's own
  tree. That surfaced a real regression along the way: the old generic
  `"minimatch": { "brace-expansion": "^2.0.2" }` override stopped being the
  one npm applied to nodemon's own, unrelated `minimatch@3.1.5` once glob's
  minimatch jumped from 9.x to 11.x — npm started forcing the top-level
  `brace-expansion@5.x` override onto it instead, which is a **breaking**
  change for that old minimatch (brace-expansion 5.x's export is a
  named-export module, no longer a callable function, and minimatch@3.1.5
  calls it directly as one). Rescoped the override to the exact version key
  `"minimatch@3.1.5"` so only nodemon's copy is pinned to a patched,
  still-callable 2.x release (`^2.1.7`).
  **Not fully verified per the original acceptance**: `npm run
  test:coverage` before/after still couldn't be run in the sandbox that did
  this work — same `mongodb-memory-server`/`fastdl.mongodb.org`
  network-block as #124/#126/#128/#130/#132. Verified instead via
  `npx jest --listTests` (identical 40-suite discovery before/after),
  `npx jest --coverage --passWithNoTests` (coverage reporter's glob code
  path runs clean), and an isolated check that nodemon's resolved
  brace-expansion is still callable; root `npm audit` (full and
  `--omit=dev`) → 0 vulnerabilities. Regression coverage in
  `server/__tests__/rootAuditOverrides.test.js`, itself unrun here for the
  same DB-network reason — lean on CI for the full-suite confirmation.

### Logged-in experience: review findings

From a review of the signed-in experience (logged in as an admin account)
on the live site at desktop and 375px with Playwright — navigation, the
post-detail layout, and the accept-answer flow. Bug first, then design.

The first two batches of findings shipped as #93-#100 and #105-#108 and are
archived under "Cycle 5" and "Cycle 6". A **third** sweep on 2026-09-06, run
locally logged in as `admin@example.com`, found the navbar, dashboard
headings, and admin/mobile overflow all still fixed (no regression) and two
new items below. The deployed site stays unreachable from the agent sandbox
(its egress policy 403s the Netlify host), so everything here was measured
locally.

Three post-level bugs also found in this sweep - upvote/lock/pin clobbering
the post's populated user/category fields, lock and pin 404ing because their
routes were never mounted, and all four (plus upvote/downvote) 400ing on
posts with legacy oversized tags - were fixed directly rather than filed
here; see the commit fixing them for the detail. They are the reason lock and
pin never appeared broken to any test: `PostDetail.test.js` and
`PostDetailActionRow.test.js` mock `axios` entirely, so a route that was
never wired into Express, or a response that silently dropped populated
fields, was never exercised end to end.

Running the stack locally is possible but not obvious — the Docker daemon is
not started in the sandbox, Docker Hub's blob CDN is 403 so `mongo:6.0` must be
pulled from `mirror.gcr.io/library/mongo:6.0` and retagged, and
`mongodb-memory-server` cannot fetch its binary. Once up, `npm run seed` creates
`admin@example.com` / `password123`. Worth capturing as a project run-skill.

One caveat for anyone reviewing screenshots from that rig: the Font Awesome CDN
is blocked too, so every `<i class="fas fa-*">` icon renders blank locally.
Icon-only controls therefore look like unlabelled coloured squares in local
screenshots — that is the sandbox, not the product.

- [x] **The post view's tag chips and action controls have no `gap` —
  wrapped tag rows touch, and the tag block sits flush on the action row.**
  Done in #122: `.post-tags` got a real `gap` and bottom margin, and
  `.comment-actions` got a `gap` (its old spacing depended on a
  `.comment-action` rule that no rendered element actually carried - removed
  as dead CSS). Regression coverage in
  `client/src/__tests__/tagActionGaps.test.js`, same raw-CSS-source pattern
  as `mobileTouchTargets.test.js`.
  Filed once before (2026-09-02) and lost when that work's branch was
  rebased before a PR was opened for it — re-verified live 2026-09-06,
  still present, unchanged. Three separate spacings, all zero, at both
  1280px and 375px:
  1. `.post-tags` (`client/src/App.css:367`) is `display: flex; flex-wrap:
     wrap` with **no `gap`**. Its horizontal spacing comes entirely from the
     legacy `.badge { margin-right: 0.5rem }` in `client/src/index.css`
     (still applied — `TagChip`'s follow-toggle button keeps the `badge
     badge-primary` classes alongside `tag-chip-btn`, per
     `client/src/components/common/TagChip.js:53`), which does nothing
     between *rows*. Measured on a post with 8 tags: 2 rows, same-row gaps
     of 8px each (the margin), **row gap 0px** — the two rows touch and read
     as one solid purple block.
  2. `.post-tags` has no bottom margin, so the measured vertical gap from
     the tag block to `.post-actions` is **0px**.
  3. `.comment-actions` (`App.css:830`) is `display: flex` with no `gap`;
     spacing relies on `.comment-action { margin-right: 1rem }`, which the
     `<button>` children do not carry — two of its buttons measure **0px**
     apart.
  This affects `PostItem`'s feed/list cards too, not only the thread page —
  `PostItem.js:279` renders tags through the same `.post-tags` class, so any
  card whose tags wrap to two lines has the identical touching rows.
  Scope: `client/src/App.css`, client-only, no markup or route changes
  needed. Put a real `gap` on each of these flex containers (`.post-actions`
  already does this correctly with `gap: 0.75rem` — follow it), give
  `.post-tags` a row gap and a bottom margin, and stop relying on
  `.badge`'s `margin-right` for spacing inside a flex row — it does not
  survive wrapping, `gap` does.
  Acceptance: a raw-CSS assertion that `.post-tags`, `.comment-actions` and
  the feed card's tag row each declare a non-zero `gap` and do not depend on
  `.badge`'s `margin-right` for separation; a jsdom/rendered check on a post
  with enough tags to wrap asserts a non-zero vertical gap between tag rows
  and between the tag block and `.post-actions`; existing `PostDetail` and
  `PostItem` tests updated.

- [x] **`moveThread` (move a post to a different category) has no UI and is
  dead code end to end.** Done in #123: added a "Move to category" item to
  the post-detail overflow menu (moderator/admin only, gated on the
  existing `moveThread` permission), backed by a new `MoveThreadModal`
  (`client/src/components/posts/MoveThreadModal.js`) that fetches
  `/api/categories`, excludes the post's current category from the picker,
  and calls the existing `PUT /api/posts/:id/move` endpoint on submit. The
  move endpoint's response carries a raw unpopulated `category` id (same
  class of issue as the upvote/lock/pin fix above), so the modal hands its
  caller the already-fetched, populated category object to merge in,
  following the merge-not-replace pattern used by
  `handleLockThread`/`handlePinThread`. Regression coverage in
  `client/src/components/posts/__tests__/MoveThreadModal.test.js` (the
  modal in isolation) and `client/src/pages/__tests__/PostDetailActionRow.test.js`
  (menu visibility per role, and the end-to-end move keeping the author
  link intact).

### Growth: adoption and engagement

Net-new features, not part of the engagement redesign above or the
carried-over queue below. They target two gaps the redesign did not
touch: the app has almost no organic discoverability (the SPA serves an
empty shell — no prerender, no per-page metadata, no sitemap), and
nothing reaches a member when they are not on the site (no email at all;
the notification bell only works in an open tab). Ordered by priority.
Do the review-found data bugs above (the `title`/`content` mismatch, the
empty `feed=unanswered`) before the two SEO items — indexing broken
content is worse than not indexing it. The last item
(reputation/leaderboard) is deliberately parked until the forum has
enough traffic for it to work.

- [x] **Wire the crawler-prerender pass into the deploy pipeline.** Done in
  #131 (human-requested, not the autonomous cycle — it's a
  `.github/workflows/` edit): added `npx playwright install chromium`
  (+ `install-deps`) and an `npm run prerender` step, pointed at the same
  `secrets.RENDER_API_URL` already used for the client build, to the
  `deploy` job right before the Netlify publish step. `continue-on-error:
  true` on top of the script's own internal "degrade, don't throw"
  handling for a briefly-unreachable API. Not verified end-to-end against
  the live site from this sandbox (no access to the deployed Render API or
  Netlify) — relying on `tests/e2e/prerender.test.ts` and
  `server/__tests__/tooling/prerender.test.js`'s existing coverage of the
  script itself, plus CI's own run of the `deploy` job on merge. The
  post-merge live-site check this item's acceptance called for
  (`curl` with a non-JS user agent, or the sitemap's post URLs, showing
  real post content in the raw HTML) is still outstanding and worth a
  follow-up check once this merges and deploys.

- [x] **"Related questions" on the post thread.** Done in #124: a new
  `GET /api/posts/:id/related` endpoint ranks other posts by tag overlap
  (weighted) and title/content similarity (the same escaped-regex approach
  `searchPosts` uses, built from the source post's own title — `searchPosts`
  itself has no tag-aware or scored "relevance" to reuse beyond that regex
  strategy, so this is net-new ranking logic, not a thin wrapper).
  `PostDetail.js` fetches it in a `useEffect` keyed only on the post `id`
  (never on `post`/`comments`, which get new object/array references on
  every vote or new comment) and renders a "Related questions" list below
  the tags, capped at 5, with a plain-text empty state. Regression coverage
  in `server/__tests__/integration/posts.test.js` (`describe('Related
  Posts', ...)`, 6 cases) and `client/src/pages/__tests__/PostDetail.test.js`
  (distinct links excluding the current post, empty state, no re-fetch on
  an in-page upvote), plus a `mobileTouchTargets.test.js` entry for the new
  `.related-questions-item a` 44px link. The server suite could not be run
  in the sandbox that implemented this (`mongodb-memory-server` can't reach
  its binary host there, and the Docker daemon isn't running either) — see
  #124 for the caveat and lean on CI to confirm it.

- [x] **Draft autosave for the composer.** Done in #126: added a
  shared `useDraftAutosave(key, value, { isEmpty })` hook
  (`client/src/hooks/useDraftAutosave.js`) that debounces (800ms) writing
  `value` to `localStorage` under `key`, surfaces any previously-saved,
  non-empty draft as `restoredDraft` on mount, and exposes `clearDraft` for
  a discard action or a successful submit; every `localStorage` call is
  wrapped in try/catch so a storage-disabled browser silently gets no
  autosave instead of a thrown error. Wired into the two primary composers:
  `CreatePost.js` (`draft:create-post`, saving `{ title, content }`) and
  `PostDetail.js`'s top-level comment form (`` draft:post:${id}:comment ``,
  saving the comment text). Both show a "Draft restored — Discard" banner
  (`.alert.alert-info` + an existing `.btn.btn-sm`, already unconditionally
  44px per the existing touch-target rule, so no new CSS was needed) when a
  draft is restored.
  Not covered by this slice - same pattern, smaller composers, split out
  to keep this PR to one slice: `PostDetail.js`'s reply-to-comment form
  (`replyText`/`replyingTo`) and `PostItem.js`'s inline feed-card answer
  composer (`draftText`). Filed as a new item below.
  Acceptance: `client/src/hooks/__tests__/useDraftAutosave.test.js` (9
  cases: no draft on mount, debounced save, no save while empty, restore,
  ignoring an empty stored draft, discard clearing storage, clearing after
  a simulated submit, and both `getItem`/`setItem` throwing degrading to a
  no-op) plus `CreatePost.draftAutosave.test.js` and
  `PostDetail.draftAutosave.test.js` (4 cases each: debounced save,
  restore-on-mount populating the field, discard clearing the field and
  storage, successful submit clearing the key). Full client suite (74
  suites / 421 tests) and lint run clean locally - see PR #126 for
  the actual output.

- [x] **Extend draft autosave to the reply-to-comment and feed-card
  quick-answer composers.** Done in #127: `PostDetail.js`'s reply form
  now autosaves `replyText` under `` draft:post:${id}:reply:${parentId} ``
  (a single shared field, since only one reply box is open at a time) and
  `PostItem.js`'s inline feed-card composer autosaves `draftText` under
  `` draft:post:${_id}:quick-answer `` (a distinct key from `PostDetail`'s
  own top-level `` draft:post:${id}:comment `` key, kept separate rather
  than shared since they are different component instances). Both reuse
  `useDraftAutosave` as-is, following the shipped pattern: a "Draft
  restored — Discard" banner inside the composer, the draft cleared on
  discard or a successful submit, and left intact in storage when the
  composer is merely closed/cancelled (so reopening it - the reply form
  for the same comment, or the feed card's composer - restores it).
  Regression coverage in
  `client/src/pages/__tests__/PostDetail.replyDraftAutosave.test.js` (5
  cases, including that two comments' reply drafts are kept in separate
  storage keys) and
  `client/src/components/posts/__tests__/PostItem.draftAutosave.test.js`
  (4 cases). Full client suite (76 suites / 431 tests) and lint run clean
  locally - see PR #127 for the actual output; the server suite is
  unaffected by this client-only change and was not run.

- [x] **RSS / Atom feeds.** Done in #128: added `GET /api/feed.xml`
  (sitewide) and `GET /api/categories/:id/feed.xml`, each a hand-built
  Atom document (following `server/src/routes/sitemap.ts`'s existing
  precedent for XML responses built from the plain-JS models, rather than
  pulling in a new dependency) of the 20 most recent posts — title,
  author name, a Markdown-stripped summary (`server/src/utils/feedSummary.ts`,
  a small server-only equivalent of the client's DOM-dependent
  `markdownToPlainText`), permalink, and `<published>`/`<updated>`
  timestamps, sorted `-createdAt` to match `feed=recent`'s own anonymous
  default order (`server/middleware/advancedResults.js`). The category
  feed 404s for both an unknown and a malformed id (a `CastError` flows
  through the existing global error handler, same as `getCategory`).
  Both routes are owned by one new file, `server/src/routes/feed.ts`,
  mounted at `/api` — despite categories' own CRUD living in plain JS
  (`routes/categories.js`), the two-segment `/:id/feed.xml` path never
  collides with that router's own routes (`/:id`, `/:categoryId/posts`),
  which fall through to the next matching middleware when nothing inside
  them matches. `client/src/components/common/Seo.js` gained a `feedUrl`
  prop rendering the `<link rel="alternate" type="application/atom+xml">`
  tag; `Home.js` and `CategoryPosts.js` pass their respective feed URLs.
  Regression coverage in `server/__tests__/integration/feed.test.js` (7
  cases: empty feed, ordering/content, order parity with `feed=recent`,
  the 20-post cap, category scoping, and both 404 cases) plus
  `Seo.test.js`/`Home.test.js`/`CategoryPosts.test.js` additions for the
  alternate link. Full client suite (76 suites / 434 tests) and lint ran
  clean locally. The server suite could not be run in this sandbox —
  same known constraint as #124/#126 (`mongodb-memory-server` can't reach
  its binary host, and the Docker daemon won't start either); `npm run
  build` in `server/` compiled cleanly and the compiled `server/dist/`
  output is committed alongside the source. See #128 for the caveat and
  lean on CI to confirm the server suite.

- [ ] **Reputation, badges, and a leaderboard. (Parked — not yet.)** A
  Q&A community's contribution incentive: points for upvotes received and
  accepted answers, a small fixed badge set (first answer, first accepted
  answer, N upvotes, …), a reputation number on profiles and post/answer
  author rows, and a `/leaderboard`. The vote and accept mechanics it
  builds on already exist (#65, #67). **Deliberately not queued yet** —
  on a forum with ~30 posts and few active members a leaderboard is
  hollow and can discourage newcomers; revisit once the SEO and email
  items above have grown daily actives enough that a ranking means
  something. When picked up: a denormalised `reputation` on `User`
  maintained in the vote/accept controllers, a backfill script following
  `scripts/cleanup-post-tags.js`'s dry-run-by-default pattern, and
  Statsig gating so it can ship as an experiment.
  Acceptance (when unparked): unit tests for the points formula,
  integration tests that each rep-changing event (upvote, retraction,
  accept, un-accept) moves the author's stored `reputation` and that a
  fetch reflects it, a backfill test reconciling deliberately-wrong
  values against seeded data, badge-award idempotency, and the
  leaderboard endpoint's ordering and pagination.

### Carried over from the previous queue

Not part of the redesign. The three CI items below all required editing
`.github/workflows/`, which the autonomous cycle cannot do under the current
ground rules — they waited for a human-driven change, which landed in #131 as
one PR covering all three plus the prerender item above (also a
`.github/workflows/` edit), since they touch the same file.

- [x] **Run the client unit tests in CI — they have never run there.**
  Done in #131 (human-requested): added `- name: Run client unit tests` /
  `run: cd client && npm test` to `build-and-test`, alongside the existing
  server step. Also gated `cd client && npm run lint` in the same PR — the
  pre-existing baseline (`testing-library/no-node-access`, 4 errors, in
  `Navbar.test.js`) was fixed first in its own commit (switched
  `.closest('form')`/`document.querySelectorAll` to Testing Library
  queries), so the lint step lands green (4 unrelated warnings remain,
  don't fail it). Verified locally: 76 suites / 434 tests pass, lint exits
  0; did not additionally demonstrate a deliberately-failing test (the
  local run already proves the step executes and gates on exit code).

- [x] **Drop the vestigial `CI=false` from the two `npm run build`
  invocations in `.github/workflows/node.js.yml`.** Done in #131
  (human-requested): removed from `build-and-test`'s build step and the
  `deploy` job's client build step. Both still build clean locally
  (`vite build`, `tsc`).

- [x] **CI still pins Node 18.x, which is past upstream LTS
  (end-of-life 2025-04-30).** Done in #131 (human-requested): bumped both
  the `build-and-test` matrix and the `deploy` job's `setup-node` step.
  Went straight to 24.x rather than the 20.x/22.x this item originally
  named — by the time this was picked up, Node 20 had itself reached EOL
  (2026-04-30) and Node 22 was ~3 months from its own (2027-04-30), so
  24.x (maintenance LTS, EOL 2028-04-30) is the first line with real
  remaining runway. Jest 30 (`engines.node`: `^18.14.0 || ^20.0.0 ||
  ^22.0.0 || >=24.0.0`) and Vite 6 (`^18.0.0 || ^20.0.0 || >=22.0.0`) both
  explicitly support 24.x, so this does not force the Vite/plugin-react
  major bump flagged elsewhere in this file — those stay pinned.
  Client/server builds verified clean locally on the closest available
  runtime (Node 22); the actual 24.x CI run itself is what confirms the
  full suite + Playwright green, per #131.

- [x] **The `security` CI job is red on `main` right now — root `npm audit`
  fails on a moderate `qs` advisory.** Already fixed, checkbox just never
  updated: PR #102 (merged 2026-09-02) added `"qs": "^6.16.0"` to the root
  `overrides` block and regenerated `package-lock.json`, exactly the fix
  this item called for. PR #103, in flight around the same time, ported
  the identical override into its own branch independently (its commit
  message cites #102 as already carrying the fix) so it wasn't blocked
  waiting on #102 to merge first — either way, `main` has carried the fix
  since 2026-09-02 and this item was simply never checked off.
  Re-verified 2026-09-08 on `main` at `c275ce7`: root `npm audit` → 0
  vulnerabilities, `cd client && npm audit --omit=dev` → 0 vulnerabilities,
  `package-lock.json` resolves `qs` to `6.16.0` at the top level, and the
  `security` job on `main`'s latest CI run
  (https://github.com/MinalM/Forum/actions/runs/34173981817/job/101899631516)
  is green. Per the original acceptance criteria's ask to check whether the
  override is still needed: no — `body-parser@2.3.0` still declares
  `qs: ^6.15.2` and `superagent@10.2.3` still declares `qs: ^6.11.2`,
  neither has bumped its own floor past the vulnerable `6.15.3`, so the
  override remains load-bearing.

- [x] **`server/.env.production` is committed to the repo with live
  secrets — stop tracking it going forward.** Split into two items (this
  one plus the rotation item below) because the original scope mixed a
  plain repo-hygiene fix with an action only a human with Render/Atlas
  access can take. Done in #130: `.gitignore` gained a `server/.env.production`
  entry (the pre-existing `.env` line only matched the literal name, not
  this one), the file was `git rm --cached` and deleted from the working
  tree, and `server/.env.production.example` was added (mirroring the
  existing root `.env.example` pattern) documenting every var
  `server/src/server.ts` reads in production — `MONGO_URI`, `JWT_SECRET`,
  `JWT_EXPIRE`, `JWT_COOKIE_EXPIRE`, `PORT`, `NODE_ENV`, `CORS_ORIGIN`,
  `SESSION_SECRET`, plus the commented-out OTEL vars — with placeholder
  values only. Confirmed via `dotenv.config()` in `server/src/server.ts`
  (no explicit path, no `NODE_ENV`-based filename) that the app never
  actually loaded `.env.production` at runtime, so removing it has no
  runtime effect; `scripts/switch-mongo.js`'s `npm run mongo:atlas`
  already guards its read with `fs.existsSync` and degrades to a clear
  "no MONGO_URI found" message instead of crashing when the file is
  absent, which is now the expected fresh-clone state. Regression
  coverage in `server/__tests__/envProductionSecrets.test.js` (3 cases:
  the file is gitignored, it no longer exists in the working tree, and
  the example file documents the same keys without any of the leaked
  values). The server suite could not be run in the sandbox that did this
  work — same `mongodb-memory-server` binary-download constraint noted on
  #124/#126/#128 — so this suite is unverified beyond manual assertion
  checks outside Jest; lean on CI to confirm it.
  This slice does **not** address the leak itself: the credentials this
  file exposed are still valid and still sit in git history. See the item
  below.

- [ ] **Rotate the Atlas/JWT/session secrets leaked via the
  now-untracked `server/.env.production`, and decide on a history
  scrub.** Remaining half of the item above, after #130 split off the
  repo-hygiene slice. The credentials that file exposed — a MongoDB Atlas
  connection string with password, `JWT_SECRET`, `SESSION_SECRET` — have
  been in the repo's git history since PR #65 and are still live; removing
  the file from the working tree (done in #130) does not invalidate them
  or scrub the history that still contains them.
  Needs a human: rotate the Atlas password, `JWT_SECRET`, and
  `SESSION_SECRET` in Render's actual environment config (Render reads its
  own dashboard env vars, not this file — confirmed while doing #130 that
  `server/src/server.ts` never loaded `.env.production` at runtime, so
  rotating here is purely about Render's config and Atlas's own user
  management), then decide whether the exposed commits need scrubbing
  (e.g. a filtered history rewrite), given this is a private repo that's
  already been cloned into at least this sandbox. Deliberately not
  attempted autonomously: rotating live production credentials needs a
  human with Render/Atlas access, and rewriting git history is exactly the
  kind of destructive, hard-to-reverse operation these autonomous-cycle
  ground rules keep off-limits without a human driving.
  Acceptance: the Atlas/JWT/session secrets that were in
  `server/.env.production` are rotated in Render and Atlas; a decision is
  made and, if scrubbing is chosen, executed on whether the exposed
  history needs rewriting.

- [x] **`server/`'s own `npm audit` reports 64 findings (2 low, 40
  moderate, 15 high, 7 critical) against its own `package.json`/lockfile —
  separate from the root-level audit items above and never addressed by
  any of them.** Partially done in #136: a plain `npm audit fix` (no
  `--force`) resolved 27 of the 64 findings within `server/`'s existing
  declared ranges — no code changes, dependency bumps only. On top of
  that, one deliberate major-version bump — `nodemailer` 9.x → 11.4.1,
  the same package and target version already proven safe for the
  identical reason at the root level in #132 — checked against this
  package's own call site: `server/utils/sendEmail.js` is the only place
  it's used, it only touches the stable `createTransport`/`sendMail` core
  API, and that module is mocked out entirely (`jest.mock('../../utils/sendEmail', ...)`)
  in every test that would otherwise exercise it
  (`auth.test.js`, `digestMailer.test.js`, `sendWeeklyDigest.test.js`), so
  the bump has no test-visible surface and no known behavioural risk here
  despite being semver-major upstream. That clears a dozen high-severity
  advisories: SMTP `servername` cache reuse across transports, several
  ReDoS/backtracking DoS paths in its addressparser, and recipient-parsing
  bugs that could misroute mail. Regression coverage in
  `server/__tests__/serverAuditNodemailerFix.test.js` (declared/resolved
  version floor, plus a guard that `createTransport`/`sendMail` are still
  present on the resolved module).
  **Not fully resolved — 36 findings remain** (29 moderate, 4 high, 3
  critical), all behind major-version bumps of direct dependencies that
  were deliberately left for a follow-up rather than rushed into this PR;
  see the new item below for the detail and why each was deferred. The
  dev-vs-prod triage and a `server`-scoped `--omit=dev` CI step (mirroring
  #133's root pattern) are also still open — not attempted here since
  every one of `server/`'s own `dependencies` (as opposed to root's, which
  are mostly build/test tooling) is itself production-reachable, so a
  `--omit=dev` split looked unlikely to meaningfully shrink what the
  `security` job has to cover; worth a second look once the item below
  lands and the remaining count is known.
  The server suite could not be run in this sandbox to verify — same
  `mongodb-memory-server`/`fastdl.mongodb.org` network-block noted on
  #124/#126/#128/#130/#132/#135 (every suite hits it, even an isolated new
  one with no DB interaction of its own, because `jest.setup.js`'s
  `beforeAll` starts `MongoMemoryServer` unconditionally for every test
  file via `setupFilesAfterEach`). Verified instead via: `npx jest
  --config server/jest.config.js --listTests` (all 42 suites still
  discovered, nothing broken at the module-resolution level by the
  version bump), `cd server && npm run build` (clean `tsc` compile —
  `nodemailer` has no TypeScript call site, only the plain-JS
  `utils/sendEmail.js`), and the new test file's assertions run directly
  under plain `node` (outside Jest, to sidestep the Mongo block) to
  confirm they pass against the actual resolved `node_modules/nodemailer`.
  Lean on CI for the full Jest confirmation.

- [x] **36 `server/` `npm audit` findings remain after #136, all behind
  major-version bumps of direct dependencies, deliberately deferred rather
  than rushed into one PR.** Three clusters; split into their own items below
  so each can land as its own PR per the project's one-item-per-PR norm.
  All three landed: connect-mongo in #137, OpenTelemetry in #138, mongoose
  in #139 — `cd server && npm audit` is 0 findings as of #139.

- [x] **Cluster 2: `connect-mongo` `^5.1.0` → `6.0.0` (1 critical, plus the
  `mongodb` critical finding nested under it).** Done in #137: bumped
  `connect-mongo` to `6.0.0` and added an explicit `mongodb` dependency
  (`^7.10.1`, past every known advisory) to satisfy its new peer
  requirement (`peerDependencies: { mongodb: ">=5.0.0" }`), which
  `server/package.json` didn't declare before. The call site —
  `src/server.ts`'s single `MongoStore.create({ mongoUrl, collectionName,
  ttl })` — is unaffected; those three options are stable across
  connect-mongo's 5.x/6.x majors. `npm ls` confirms `connect-mongo` now
  resolves its own `mongodb@7.10.1` deduped against the new top-level
  dependency, with no peer warnings.
  **Does not** touch mongoose's own nested `mongodb` copy
  (`node_modules/mongoose/node_modules/mongodb`, resolved at `6.20.0`,
  itself still inside the advisory range) — fixing that needs mongoose's
  own major bump, cluster 3 below, left for its own PR as planned.
  `cd server && npm audit` confirms `connect-mongo` itself is now clean
  (35 findings remain, down from 36 — the `mongodb` finding itself stays
  open only because of the mongoose-nested copy).
  Regression coverage in `server/__tests__/serverAuditConnectMongoFix.test.js`
  (declared/resolved version floors for both packages, plus a guard that
  `MongoStore.create` is still present on the resolved module). The server
  suite could not be run in the sandbox that did this work — same
  `mongodb-memory-server`/`fastdl.mongodb.org` network-block noted on every
  prior audit item (#124/#126/#128/#130/#132/#135/#136); reproduced it
  again here on this unrelated, pre-existing `health.test.js` too, to
  confirm it's the sandbox and not this change. Verified instead via:
  `npx jest --config server/jest.config.js --listTests` (all 43 suites
  including the new one still discovered), `cd server && npm run build`
  (clean `tsc` compile), `npm ls connect-mongo mongodb mongoose` (expected
  tree, no peer warnings), and the new test file's assertions run directly
  under plain `node` (outside Jest, to sidestep the Mongo block) against
  the actual resolved `node_modules`. Lean on CI for the full Jest
  confirmation. A cloud-environment change to allow `fastdl.mongodb.org`
  was proposed to fix this recurring blocker properly but needs a human to
  approve it (none was present on this autonomous run) — worth accepting
  next time it's offered, or adding from environment settings directly, so
  future cycles stop hitting this.

- [x] **Cluster 1: OpenTelemetry (the bulk of the 36 — 1 high + most of the
  29 moderate findings).** Done in #138: bumped the two direct deps -
  `@opentelemetry/auto-instrumentations-node` `^0.67.2` → `^0.85.0` and
  `@opentelemetry/sdk-node` `^0.208.0` → `^0.303.0` - which forced a
  compatible matrix for the rest: `api` → `^1.10.0`, `core`/`resources`/
  `sdk-metrics` → `^3.2.0`, `instrumentation` → `^0.303.0`,
  `instrumentation-winston` → `^0.72.0`, both `exporter-*-otlp-http`
  packages → `^0.303.0`. `sdk-node@0.303.0` no longer depends on
  `@opentelemetry/sdk-trace-node` (folded internally into a new
  `@opentelemetry/sdk-trace`); that package was never imported directly
  in `src/` - only a top-level override - so it was dropped from
  `package.json` rather than forced into an incompatible peer range
  (`sdk-trace-node@2.x` requires `api <1.10.0`). `tsc` caught one real
  breaking change - `NodeSDKConfiguration` renamed `metricReader`
  (singular) to `metricReaders` (array) - fixed in
  `server/src/instrumentation/otel.ts`. Every other API the call sites
  (`instrumentation/otel.ts`, `metrics.ts`, `routes/otel-diagnostics.ts`)
  use is unchanged across these majors. Clears all 33 OTel findings;
  `cd server && npm audit` now shows only the pre-existing mongoose/
  mongodb critical findings (cluster 3, separate item below).
  Regression coverage in `server/__tests__/serverAuditOtelFix.test.js`
  (package.json/package-lock.json version assertions plus a call-site
  API-shape guard, same pattern as `serverAuditConnectMongoFix.test.js`).
  **Not verified against a live OTLP collector** - the SDK is never
  started under `NODE_ENV=test` (no suite spins up real tracing) - this
  is a dependency/version-resolution fix with no test-visible
  behavioural surface. The Jest suite itself could not be run in this
  sandbox - same `mongodb-memory-server`/`fastdl.mongodb.org`
  network-block noted on every prior audit item
  (#124/#126/#128/#130/#132/#135/#136/#137); reproduced on `health.test.js`,
  a file this PR doesn't touch, to confirm it's the sandbox and not a
  regression. Verified instead via `npx jest --listTests` (all 43 suites
  discovered), `cd server && npm run build` (clean `tsc` compile),
  `npm ls @opentelemetry/api` (no peer warnings), and the new test's
  assertions run directly under plain `node` against the actual resolved
  `node_modules`/`package-lock.json`. Lean on CI for the full Jest
  confirmation and on staging/production traces to confirm live export
  still works.

- [x] **Cluster 3: `mongoose` `^8.11.0` → `9.14.2` (the other critical —
  its own bundled `mongodb` driver, separate from connect-mongo's copy
  fixed in #137).** Done in #139: bumped `mongoose` to `9.14.2`, which
  declares `mongodb: ~7.10` and dedupes against the same patched top-level
  copy connect-mongo already pulled in (`npm ls mongodb` shows one copy,
  `7.10.1`, no nested `node_modules/mongoose/node_modules/mongodb`
  surviving) — clears both the mongoose and the remaining mongoose-nested
  `mongodb` audit findings; `cd server && npm audit` is now 0 findings.
  The major bump breaks all five `Schema.pre(...)` hooks in
  `server/models/{User,Post,Category}.js`: mongoose 9 removes the
  callback-style `next` parameter from pre middleware entirely, so every
  hook still declared as `function(next) { ...; next(); }` either throws
  `next is not a function` or leaves kareem waiting on a callback that's
  never invoked, hanging every `save()`/`deleteOne()`/`findOneAndDelete()`
  on these models. Fixed by dropping the `next` parameter and its calls,
  letting each hook signal completion via its own return/resolution
  instead (the `User.js` password hook's `if (!isModified) next();` with no
  `return` afterwards was itself a pre-existing latent bug, relying on a
  next-wins-the-race quirk of the old callback-style execution to avoid
  double-hashing — now a real, correct early `return`).
  **Actually verified against a real mongod, not just version/lockfile
  checks** — the recurring `mongodb-memory-server`/`fastdl.mongodb.org`
  sandbox block noted on every prior audit item
  (#124/#126/#128/#130/#132/#135/#136/#137/#138) turns out to have a
  workaround: the sandbox's Docker daemon isn't started by default but
  *can* be (`sudo dockerd &`), and `mirror.gcr.io/library/mongo:<tag>` pulls
  fine even though `fastdl.mongodb.org` and Docker Hub's own blob CDN
  don't; copying `/usr/bin/mongod` out of that pulled image and pointing
  `MONGOMS_SYSTEM_BINARY` at it lets `mongodb-memory-server` skip its own
  (blocked) download entirely. Confirmed both a baseline (mongoose 8, full
  44 suites/459 tests green) and the post-fix state (46 suites/467 tests
  green, +1 new model suite) against real `mongod` 6.0 and 7.0 binaries
  pulled this way. See the new item below for write-up/reuse.
  That real run surfaced two further breaks needed for anything to connect
  at all under the new `mongodb@7.10.1`, neither part of the `Schema.pre()`
  migration itself:
  1. `jest.setup.js`'s initial connect passed `useNewUrlParser`/
     `useUnifiedTopology` — no-ops since driver v4, now rejected outright
     with a `MongoParseError` instead of the old silent-ignore. Dropped
     both.
  2. Every *fresh* handshake (that same initial connect, and
     `health.test.js`'s deliberate close-then-reconnect) resolves its OS
     metadata via `await import('os')` inside the driver's
     `runtime_adapters.js` — a dynamic import that never settles inside
     Jest's sandboxed module system, so the handshake sends empty metadata
     and mongod rejects it ("Missing required sub-document 'driver' in the
     client metadata document"). The driver exposes `runtimeAdapters.os`
     on connect options precisely to skip that import; passing a
     pre-resolved `os` module at both call sites fixes it. Confirmed this
     is Jest-sandbox-only (a plain Node script connects fine with no such
     option), so `src/server.ts`'s own `mongoose.connect` is untouched.
  Added `server/__tests__/models/Category.test.js` (there was previously
  no dedicated Category model test — nothing exercised its slug hook
  directly) and
  `server/__tests__/serverAuditMongooseUpgradeFix.test.js` (version/lockfile
  guards plus a static check that no model's `pre()` hook still declares
  the removed `next` parameter), alongside the `jest.setup.js` and
  `health.test.js` fixes above. Full server suite: 46 suites / 467 tests,
  all green, run against real `mongod` per the above — this item is the
  first in this audit lineage able to say that rather than leaning on CI.
  `cd server && npm run build` (`tsc`) is clean; `server/dist/` is
  unchanged since no `src/` call site needed a change.

- [ ] **Capture the `mongod`-via-Docker sandbox workaround (found doing
  #139) as a reusable run-skill, so future cycles stop opening PRs unable
  to run the server suite at all.** Every `npm test`/audit item since
  #124 has logged some variant of "couldn't run the server suite here,
  `mongodb-memory-server` can't reach `fastdl.mongodb.org`, leaning on CI."
  #139 found an actual workaround in the same sandbox class: the Docker
  daemon isn't started by default but starts fine (`sudo dockerd &`), and
  while Docker Hub's own blob CDN 403s, `mirror.gcr.io/library/mongo:<tag>`
  pulls cleanly; copying `/usr/bin/mongod` out of that pulled image and
  pointing the `MONGOMS_SYSTEM_BINARY` env var at the extracted binary
  lets `mongodb-memory-server` skip its own blocked download and run the
  real suite end-to-end (confirmed on both `mongo:6.0` and `mongo:7.0`).
  Low priority — it's a sandbox/tooling convenience, not a product change —
  but cheap and worth writing down once rather than re-discovering every
  few cycles.
  Acceptance: a short project doc or run-skill (alongside the existing
  "running the stack locally" note above) spelling out the `dockerd` /
  `mirror.gcr.io` pull / `docker cp` / `MONGOMS_SYSTEM_BINARY` steps, plus
  a one-line mention in `CLAUDE.md`'s testing section pointing at it.
