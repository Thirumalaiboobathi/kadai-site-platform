"""Strands tools that edit a shop's site ONLY through the GitHub REST API (no git clone, no shell, no filesystem).
Every write goes through policy.check_path(). The agent can never name a base branch or write to main."""
import base64, json, re, time, urllib.request, urllib.error
from strands import tool
from policy import check_path, check_content, check_readable, PolicyError


class GitHubError(Exception):
    pass


class ShopRepo:
    def __init__(self, repo: str, token: str, base: str = "main"):
        self.repo, self.token, self.base = repo, token, base
        self.branch = None          # active change branch, created by create_branch()
        self.events = []            # audit trail of tool calls for the history / debugging
        self.pr_number = None
        self.pr_url = None

    # ---- low-level -------------------------------------------------------------------------
    def _api(self, method, path, body=None):
        req = urllib.request.Request(
            f"https://api.github.com/repos/{self.repo}{path}", method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={"Authorization": f"Bearer {self.token}", "Accept": "application/vnd.github+json",
                     "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "kadai-site-agent",
                     "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.loads(r.read() or b"null")
        except urllib.error.HTTPError as e:
            if e.code == 404 and method == "GET":
                return None
            raise GitHubError(f"GitHub {e.code}: {e.read().decode()[:200]}")

    def _log(self, tool_name, args, outcome):
        self.events.append({"tool": tool_name, "args": args, "outcome": outcome})

    def _ref(self):
        return self.branch or self.base

    # ---- tool implementations (return strings the model can read) ---------------------------
    def list_files(self, directory: str) -> str:
        try:
            d = directory.strip("/")
            if d not in ("content", "theme"):
                check_path(d + "/x.json")
            items = self._api("GET", f"/contents/{d}?ref={self._ref()}")
            if items is None:
                out = f"{d}/ does not exist"
            else:
                out = "\n".join(f"{i['path']} ({i['type']}, {i['size']} bytes)" for i in items)
        except PolicyError as e:
            out = str(e)
        self._log("list_files", {"directory": directory}, out[:120])
        return out

    def read_file(self, path: str) -> str:
        try:
            check_readable(path)
            f = self._api("GET", f"/contents/{path}?ref={self._ref()}")
            if f is None:
                out = f"{path} does not exist"
            elif isinstance(f, list) or f.get("type") != "file":
                out = f"{path} is not a regular file"
            else:
                out = base64.b64decode(f["content"]).decode("utf-8")
        except PolicyError as e:
            out = str(e)
        self._log("read_file", {"path": path}, out[:120])
        return out

    def create_branch(self, summary: str) -> str:
        if self.branch:
            return f"Branch {self.branch} already created for this change."
        open_prs = self._api("GET", "/pulls?state=open&per_page=50") or []
        mine = [p["head"]["ref"] for p in open_prs if p["head"]["ref"].startswith("change/")]
        if mine:
            out = f"blocked by policy: this shop already has an open change request ({mine[0]}). Approve or cancel it first."
            self._log("create_branch", {"summary": summary}, out)
            return out
        slug = re.sub(r"[^a-z0-9]+", "-", summary.lower()).strip("-")[:30] or "change"
        name = f"change/{slug}-{int(time.time())}"
        sha = self._api("GET", f"/git/ref/heads/{self.base}")["object"]["sha"]
        self._api("POST", "/git/refs", {"ref": f"refs/heads/{name}", "sha": sha})
        self.branch = name
        out = f"created branch {name}"
        self._log("create_branch", {"summary": summary}, out)
        return out

    def write_file(self, path: str, content: str, commit_message: str) -> str:
        try:
            check_path(path)
            check_content(content)
            if not self.branch:
                out = "no change branch yet: call create_branch first"
            else:
                existing = self._api("GET", f"/contents/{path}?ref={self.branch}")
                body = {"message": commit_message[:100] or "Update site content",
                        "content": base64.b64encode(content.encode("utf-8")).decode(), "branch": self.branch}
                if existing is not None:
                    if isinstance(existing, list) or existing.get("type") != "file":
                        raise PolicyError("blocked by policy: target is not a regular file")
                    body["sha"] = existing["sha"]
                res = self._api("PUT", f"/contents/{path}", body)
                out = f"committed {path} ({res['commit']['sha'][:7]}) to {self.branch}"
        except PolicyError as e:
            out = str(e)
        self._log("write_file", {"path": path}, out)
        return out

    def open_change(self, title: str, description: str) -> str:
        if not self.branch:
            return "no change branch yet: call create_branch first"
        pr = self._api("POST", "/pulls", {"title": title[:100], "head": self.branch, "base": self.base, "body": description[:2000]})
        self.pr_number, self.pr_url = pr['number'], pr['html_url']
        out = f"opened change request #{pr['number']}: {pr['html_url']}"
        self._log("open_change", {"title": title}, out)
        return out


def make_tools(shop: ShopRepo):
    @tool
    def list_files(directory: str) -> str:
        """List files in the shop site's content/ or theme/ folder. directory is 'content' or 'theme'."""
        return shop.list_files(directory)

    @tool
    def read_file(path: str) -> str:
        """Read one site file, e.g. content/offers.json. Only content/ and theme/ files can be read."""
        return shop.read_file(path)

    @tool
    def create_branch(summary: str) -> str:
        """Start a new change request. Call once, before any write_file. summary is a few words describing the change."""
        return shop.create_branch(summary)

    @tool
    def write_file(path: str, content: str, commit_message: str) -> str:
        """Write the FULL new text of one file on the change branch. Only content/ and theme/ files are allowed;
        anything else is rejected with a 'blocked by policy' message."""
        return shop.write_file(path, content, commit_message)

    @tool
    def open_change(title: str, description: str) -> str:
        """Open the change request for the owner to preview. Call last, after all write_file calls."""
        return shop.open_change(title, description)

    return [list_files, read_file, create_branch, write_file, open_change]
