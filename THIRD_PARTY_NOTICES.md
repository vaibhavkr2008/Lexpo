# Third-party notices

Lexpo's original source code and documentation are available under the [MIT License](LICENSE). Third-party programs, runtime libraries, and material retain their respective copyright notices and license terms.

## Simulations and educational material

- **PhET Interactive Simulations, University of Colorado Boulder** — [PhET website](https://phet.colorado.edu). The original regular HTML simulation files are distributed under [CC BY-NC 4.0 and PhET's terms](https://phet.colorado.edu/en/licensing/). The cached files have been obtained from PhET and are used unmodified. Commercial redistribution of these files requires the appropriate rights from PhET.
- PhET legacy Java and Flash programs are subject to the applicable [legacy Java/Flash license terms](https://phet.colorado.edu/en/licensing/java), including any simulation-specific exceptions. See each program's own license information.
- `web/guide.json` contains educational material derived from the Light Experiments Sandbox Guide supplied to the project. The rights in any original third-party text remain with its copyright holders. The MIT license applies to Lexpo's implementation of the experiment models.

## Software dependencies

| Component | License and upstream project |
| --- | --- |
| Pyodide | [MPL-2.0](https://github.com/pyodide/pyodide/blob/main/LICENSE) and its included runtime licenses |
| CPython | [Python Software Foundation License](https://docs.python.org/3/license.html) and included notices |
| NumPy | [BSD-3-Clause](https://github.com/numpy/numpy/blob/main/LICENSE.txt) and included library licenses |
| Ruffle | [MIT / Apache-2.0](https://github.com/ruffle-rs/ruffle), with license files included in the browser package |
| Neon JavaScript SDK | [Apache-2.0](https://github.com/neondatabase/neon-pkgs), with dependencies identified by `package-lock.json` |
| esbuild (build tool) | [MIT](https://github.com/evanw/esbuild/blob/main/LICENSE.md) |

The repository's dependency manifests and lockfiles identify the installed packages. The Pages build includes this notice, the Lexpo license, available npm dependency license files under `licenses/`, the Pyodide and CPython licenses under `pyodide/`, the NumPy wheel with its license files, and the Ruffle package with its licenses. Keep these upstream notices with redistributed dependencies and generated builds. PhET simulations and browser runtime assets are obtained separately during a full Pages build.
