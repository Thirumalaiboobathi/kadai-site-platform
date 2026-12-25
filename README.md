# Kadai Site

[![CI](https://github.com/Thirumalaiboobathi/kadai-site-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/Thirumalaiboobathi/kadai-site-platform/actions/workflows/ci.yml)

**A shop owner changes her website by chatting, in Tamil, Tanglish or English. She sees a preview before anything goes live, and one tap undoes it.**

Built for the AWS Builder Center *Amplify Your Ideas* hackathon (category: commercial potential).

## The problem

Selvi runs *Selvi Silks*, a saree shop in Madurai. Pongal is in two weeks and she wants a "15% off silk sarees till the 17th" banner on her website. Today that means phoning the nephew who built the site, waiting a few days, and hoping he does not break something. A website builder is no better: it is in English, full of menus, and one wrong tap can change the whole site. So her site shows last year's offer, and customers walk into the shop asking about prices.

Kadai Site lets her do it in her own words, from her phone:

> *"pongal offer banner podu, silk 20% off till 17th"*

She gets a preview link and a short card in English **and** Tamil saying exactly what will change. She taps **Approve** and it is live in about 20 seconds. If she does not like it, she taps **Undo**.

<!-- TODO: replace with the real recording. Plan: 390 px wide, ~25 s: send request, preview ready, Approve, Live, Undo. -->
> **Demo GIF:** `docs/demo.gif` (placeholder, recorded before submission)

## Live demo

| | URL |
|---|---|
| Owner dashboard (open this on a phone) | https://kadai-site-platform.amplify.app |
| The shop it edits (Selvi Silks) | https://kadai-site-demo-shop.amplify.app |
| How it works (for judges, no login needed) | https://kadai-site-platform.amplify.app/how-it-works |

**Click *Try the live demo* on the login page, no account needed.** It signs you in to Selvi's shared demo shop. Please try, for example: `Margazhi special offer podu, cotton sarees 25% off till 15th January`, then **Approve**, then **Undo**.

Things you should know when you try it:
- The demo shop is **shared and reset lazily**: the first request after 2 or more quiet hours puts it back to its starting content before doing anything else (only when it differs, and never while a change is open).
- A change that nobody approves or cancels **expires after 15 minutes**.
- Limits are per person: the shared demo login can send **20 requests a day** and **5 an hour from one network**; invited accounts can send 40 a day. Over a limit you get a short message in English and Tamil.
- The demo login is signed in on the server. Its password is an Amplify secret (`DEMO_PASSWORD`), never in the browser or this repository. Only a keyed hash of the network address is stored, on the demo account's rows only.
- On a phone, **Add to Home screen** installs the dashboard like an app (it is a PWA: manifest, icons and a small service worker that caches nothing, so data is never stale).
- Greetings like "hello" or "help" are answered with examples in English and Tamil and **never call the model**.

## How it works

```mermaid
flowchart LR
  Owner([Selvi on her phone]) -->|Tamil / Tanglish / English| Dash["Dashboard<br/>Next.js on Amplify Hosting"]
  Dash <-->|"sign-in and rows<br/>(row level security)"| DB[("Amplify Postgres<br/>+ Better Auth")]
  Dash -->|"SigV4 request to<br/>IAM-authenticated URL"| Agent["Agent Lambda<br/>Strands Agents"]
  Agent -->|converse| Nova[["Amazon Bedrock<br/>Nova Pro"]]
  Agent -->|"branch + pull request<br/>content/ and theme/ only"| Repo[("Shop repo<br/>GitHub")]
  Repo -->|pull request build| Preview["Amplify preview URL"]
  Dash -->|"Approve: squash merge<br/>(only the platform merges)"| Repo
  Repo -->|push to main| Prod["Shop on Amplify<br/>production"]
  Dash -->|"Undo: alias rollback<br/>+ revert pull request"| Prod
  Sched["EventBridge Scheduler<br/>every 3 days"] -->|"keep-alive ping"| Dash
```

1. **Request.** The owner writes a request. The dashboard calls the agent Lambda (SigV4 signed, no long-lived keys).
2. **Edit.** The agent (Strands Agents, Amazon Nova Pro) reads the shop's content files, writes the new version to a new branch and opens a pull request. It can only use five tools: `list_files`, `read_file`, `write_file`, `create_branch`, `open_change`.
3. **Preview.** Amplify builds the pull request. The dashboard finds the preview URL and shows a **change card**: a field-by-field list of what will change, in English and Tamil, computed from the real diff, not written by the model.
4. **Approve.** The dashboard squash-merges the pull request. Amplify deploys `main` to production. The dashboard shows *Live* once the new deployment is serving.
5. **Undo.** Step 1 moves Amplify's production alias back to the deployment that was live before (instant). Step 2 puts a revert on `main`, through a pull request, so the next deploy does not bring the change back. If step 2 fails, the owner sees a warning and a **Finish undo** button.

## Tamil is never improvised

Nova Pro understands Tamil, Tanglish and English well enough to extract *what* the owner wants, but its free-form Tamil sentences were sometimes garbled. So **no model-written Tamil is stored or shown**:

- The intent step returns structured fields only (action, target, offer, product, hours, contact). Its English one-line summary is used inside the model prompt and is not stored.
- Every sentence the owner sees comes from a fixed template plus the values she gave (`lib/intentSummary.ts`, `lib/notes.ts`, the change card in `lib/diff.ts`). Example: `சலுகை "Pongal offer" சேர்க்கப்படும் (20% தள்ளுபடி, 17 ஜனவரி 2027 வரை)`.
- The agent's own final message is never stored or shown; a failed or refused request gets a fixed English + Tamil note.
- The only free text that can appear is the owner's own wording that she asked to put on the site (an offer title, a product name).

## The safety layers

Three layers stand between a sentence from the owner and her live website, plus row level security on the data.

1. **Tool policy (before anything is written).**
   - An allowlist in code (`agent/policy.py`, 54 unit tests) lets the agent write only `.json`, `.md`, `.css` and `.txt` files under `content/` and `theme/`. Code, config, `package.json`, `.env`, `../` tricks, `%2e%2e`, hidden files and NUL bytes are all refused.
   - An intent step (`agent/intent.py`) refuses requests about passwords, secrets, code and config.
   - The agent has **no merge tool** and cannot pick a base branch. It cannot open a second change while one is waiting.
2. **Amplify preview + change card (before anything goes live).** Every change is a pull request with its own preview URL. The owner sees the card and the preview, and only the platform's Approve endpoint merges. Changes nobody approves expire after 15 minutes.
3. **One-tap rollback (after it went live).** Undo is an Amplify alias rollback (reaches visitors in about 10 seconds) plus a revert commit. Only the latest live change can be undone.

**Row level security.** Owners can only `select` their own rows (`shops`, `change_requests`, `change_history`, `shop_members`). All writes come from server routes, which scope every query to the signed-in user. `aws amplifygen3 db lint` is clean on both environments. A second, non-admin owner was tested through the data API: they saw none of Selvi's rows, and all 14 write attempts (insert, update, delete, on their own and Selvi's rows) failed with `permission denied`.

## Honest limitations

- **"Only the platform merges" is enforced in code, not by GitHub.** A GitHub token that can open pull requests can also merge them (both need *Contents* and *Pull requests* write). If the agent's token leaked, it could merge. Mitigations: the token is fine-grained and limited to the one shop repo, it lives in Secrets Manager, and `main` requires a pull request.
- **One shared token.** The same fine-grained token is used by the agent (to open pull requests) and by the platform (to merge, close and revert). Splitting it into two tokens would not remove the risk above, because both need the same permissions, but it would make a leak easier to trace.
- **Branch protection has an admin bypass** while the project is being built. It is switched off before submission.
- **The preview environment of the platform can still open pull requests on the real shop repo.** It cannot approve or undo (the server refuses with *Preview mode: publishing is disabled*) and its pull requests are labelled `preview-test`.
- **Failure paths are tested with mocks, not live.** Merge failed, rollback failed, and "undo step 2 failed" are covered by unit tests (`lib/flows.test.ts`). The happy paths and the cancel, expiry, double-click and blocked-request cases were run live.
- **Nova Pro is not perfectly reliable.** Forced tool calls fail intermittently (`ModelErrorException`). `agent/intent.py` retries with backoff and uses a JSON-prefill fallback validated in code. Nova sometimes leaks `<thinking>` text, which is stripped in the agent and again in the platform.
- **The demo is one shop.** Multi-shop onboarding, billing and a real sign-up flow are not built. Sign-up is disabled; accounts are invited.
- **Amplify Basic plan limits.** The free-plan backend pauses after 7 idle days, so a keep-alive pings production every 3 days. Backend compute is capped at 100 BCU-hours a month per backend and is only metered while the database is awake (it idles after 5 minutes), so nothing runs on a timer: expiry and the demo reset happen when someone uses the app. A public health URL runs its database query at most once an hour per server, so a bot cannot keep the database awake.
- **Amplify serves at most 48 preview URLs per environment.** Every change makes two (one for its pull request, one for its `change/*` branch), and closing or merging the PR takes a URL down but does **not** free its slot. We hit the cap in production (`BRANCH_LIMIT_EXCEEDED`: previews stopped building). Cleanup now runs in `lib/flows.ts` and `lib/previewUrls.ts`: when a change ends (approved and live, cancelled, expired, rejected or its preview failed, undone) the platform deletes that PR's URL and its branch URL, and closes and deletes the `change/*` branch. A safety sweep runs when the dashboard loads: above 30 URLs (or at any count for 30 minutes after an undo, because Amplify creates the undo PR's URL a few seconds after the undo finishes) it deletes the oldest ones whose PR is closed or whose branch is gone, and never an open PR's URL or the environment's own URL. Limits: cleanup is best effort (a failed delete is logged and the change still finishes, and the sweep catches it next time), the environment's *active* deployment keeps one branch URL until a newer deployment replaces it, and the sweep needs a successful GitHub read to know what is closed, so on a GitHub outage it deletes nothing.
- **The demo reset is lazy, not scheduled.** A scheduler would wake the database all day and use up the free BCU-hours. So an old content change stays visible until the next request arrives, and a judge who only looks at the dashboard sees the previous visitor's leftovers until they send a request. Likewise, an expired change is cancelled when the owner opens the dashboard or sends a request, not at the 15-minute mark.

## Measured (390 px phone width, production)

| Step | Typical | Two measured runs |
|---|---|---|
| Request sent → preview ready | **~60 s** (agent ~20 to 25 s, Amplify preview build the rest) | 61 s, 59 s |
| Approve → live on the website | **~25 s** | 23 s, 28 s |
| Undo → old content back on the website | **~11 s** | 10.5 s, 10.8 s |

The second run is the judge account on production, saved with screenshots in the project notes.

**Cost per change request:** about **$0.011** of Amazon Nova Pro (Bedrock) tokens. Amplify Hosting and backend run on the **Basic plan: $0**. Other small items: one Secrets Manager secret (~$0.40/month); Lambda and EventBridge Scheduler stay within their free tiers. A $10/month budget alert is set.

## Speed (mobile, production)

Measured with PageSpeed Insights, mobile, on 2026-12-20: median of 3 runs per page, run on Google's servers.

| Page | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| Selvi Silks (shop) | 99 (98 to 100) | 100 | 100 | 100 |
| Dashboard sign-in page | 100 (99 to 100) | 100 | 100 | 100 |

Largest Contentful Paint is 0.9 s and Total Blocking Time is 0 to 30 ms on both. Both sites now serve a `robots.txt` (allow all). Before that, SEO scored 91 in two of three runs because PageSpeed timed out fetching the missing file; after adding it, one more run per page scored 100. The raw runs are saved in the project notes.

For the record, Lighthouse run on a developer laptop scored the shop around 70. The cause was rendering cost on that machine (blurred shadows, Tamil font fallback and the product pictures under a 4x CPU slowdown), not React. The shop CSS was changed to hard shadows, lazy card rendering and a system Tamil font stack.

## AWS services and why

| Service | Why |
|---|---|
| **Amplify Hosting (Gen 3)** | Hosts the dashboard and the shop. Pull request previews, git-connected deploys and instant alias rollback are exactly the "preview, approve, undo" loop. Basic plan, $0. |
| **Amplify backend (Gen 3)**: Postgres + Better Auth | Sign-in and the data (`shops`, `change_requests`, `change_history`) with row level security, from the same `amplify.jsonc`. |
| **Amazon Bedrock, Nova Pro** (`apac.amazon.nova-pro-v1:0`) | The only model in the app. Handles Tamil, Tanglish and English at a fraction of a cent per request. |
| **AWS Lambda** (Web Functions + Lambda Web Adapter) | Runs the Strands agent behind an IAM-authenticated function URL. No server to run, no key to leak: the dashboard signs requests with its Amplify compute role. |
| **AWS Secrets Manager** | The agent's GitHub token (read at runtime, never in git or in the Lambda config). |
| **Amazon EventBridge Scheduler** + Lambda | One schedule, every 3 days: a ping to production so the free-plan backend is never idle for 7 days. |
| **IAM** | Dedicated, narrowly scoped roles: the platform's two Amplify roles, the agent, the keep-alive. Everything is tagged `project=kadai-site`. |
| **CloudWatch Logs / AWS Budgets** | Logs of every request, and a $10/month alert. |

## How the Agent Toolkit `aws-amplify` skill was used

All Amplify work was done by Claude Code driving `aws amplifygen3` through the Agent Toolkit **aws-amplify** skill: creating the two apps and their `preview` / `production` environments, connecting GitHub, deploying, setting variables and secrets (`var set --secret`), reading deployment logs, applying SQL migrations, running `db lint`, creating backend users, and using the alias rollback. The skill's rules shaped real decisions: every table migration also grants, enables RLS and adds policies; secrets only in Amplify secrets, never in git or `NEXT_PUBLIC_*`; production deploys, deletes and `local reset` wait for an explicit yes; the free Basic plan is never changed.

## Layout

- `app/`, `lib/`: Next.js dashboard and server routes. `lib/flows.ts` (Approve and Undo), `lib/expire.ts`, `lib/limits.ts`, `lib/reset.ts` hold the logic and take their GitHub and Amplify clients as arguments, so tests use mocks. `lib/http.ts` has the CSRF (Origin) check and finds the signed-in user's shop.
- `eval/`: `real_requests.txt` plus `run_eval.py`, which runs real shopkeeper messages through the intent step only and writes a pass/fail report with an `expected` column you fill in (`python eval/run_eval.py`; about $0.003 a request).
- `agent/`: the agent Lambda (`python agent/build.py` builds `agent/.build/agent.zip`).
- `scripts/cron/handler.py`: a manual trigger for the secret-protected `/api/cron/*` routes (not scheduled).
- `migrations/`: schema, grants and RLS.
- `.github/workflows/ci.yml`: lint, typecheck and unit tests on every pull request. No AWS credentials are used.

## Tests

```bash
npm ci
npm run lint        # eslint
npm run typecheck   # tsc --noEmit
npm test            # 57 tests: change card, Approve/Undo failure paths, expiry, daily cap, lazy demo reset, Tamil templates, vague replies, progress steps, plain-text clean-up

pip install pytest ruff
ruff check agent scripts
python -m pytest agent/tests/test_policy.py agent/tests/test_textclean.py agent/tests/test_open_changes.py agent/tests/test_eval_report.py   # 69 tests: path allowlist, open-change rule, thinking clean-up, eval report logic
```

Every test runs against mocks (an in-memory database and fake GitHub and Amplify clients), so none needs AWS access.

## Run locally

You need Node 24 and Docker (for the local backend), plus the AWS CLI with the `amplifygen3` command.

```bash
npm ci
aws amplifygen3 local run          # starts the local Postgres + auth backend (Docker) and `next dev`
aws amplifygen3 local backend user create --email you@example.com   # reads the password from stdin
```

Then insert a row into `shops` for that user (name, `github_repo`, `amplify_app`). The dashboard needs an agent to talk to: set `AGENT_URL` (and `AGENT_REGION`) to a deployed agent Lambda URL and run with AWS credentials that may call it, and set `GITHUB_TOKEN` for Approve. The agent itself needs Bedrock access to Nova Pro, so it is not run locally; the unit tests above are how the logic is checked offline. I did not use an AWS emulator.

Deploying your own copy: `aws amplifygen3 deploy -e preview`, then production through a push to `main`. Migrations in `migrations/` are applied on deploy.
