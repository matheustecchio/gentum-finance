import json
import os
import re
import subprocess
from pathlib import Path


def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip()


def bump(version, message):
    major, minor, patch = map(int, version.split('.'))
    if re.search(r'^feat(?:\([^\n)]+\))?!?:', message, re.M):
        return f'{major}.{minor + 1}.0'
    return f'{major}.{minor}.{patch + 1}'


def plan():
    # First-parent history gives each mainline commit one deterministic version,
    # independent of concurrent builds, tags, or failed publication attempts.
    commits = git('rev-list', '--first-parent', '--reverse', 'HEAD').splitlines()
    version = '1.0.0'
    for commit in commits[1:]:
        message = git('log', '-1', '--format=%B', commit)
        # Include feature commits inside a merge, even with a generic merge title.
        parents = git('rev-list', '--parents', '-n', '1', commit).split()[1:]
        if len(parents) > 1:
            message += '\n' + git('log', '--format=%B', f'{parents[0]}..{commit}')
        version = bump(version, message)
    return version


def apply(version):
    if not re.fullmatch(r'\d+\.\d+\.\d+', version):
        raise ValueError('Invalid release version')
    for filename in ['frontend/package.json', 'frontend/package-lock.json', 'desktop/tauri.conf.json']:
        path = Path(filename)
        data = json.loads(path.read_text(encoding='utf-8'))
        data['version'] = version
        if filename.endswith('package-lock.json'):
            data['packages']['']['version'] = version
        path.write_text(json.dumps(data, indent=2) + '\n', encoding='utf-8')
    for filename in ['desktop/Cargo.toml', 'desktop/Cargo.lock']:
        path = Path(filename)
        text = path.read_text(encoding='utf-8')
        text, count = re.subn(r'(name = "gentum-finance"\nversion = ")[^"]+', lambda m: m[1] + version, text, count=1)
        if count != 1:
            raise ValueError(f'Missing application version in {filename}')
        path.write_text(text, encoding='utf-8')


if __name__ == '__main__':
    import sys
    if len(sys.argv) > 1:
        apply(sys.argv[1])
    else:
        version = plan()
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as output:
            output.write(f'version={version}\n')
