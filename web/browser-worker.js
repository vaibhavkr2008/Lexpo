'use strict';

import {loadPyodide} from './pyodide/pyodide.mjs';

let enginePromise;
let pythonPromise;
let experimentsPromise;
let queue = Promise.resolve();
const revision = new URL(self.location.href).searchParams.get('v');

async function fetchRuntime(name) {
  const url = new URL(name, self.location.href);
  if (revision) url.searchParams.set('v', revision);
  const response = await fetch(url);
  if (!response.ok) throw Error(`Could not load ${name} (${response.status}).`);
  return response;
}

async function loadRust() {
  if (!enginePromise) enginePromise = (async () => {
    const response = await fetchRuntime('lexpo_engine.wasm');
    if (!response.ok) throw Error('Could not load the Rust engine.');
    const result = await WebAssembly.instantiate(await response.arrayBuffer());
    return result.instance.exports;
  })().catch(error => { enginePromise=null; throw error; });
  return enginePromise;
}

async function loadPython() {
  if (!pythonPromise) pythonPromise = (async () => {
    const python = await loadPyodide({indexURL: new URL('pyodide/', self.location.href).href});
    const rust = await loadRust();
    const [source, laboratory] = await Promise.all([fetchRuntime('science.py').then(r=>r.text()),fetchRuntime('labchem.py').then(r=>r.text())]);
    python.FS.writeFile('/home/pyodide/science.py', source);
    python.FS.writeFile('/home/pyodide/labchem.py', laboratory);
    python.registerJsModule('lexpo_web', {
      rust_text: input => {
        const bytes = new TextEncoder().encode(input);
        const pointer = rust.input_buffer(bytes.length);
        new Uint8Array(rust.memory.buffer, pointer, bytes.length).set(bytes);
        const status = rust.simulate();
        const output = new TextDecoder().decode(new Uint8Array(rust.memory.buffer, rust.output_buffer(), rust.output_length()));
        return status ? 'ERROR\n' + output : output;
      }
    });
    python.runPython(`
import sys
sys.path.insert(0, '/home/pyodide')
import json, math, science, labchem
from lexpo_web import rust_text

def rust_rows(command):
    output = rust_text(command)
    if output.startswith('ERROR\\n'):
        raise ValueError(output.split('\\n', 1)[1])
    rows = [[float(value) for value in line.split()] for line in output.splitlines()]
    if any(not math.isfinite(value) for row in rows for value in row):
        raise ValueError('Simulation exceeded its numerical range')
    return rows

def browser_dispatch(path, payload):
    data = json.loads(payload)
    if path == '/api/optics': result = science.optics(data, rust_rows)
    elif path == '/api/mechanics': result = science.mechanics(data, rust_rows)
    elif path == '/api/formula': result = science.formula(data)
    elif path == '/api/chemistry': result = science.chemistry(data)
    elif path == '/api/equations': result = science.resolve_equations(data)
    elif path == '/api/laboratory/catalog': result = labchem.catalog()
    elif path == '/api/laboratory/action': result = labchem.action(data)
    elif path == '/api/laboratory/spectrum': result = labchem.spectrum(data)
    elif path == '/api/experiments': result = experiments.catalog()
    elif path == '/api/experiment': result = experiments.run_experiment(data)
    elif path == '/api/sweep': result = experiments.sweep(data)
    else: raise ValueError('Unknown experiment endpoint')
    return json.dumps(result, allow_nan=False)
`);
    return python;
  })().catch(error => { pythonPromise=null; throw error; });
  return pythonPromise;
}

async function loadExperiments(python) {
  if (!experimentsPromise) experimentsPromise = (async () => {
    await python.loadPackage('numpy');
    const [source, guide] = await Promise.all([fetchRuntime('experiments.py').then(r=>r.text()),fetchRuntime('guide.json').then(r=>r.text())]);
    if (!python.FS.analyzePath('/home/pyodide/web').exists) python.FS.mkdir('/home/pyodide/web');
    python.FS.writeFile('/home/pyodide/experiments.py', source);
    python.FS.writeFile('/home/pyodide/web/guide.json', guide);
    python.runPython('import experiments');
  })().catch(error => { experimentsPromise=null; throw error; });
  await experimentsPromise;
}

async function compute({id, path, data}) {
  try {
    const python=await loadPython();
    if (['/api/experiments','/api/experiment','/api/sweep'].includes(path)) await loadExperiments(python);
    const dispatch=python.globals.get('browser_dispatch');
    try { self.postMessage({id, result:JSON.parse(dispatch(path,JSON.stringify(data)))}); }
    finally { dispatch.destroy(); }
  } catch(error) { self.postMessage({id,error:error.message || String(error)}); }
}

self.addEventListener('message', event => { queue=queue.then(()=>compute(event.data)); });
