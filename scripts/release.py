import json
import os
import re
from pathlib import Path


def bump(version, kind):
    major, minor, patch = map(int, version.split('.'))
    if kind == 'major':
        return f'{major + 1}.0.0'
    if kind == 'minor':
        return f'{major}.{minor + 1}.0'
    if kind == 'patch':
        return f'{major}.{minor}.{patch + 1}'
    raise ValueError('Bump must be patch, minor, or major')


def plan(releases_file, kind):
    if kind not in ('patch', 'minor', 'major'):
        raise ValueError('Bump must be patch, minor, or major')
    pages = json.loads(Path(releases_file).read_text(encoding='utf-8'))
    if not isinstance(pages, list) or any(not isinstance(page, list) for page in pages):
        raise ValueError('Expected paginated release arrays')
    versions = []
    for page in pages:
        for release in page:
            if not isinstance(release, dict):
                raise ValueError('Expected release objects')
            if release.get('draft') or release.get('prerelease'):
                continue
            tag = release.get('tag_name')
            if not isinstance(tag, str):
                continue
            if re.fullmatch(r'v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)', tag):
                versions.append(tuple(map(int, tag[1:].split('.'))))
    if not versions:
        return '1.0.0'
    return bump('.'.join(map(str, max(versions))), kind)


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
    if len(sys.argv) == 4 and sys.argv[1] == 'plan':
        version = plan(sys.argv[2], sys.argv[3])
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as output:
            output.write(f'version={version}\n')
    elif len(sys.argv) == 2 and sys.argv[1] != 'plan':
        apply(sys.argv[1])
    else:
        sys.exit('Usage: release.py plan RELEASES_JSON {patch,minor,major} | VERSION')
