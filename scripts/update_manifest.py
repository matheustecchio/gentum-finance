"""Build the stable feed only from assets actually uploaded to the draft."""
import hashlib
import json
from pathlib import Path
import re
import sys


def manifest(version, draft, root):
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
        raise ValueError("Invalid stable version")
    platforms = {}
    for target, ext in (("windows-x86_64", ".exe"), ("linux-x86_64", ".deb")):
        package, = root.rglob("*" + ext)
        asset, = [a for a in draft["assets"] if a["name"].endswith(ext)]
        signature = Path(str(package) + ".sig").read_text().strip()
        with package.open("rb") as stream:
            digest = "sha256:" + hashlib.file_digest(stream, "sha256").hexdigest()
        if (asset["digest"] != digest or not signature or asset["size"] != package.stat().st_size
                or asset["state"] != "uploaded"
                or asset["name"] != package.name.replace(" ", ".")):
            raise ValueError("Missing or mismatched installer")
        base = "https://github.com/matheustecchio/gentum-finance/releases/download"
        platforms[target] = {
            "url": f"{base}/v{version}/{asset['name']}",
            "signature": signature,
        }
    return {"version": version, "notes": draft["body"], "platforms": platforms}


if __name__ == "__main__":
    release = json.loads(Path("draft.json").read_text())
    feed = manifest(sys.argv[1], release, Path("installers"))
    Path("latest.json").write_text(json.dumps(feed))
