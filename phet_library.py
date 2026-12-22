"""Local copies of the official, unmodified PhET regular HTML simulations."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from html.parser import HTMLParser
import json
from pathlib import Path
import shutil
import subprocess
import threading
import time
from urllib.parse import parse_qsl, urljoin
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
CATALOG = json.loads((ROOT / 'web' / 'phet-catalog.json').read_text(encoding='utf-8'))
CACHE = ROOT / 'web' / 'phet-cache'
LOCKS = {entry['id']: threading.Lock() for entry in CATALOG}


def local_path(entry):
    extension = '.html' if entry['kind']=='html5' else '.swf' if entry['kind']=='flash' else '.jar'
    return CACHE / (entry['id'] + extension)


def available():
    return [entry['id'] for entry in CATALOG if local_path(entry).is_file()]


class FlashParameters(HTMLParser):
    def __init__(self):
        super().__init__()
        self.values = {}

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == 'param' and attrs.get('name','').lower() == 'flashvars':
            self.values = dict(parse_qsl(attrs.get('value',''), keep_blank_values=True))


def cache_flash_parameters(entry):
    path = CACHE / (entry['id']+'.flash.json')
    if not path.exists():
        req = Request(entry['download'], headers={'User-Agent':'Mozilla/5.0'})
        with urlopen(req, timeout=20) as response:
            parser = FlashParameters()
            parser.feed(response.read().decode('utf-8','replace'))
        path.write_text(json.dumps(parser.values,ensure_ascii=False), encoding='utf-8')


def download(identifier):
    entry = next((sim for sim in CATALOG if sim['id']==identifier),None)
    if not entry:
        raise ValueError('Unknown PhET simulation.')
    path = local_path(entry)
    with LOCKS[identifier]:
        if path.is_file() and path.stat().st_size > 1024:
            if entry['kind']=='flash':cache_flash_parameters(entry)
            return {'id':identifier,'bytes':path.stat().st_size,'url':'/phet-cache/'+path.name}
        CACHE.mkdir(parents=True,exist_ok=True)
        url=entry['download'] if entry['kind']!='flash' else urljoin(entry['download'], entry['id']+'.swf')
        if not url.startswith('https://phet.colorado.edu/sims/'):
            raise ValueError('Unrecognized simulation download address.')
        last_error=None
        for attempt in range(3):
            try:
                req=Request(url,headers={'User-Agent':'Mozilla/5.0','Accept':'text/html'})
                with urlopen(req,timeout=60) as response:
                    data=response.read(50_000_001)
                valid = (b'<html' in data[:1500].lower() if entry['kind']=='html5' else data[:3] in (b'FWS',b'CWS',b'ZWS') if entry['kind']=='flash' else data[:2]==b'PK')
                if len(data)>50_000_000 or len(data)<1024 or not valid:
                    raise ValueError('Unexpected simulation file format or size.')
                tmp=path.with_suffix('.tmp')
                tmp.write_bytes(data)
                tmp.replace(path)
                if entry['kind']=='flash':cache_flash_parameters(entry)
                return {'id':identifier,'bytes':len(data),'url':'/phet-cache/'+path.name}
            except (ValueError,OSError) as error:
                last_error=error
                if attempt<2: time.sleep(1+attempt)
        raise ValueError(f'Unable to download {entry["title"]}: {last_error}')


def launch_java(identifier):
    entry=next((e for e in CATALOG if e['id']==identifier and e['kind'] in ('java','java-online')),None)
    if not entry:raise ValueError('Select a Java simulation.')
    download(identifier)
    java=shutil.which('javaw') or shutil.which('java')
    if not java:raise ValueError('A compatible Java desktop runtime is required.')
    process=subprocess.Popen([java,'-jar',str(local_path(entry))],cwd=CACHE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        code=process.wait(timeout=1.2)
    except subprocess.TimeoutExpired:
        return {'started':True}
    if code:raise ValueError('The simulation exited. Try its browser player or a Java 8 runtime.')
    return {'started':True}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description='Cache official PhET physics simulations for personal offline use')
    parser.add_argument('--html-only',action='store_true')
    args=parser.parse_args()
    entries=[x for x in CATALOG if not args.html_only or x['kind']=='html5']
    totals=0;failed=[]
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures={pool.submit(download,s['id']):s for s in entries}
        for future in as_completed(futures):
            entry=futures[future]
            try:
                info=future.result();totals+=info['bytes'];print(f'{entry["id"]}: {info["bytes"]:,} bytes',flush=True)
            except Exception as error:
                failed.append(entry['id']);print(f'FAILED {entry["id"]}: {error}',flush=True)
    print(f'Cached {len(entries)-len(failed)}/{len(entries)} simulations, {totals/1e6:.1f} MB. Missing: {failed}',flush=True)
