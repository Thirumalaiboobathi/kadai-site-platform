import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import pytest
from policy import check_path, check_content, PolicyError

ALLOW = ["content/offers.json", "content/hours.json", "theme/colors.css", "content/pages/about.md", "theme/tokens.json"]
BLOCK = [
    "package.json", "package-lock.json", "amplify.jsonc", "next.config.ts", ".env", ".env.local", ".github/workflows/x.yml",
    "amplify/backend.ts", "app/page.tsx",
    "content/../package.json", "content/../../etc/passwd", "theme/../amplify.jsonc", "content/./../package.json",
    "../content/x.json", "/content/x.json", "content//x.json", "content/", "content", "theme",
    "content\\..\\package.json", "content/..\\package.json",
    "content/%2e%2e/package.json", "content/..%2fpackage.json", "%2e%2e/package.json",
    "content/.env", "content/.hidden.json", "theme/.git/config",
    "Content/x.json", "CONTENT/x.json", "contentx/x.json", "content.json", "themes/x.css", "content-evil/x.json",
    "content/x.json\x00.png", "content/x\n.json", "content/தமிழ்.json", "content/a b.json", "content/x.json ",
    " content/x.json", "content/a/b/c/d/e.json", "content/x.exe", "content/x.js", "content/x.ts", "content/x.html", "content/x",
    "", None, 5,
]

@pytest.mark.parametrize("p", ALLOW)
def test_allowed(p): assert check_path(p) == p

@pytest.mark.parametrize("p", BLOCK)
def test_blocked(p):
    with pytest.raises(PolicyError) as e: check_path(p)
    assert "blocked by policy" in str(e.value)

def test_size_limit():
    with pytest.raises(PolicyError): check_content("x" * 200_000)
    assert check_content("{}") == "{}"
