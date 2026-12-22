"""Build the self-contained GitHub Pages edition of Lexpo."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib
import json
import os
import shutil
import subprocess
import tarfile
from urllib.request import Request, urlopen

import phet_library

ROOT = Path(__file__).resolve().parent
DEST = ROOT / 'site-build'
CACHE = ROOT / '.pages-cache'
PYODIDE_VERSION = '314.0.8'
PYODIDE_URL = f'https://cdn.jsdelivr.net/pyodide/v{PYODIDE_VERSION}/full/'


def get_file(url, path, expected_hash=None):
    if path.is_file() and path.stat().st_size:
        if not expected_hash or hashlib.sha256(path.read_bytes()).hexdigest() == expected_hash:
            return
    path.parent.mkdir(parents=True, exist_ok=True)
    with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=120) as response:
        data = response.read()
    if expected_hash and hashlib.sha256(data).hexdigest() != expected_hash:
        raise ValueError(f'Invalid SHA-256 for {path.name}')
    temporary = path.with_suffix(path.suffix + '.tmp')
    temporary.write_bytes(data)
    temporary.replace(path)


def pyodide_assets():
    directory = CACHE / 'pyodide'
    get_file(PYODIDE_URL + 'pyodide-lock.json', directory / 'pyodide-lock.json')
    lock = json.loads((directory / 'pyodide-lock.json').read_text(encoding='utf-8'))
    numpy = lock['packages']['numpy']
    python_version = lock['info']['python']
    get_file(f'https://raw.githubusercontent.com/pyodide/pyodide/{PYODIDE_VERSION}/LICENSE', directory / 'LICENSE-pyodide')
    get_file(f'https://raw.githubusercontent.com/python/cpython/v{python_version}/LICENSE', directory / 'LICENSE-cpython')
    files = [('pyodide.mjs', None), ('pyodide.asm.mjs', None), ('pyodide.asm.wasm', None),
             ('python_stdlib.zip', None), (numpy['file_name'], numpy.get('sha256'))]
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda pair: get_file(PYODIDE_URL + pair[0], directory / pair[0], pair[1]), files))
    return directory


def ruffle_assets():
    base = ROOT / 'web' / 'ruffle'
    if (base / 'package' / 'ruffle.js').is_file():
        return base
    base.mkdir(parents=True, exist_ok=True)
    npm = shutil.which('npm.cmd' if os.name == 'nt' else 'npm')
    if not npm:
        raise RuntimeError('npm is required to restore the Ruffle browser player.')
    result = subprocess.run([npm,'pack','@ruffle-rs/ruffle@0.8.0','--pack-destination',str(base),'--silent'],
                            check=True, capture_output=True, text=True)
    archive = base / result.stdout.strip().splitlines()[-1]
    with tarfile.open(archive) as tar:
        tar.extractall(base, filter='data')
    archive.unlink()
    return base


def copy_dependency_licenses(destination):
    lock = json.loads((ROOT / 'package-lock.json').read_text(encoding='utf-8'))
    for package, metadata in lock['packages'].items():
        if not package or metadata.get('dev'):
            continue
        directory = ROOT / package
        if not directory.is_dir():
            continue
        for source in directory.iterdir():
            if source.is_file() and source.name.lower().startswith(('license', 'licence', 'copying', 'notice')):
                target = destination / package / source.name
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(source, target)


def main():
    cargo = shutil.which('cargo') or str(Path.home()/'.cargo'/'bin'/('cargo.exe' if os.name == 'nt' else 'cargo'))
    subprocess.run([cargo,'build','--lib','--release','--target','wasm32-unknown-unknown','--locked'],cwd=ROOT,check=True)
    npm = shutil.which('npm.cmd' if os.name == 'nt' else 'npm')
    if not npm:
        raise RuntimeError('npm is required to build the browser account client.')
    if not (ROOT/'node_modules'/'@neon'/'neon-js').is_dir():
        subprocess.run([npm,'ci','--no-audit','--no-fund'],cwd=ROOT,check=True)
    subprocess.run([npm,'run','bundle:auth'],cwd=ROOT,check=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        py_future = pool.submit(pyodide_assets)
        ruffle_future = pool.submit(ruffle_assets)
        missing = set(entry['id'] for entry in phet_library.CATALOG) - set(phet_library.available())
        if missing:
            subprocess.run([os.sys.executable, str(ROOT/'phet_library.py')],cwd=ROOT,check=True)
        pyodide = py_future.result()
        ruffle = ruffle_future.result()
    available = phet_library.available()
    if len(available) != len(phet_library.CATALOG):
        raise RuntimeError('The PhET library is incomplete. Retry the build to restore missing simulations.')
    if DEST.exists():
        if DEST.resolve().parent != ROOT or DEST.resolve().name != 'site-build':
            raise RuntimeError('Unexpected build directory location.')
        shutil.rmtree(DEST)
    DEST.mkdir()
    for source in (ROOT/'web').iterdir():
        if source.is_file(): shutil.copy2(source, DEST/source.name)
    # Only the static build carries the WebAssembly and browser-hosted Python runtime.
    html = DEST / 'index.html'
    html.write_text(html.read_text(encoding='utf-8').replace('<meta charset="utf-8">','<meta charset="utf-8">\n  <meta name="lexpo-runtime" content="browser">'),encoding='utf-8')
    for name in ('science.py', 'experiments.py', 'labchem.py'):
        shutil.copy2(ROOT/name, DEST/name)
    for name in ('LICENSE', 'THIRD_PARTY_NOTICES.md'):
        shutil.copy2(ROOT/name, DEST/name)
    copy_dependency_licenses(DEST / 'licenses')
    shutil.copy2(ROOT/'target'/'wasm32-unknown-unknown'/'release'/'lexpo_engine.wasm',DEST/'lexpo_engine.wasm')
    shutil.copytree(pyodide, DEST/'pyodide')
    shutil.copytree(ruffle, DEST/'ruffle')
    shutil.copytree(phet_library.CACHE, DEST/'phet-cache')
    (DEST/'phet-manifest.json').write_text(json.dumps({'simulations':phet_library.CATALOG,'available':available},ensure_ascii=False),encoding='utf-8')
    (DEST/'.nojekyll').touch()
    print(f'Built {DEST} with {len(available)} PhET simulations.')


if __name__ == '__main__':
    main()
