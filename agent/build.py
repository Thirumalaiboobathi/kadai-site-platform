"""Build agent/.build/agent.zip for the Lambda (python3.12, x86_64). Usage: python build.py [--reuse-deps DIR]"""
import io, os, shutil, subprocess, sys, zipfile
here = os.path.dirname(os.path.abspath(__file__))
build = os.path.join(here, ".build"); pkg = os.path.join(build, "pkg")
reuse = sys.argv[sys.argv.index("--reuse-deps") + 1] if "--reuse-deps" in sys.argv else None
if reuse:
    shutil.rmtree(pkg, ignore_errors=True); shutil.copytree(reuse, pkg, ignore=shutil.ignore_patterns("__pycache__"))
elif not os.path.isdir(pkg):
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-r", os.path.join(here, "requirements.txt"), "-t", pkg,
                           "--platform", "manylinux2014_x86_64", "--python-version", "3.12", "--only-binary=:all:", "--quiet"])
out = os.path.join(build, "agent.zip")
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for root, dirs, files in os.walk(pkg):
        dirs[:] = [d for d in dirs if d != "__pycache__"]
        for f in files:
            p = os.path.join(root, f); z.write(p, os.path.relpath(p, pkg))
    for f in ("app.py", "policy.py", "github_tools.py", "intent.py", "textclean.py", "run.sh"):
        zi = zipfile.ZipInfo(f, date_time=(2026, 1, 1, 0, 0, 0)); zi.compress_type = zipfile.ZIP_DEFLATED
        zi.external_attr = (0o755 if f == "run.sh" else 0o644) << 16     # run.sh must be executable on Lambda
        z.writestr(zi, io.open(os.path.join(here, f), "rb").read())
print(out, round(os.path.getsize(out) / 1e6, 1), "MB")
