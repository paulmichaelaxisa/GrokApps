#!/usr/bin/env python3
"""Work out which app to build, the mode, versionName, versionCode and release notes.

Inputs come from the environment (set by the workflow):
  EVENT_NAME   push | workflow_dispatch
  REF_TYPE     branch | tag
  REF_NAME     tag name when REF_TYPE=tag
  IN_APP, IN_MODE, IN_VERSION, IN_NOTES   workflow_dispatch inputs
  RUN_NUMBER   github.run_number (monotonic per workflow)
Writes key=value lines to GITHUB_OUTPUT.
"""
import json, os, re, subprocess, sys

apps = json.load(open(os.path.join(os.path.dirname(__file__), "apps.json")))

def out(**kv):
    with open(os.environ["GITHUB_OUTPUT"], "a") as f:
        for k, v in kv.items():
            v = str(v)
            if "\n" in v:
                f.write(f"{k}<<__EOF__\n{v}\n__EOF__\n")
            else:
                f.write(f"{k}={v}\n")

def git(*a):
    return subprocess.run(["git", *a], capture_output=True, text=True).stdout.strip()

def fail(msg):
    print(f"::error::{msg}")
    sys.exit(1)

event = os.environ.get("EVENT_NAME", "")
ref_type = os.environ.get("REF_TYPE", "")
ref_name = os.environ.get("REF_NAME", "")
tag_version = None

if event == "push" and ref_type == "tag":
    # <app>-v<version>, e.g. number-train-v1.2.0
    m = None
    for name in sorted(apps, key=len, reverse=True):
        mm = re.fullmatch(re.escape(name) + r"-v(\d+(?:\.\d+)*)", ref_name)
        if mm:
            m = (name, mm.group(1))
            break
    if not m:
        fail(f"Tag '{ref_name}' is not <app>-v<version> for a known app: {', '.join(apps)}")
    app, tag_version = m
    mode = "release"
    version = tag_version
    notes = git("tag", "-l", "--format=%(contents)", ref_name)
    # a lightweight tag has no annotation; fall back to commits
    if not notes or notes == ref_name:
        notes = ""
else:
    app = os.environ.get("IN_APP", "")
    mode = os.environ.get("IN_MODE", "build-only") or "build-only"
    version = (os.environ.get("IN_VERSION", "") or "").strip().lstrip("v")
    notes = os.environ.get("IN_NOTES", "") or ""
    if app not in apps:
        fail(f"Unknown app '{app}'")
    if mode not in ("build-only", "release"):
        fail(f"Unknown mode '{mode}'")

cfg = apps[app]
gradle = open(os.path.join(cfg["android"], "android", "app", "build.gradle")).read()
file_code = int(re.search(r"versionCode\s+(\d+)", gradle).group(1))
file_name = re.search(r'versionName\s+"([^"]+)"', gradle).group(1)
if not version:
    version = file_name
if not re.fullmatch(r"[0-9A-Za-z._-]+", version):
    fail(f"Bad version '{version}'")

# versionCode: always above the versionCode committed in build.gradle, and grows with every run.
run_number = int(os.environ.get("RUN_NUMBER", "0"))
version_code = file_code + run_number

if not notes.strip():
    # commits that touched this app since its previous release tag, else the last few commits
    prev = ""
    tags = [t for t in git("tag", "-l", f"{app}-v*", "--sort=-creatordate").splitlines() if t and t != ref_name]
    rng = []
    for t in tags:
        if subprocess.run(["git", "merge-base", "--is-ancestor", t, "HEAD"], capture_output=True).returncode == 0:
            prev = t
            break
    if prev:
        rng = [f"{prev}..HEAD"]
    log = git("log", "--no-merges", "--format=%s", "-n", "10", *rng, "--", cfg["dir"], cfg["android"])
    notes = log or git("log", "-1", "--format=%s")
notes = notes.strip()[:4000]

secret_prefix = app.upper().replace("-", "_")
testers = cfg["testers"]
out(
    app=app,
    mode=mode,
    version_name=version,
    version_code=version_code,
    notes=notes,
    android_dir=cfg["android"],
    web_dir=cfg["dir"],
    firebase_app_id=cfg["firebaseAppId"],
    hosting_site=cfg["hostingSite"] or "",
    tester_groups=testers.get("groups", ""),
    tester_emails=testers.get("testers", ""),
    secret_prefix=secret_prefix,
    keystore_file=cfg["keystoreFile"],
)
summary = os.environ.get("GITHUB_STEP_SUMMARY")
if summary:
    with open(summary, "a") as f:
        f.write(f"### {app} {version} (versionCode {version_code}) - {mode}\n\n{notes}\n")
print(f"app={app} mode={mode} versionName={version} versionCode={version_code}")
