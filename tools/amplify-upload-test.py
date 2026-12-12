"""Offline: exercise Git-style ignores and Gen 3 staging with dummy data only."""
from pathlib import Path
import json
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
files = ('.gitignore', '.amplifyignore')
blocked = ('.private-photos', 'private-review', '.amplify', 'amplify.local.json',
           '.env.local', '.secrets', 'hackathon-demo-assets', 'campaign.override.json')

def git(folder, *args):
    return subprocess.check_output(['git', '-c', 'core.excludesFile=/dev/null', *args],
                                   cwd=folder, text=True).strip()

def check(folder, name, should_ignore=True):
    tracked = git(folder, 'ls-files', '--others', '--exclude-standard', '--', name)
    if bool(tracked) == should_ignore:
        raise AssertionError(f'Unexpected exclusion for {name}, expected ignored={should_ignore}')

with tempfile.TemporaryDirectory(prefix='amplify-source-') as tmp:
    tmp = Path(tmp)
    for rule in files:
        case = tmp / rule[1:]
        case.mkdir()
        git(case, 'init', '-q')
        (case / '.gitignore').write_bytes((root / rule).read_bytes())
        (case / 'control').write_text('public')
        (case / 'control-dir').mkdir()
        (case / 'control-dir/entry').write_text('public')
        check(case, 'control', False)
        for name in blocked:
            p = case / name
            p.write_text('dummy')
            check(case, name)
            p.unlink()
            for target in ('control', 'control-dir'):
                p.symlink_to(target)
                check(case, name)
                p.unlink()
            p.mkdir()
            (p / 'entry').write_text('dummy')
            check(case, name)
        print(f'{rule}: {len(blocked)} files, {len(blocked)} directories, '
              f'{len(blocked)*2} links excluded; public control included')

    # Stage a committed fixture, not the caller's checkout, files or actual photos.
    fixture = tmp / 'fixture'
    fixture.mkdir()
    git(fixture, 'init', '-q')
    for f in (*files, 'amplify.jsonc', 'backend/preview/stage.mjs',
              'backend/preview/auth-template.json', 'tools/campaign-validate.mjs',
              'data/care-pack-edition.json',
              *(str(path.relative_to(root)) for path in (root / 'backend').glob('*.sql'))):
        (fixture / f).parent.mkdir(parents=True, exist_ok=True)
        (fixture / f).write_bytes((root / f).read_bytes())
    git(fixture, 'add', '.')
    git(fixture, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
        '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'Fixture')
    roster = json.loads((fixture / 'data/care-pack-edition.json').read_text())['rows']
    dummy = tmp / 'inputs'
    dummy.mkdir()
    names = [str(row['id']) + '.webp' for row in roster]
    if len(names) != 9 or not all(n[:-5].isdigit() for n in names):
        raise AssertionError('Expected nine numeric fixture IDs')
    for n in names:
        (dummy / n).write_bytes(b'RIFF0000WEBPdummy')
    out = tmp / 'out'
    subprocess.run(['node', 'backend/preview/stage.mjs', 'HEAD', str(out),
                    'https://preview-nfru--pawprints-aws.amplify.app',
                    '--hackathon-photos', str(dummy)], cwd=fixture, check=True,
                   stdout=subprocess.DEVNULL)
    plan = json.loads((out / 'amplify.preview.jsonc').read_text())['deploy']
    if plan != {'install':'npm ci', 'build':'npm run build -- --hackathon-photos',
                'output_directory':'dist'}:
        raise AssertionError('Unexpected staged build settings')
    git(out, 'init', '-q')
    (out / 'hackathon-demo-assets/extra.webp').write_text('dummy')
    (out / '.private-photos').symlink_to('hackathon-demo-assets')
    for rule in files:
        (out / '.gitignore').write_bytes((out / rule).read_bytes())
        for n in names:
            check(out, 'hackathon-demo-assets/' + n, False)
        check(out, 'hackathon-demo-assets/extra.webp')
        check(out, '.private-photos')
        if (fixture / rule).read_bytes() != (root / rule).read_bytes():
            raise AssertionError('Source rules changed')
        print(f'{rule}: staged nine dummy IDs included; extra file and private link excluded')
