# kadai-site-platform

Owner dashboard for **Kadai Site**. A shop owner chats in Tamil, Tanglish or English; an AI agent edits the shop's site; the owner sees a preview and approves it.

```
Owner (browser) -> Next.js on Amplify Gen 3 (this app, Basic plan)
   |  sign-in: Amplify Gen 3 backend auth (Better Auth), invite-only (sign-up is disabled)
   |  data:    Amplify Postgres: shops, change_requests, change_history (row level security)
   v  POST /api/change  (server route, SigV4 signed with the Amplify compute role, no long-lived keys)
Agent Lambda (agent/): Strands Agents + Amazon Nova Pro (Bedrock, apac profile), Lambda Web Functions
   |  tools: list_files, read_file, write_file, create_branch, open_change  (GitHub REST API only)
   v  branch change/* + pull request on kadai-site-demo-shop  ->  Amplify builds a preview URL
```

## What the agent can and cannot do
- It only touches `content/` and `theme/`. The allowlist is code (`agent/policy.py`, 54 unit tests including `content/../package.json`, `%2e%2e`, hidden files, NUL bytes) and returns `blocked by policy: ...`.
- It has **no merge tool** and cannot choose a base branch. `create_branch` refuses while the shop already has an open change.
- Requests first go through an intent step (`agent/intent.py`): secrets, passwords, code and config requests are rejected; phone numbers and addresses are normal content.

### Honest limits
- **The "no merge tool" rule is enforced in code, not by GitHub.** A GitHub token that can open pull requests also has the permission to merge them (both need *Contents* and *Pull requests* write). If the agent's token leaked, it could merge. Mitigations: the token is fine-grained and limited to the one shop repo, it sits in Secrets Manager, it expires, and `main` in the shop repo requires a PR (enforced for admins too).
- Only the platform's Approve endpoint is meant to merge. **Approve and Undo are stubs in this version** (`/api/change/[id]/approve|undo` return 501 and change nothing).
- Undo, when built, must do two things: an Amplify production rollback **and** a revert commit on `main`. A rollback alone leaves the change in `main`, and the next deploy brings it back.
- Nova Pro forced tool calls fail intermittently (`ModelErrorException`). `intent.py` retries with backoff, then uses a JSON-prefill fallback validated in code; counts are logged (`STATS`).
- Nova sometimes leaks `<thinking>` text. It is stripped in the agent (`textclean.py`) and again in the platform (`lib/thinking.ts`) before anything reaches the owner.

## Layout
- `app/`, `lib/`: Next.js dashboard and server routes. `lib/http.ts` has the CSRF (Origin) check; every server query is scoped to the signed-in owner.
- `migrations/`: schema + grants + RLS. Owners can only `select` their rows; all writes come from server routes.
- `agent/`: the Lambda (`python agent/build.py` builds `agent/.build/agent.zip`; tests: `python -m pytest agent/tests`).
- `scripts/check-rls.mjs`: RLS isolation check (local stack).

## Run locally
`aws amplifygen3 local run` (needs Docker), create an owner with `local backend user create`, insert a `shops` row, set `AGENT_URL`.
