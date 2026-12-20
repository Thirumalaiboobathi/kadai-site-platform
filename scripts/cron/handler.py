"""kadai-site-cron: called by EventBridge Scheduler. Calls the platform's cron endpoints with a shared secret.

  {"job": "expire"}  every 5 minutes: cancel open changes older than 15 minutes (production and preview)
  {"job": "reset"}   ~3:30 AM IST:    put the demo shop back to its starting content (production only)

The secret lives in SSM Parameter Store (SecureString) and in an Amplify secret on the platform. Never in git.
"""
import json, os, urllib.request
import boto3

_secret = None

def secret():
    global _secret
    if _secret is None:
        _secret = boto3.client("ssm").get_parameter(Name=os.environ["SECRET_PARAM"], WithDecryption=True)["Parameter"]["Value"].strip()
    return _secret

def post(url, body=None):
    req = urllib.request.Request(url, data=json.dumps(body or {}).encode(), method="POST",
                                 headers={"content-type": "application/json", "x-cron-secret": secret(), "user-agent": "kadai-site-cron"})
    try:
        with urllib.request.urlopen(req, timeout=55) as r:
            return r.status, r.read().decode()[:300]
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:300]
    except Exception as e:
        return 0, str(e)

def handler(event, context):
    job = (event or {}).get("job")
    if job == "expire":
        targets = [os.environ["PRODUCTION_URL"], os.environ["PREVIEW_URL"]]
    elif job == "reset":
        targets = [os.environ["PRODUCTION_URL"]]       # preview must never touch the real shop
    else:
        raise ValueError("unknown job")
    out = {}
    for base in targets:
        out[base] = post(f"{base}/api/cron/{job}", {"force": bool(event.get("force"))} if job == "reset" else None)
    print(json.dumps(out))
    if any(s != 200 for s, _ in out.values()):
        raise RuntimeError("a cron call failed: " + json.dumps(out))      # shows as a failed invocation and the scheduler retries
    return out
