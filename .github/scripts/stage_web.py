#!/usr/bin/env python3
"""Stage an app's web files for Firebase Hosting into <hosting dir>/public.

Copies <app>/ and leaves out dev-only files (tests, tools, design notes, local config),
the same way the previous manual deploys did. Then stamps the service-worker cache name
with the versionCode so every release gets a fresh cache.
Usage: stage_web.py <app> <hosting dir> <versionCode>
"""
import json, os, re, shutil, sys

app, dest, code = sys.argv[1], sys.argv[2], sys.argv[3]
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, "..", ".."))
cfg = json.load(open(os.path.join(here, "apps.json")))[app]
src = os.path.join(root, cfg["dir"])
pub = os.path.join(dest, "public")
if os.path.exists(pub):
    shutil.rmtree(pub)

skip_dirs = {"test", "tools", "node_modules"}
skip_names = {"README.md", "DESIGN-NOTES.md", "config.local.js", "package.json", "package-lock.json"}

def ignore(d, names):
    out = []
    for n in names:
        p = os.path.join(d, n)
        if n.startswith(".") or n in skip_names:
            out.append(n)
        elif os.path.isdir(p) and os.path.dirname(p) == src and n in skip_dirs:
            out.append(n)
    return out

shutil.copytree(src, pub, ignore=ignore)
shutil.copy(os.path.join(here, "..", "hosting", f"{app}.json"), os.path.join(dest, "firebase.json"))

sw = os.path.join(pub, "sw.js")
if os.path.exists(sw):
    s = open(sw, encoding="utf-8").read()
    s2, n = re.subn(r'(const\s+CACHE\s*=\s*")([^"]+)(")', lambda m: f"{m.group(1)}{m.group(2)}-b{code}{m.group(3)}", s, count=1)
    if n != 1:
        sys.exit(f"could not stamp CACHE in {sw}")
    open(sw, "w", encoding="utf-8").write(s2)
    print("stamped", re.search(r'const\s+CACHE\s*=\s*"([^"]+)"', s2).group(1))
print("staged", sum(len(f) for _, _, f in os.walk(pub)), "files")
