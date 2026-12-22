# Lexpo

Lexpo is a local, browser-based experimental laboratory. The application runs on your own computer with a Rust simulation engine and a Python mathematical and numerical engine. The built-in laboratory runs offline. The PhET library also supports cached offline simulations.

The [GitHub Pages edition](https://vaibhavkr2008.github.io/Lexpo/) runs the same Rust engine using WebAssembly and the same Python experiment models using Pyodide, with calculations in a browser worker. It includes the full experiment library and original PhET simulation files. Desktop Java simulations are downloadable from the hosted edition; where available, PhET's browser-based Java player can also be opened.

## Run locally

- Install Python 3.10 or later, NumPy (`python -m pip install -r requirements.txt`) and a stable Rust toolchain (with Cargo).
- On Windows, double-click `Launch Lexpo.cmd`.
- Alternatively, run `python lexpo.py` from the project directory.

Lexpo builds its Rust engine and opens the workspace at `http://127.0.0.1:8118`. Keep the terminal open while experimenting. If the port is already occupied, use `python lexpo.py --port 8119`.

To build the static edition locally, install the Rust `wasm32-unknown-unknown` target and run `python build_pages.py`. The build produces `site-build/`, which includes the browser runtime and cached simulation assets. The GitHub Pages workflow builds and deploys this directory on pushes to `main`.

## Experiments available in version 0.2

| Workspace | Capabilities |
| --- | --- |
| Optics | Parallel and divergent ray sources, individual visible wavelengths and white light, convex and concave lenses, custom lens profiles and glass polygons, prisms, mirrors, detectors and apertures. |
| Mechanics | Projectile motion with gravity, quadratic air resistance, air density, wind, mass, drag coefficient, cross-sectional area and ground restitution. |
| Chemistry | Idealized first-order, bimolecular and reversible reaction kinetics, concentration curves, and temperature-dependent forward rate constants. |
| Mathematics | Evaluate formulas, define variables and constants, graph functions, and assign a computed value to an experiment parameter. |
| Experiment library | All 52 experiments from the Light Experiments Sandbox Guide, with adjustable model inputs, equipment lists, detector plots or images, parameter sweeps and measurement CSV export. |
| NETRA | Directional output coupler, field angle, eye relief, horizontal pupil collection, clear transmission and an assumed world-side leakage budget. Geometry, eyebox and observer views. |
| Engineering | Gaussian beams, imaging MTF, electrical RC filters, cantilever deflection, transient heat transfer and pipe flow. |
| PhET | 125 official physics simulation entries, including all 114 distinct simulation pages in the current physics filter. 74 regular HTML5 files, 45 Java JARs and 6 Flash SWFs are cached locally. |

Select an element on the optical bench or in the object list to edit its properties. Custom lenses use two editable signed parabolic surface profiles, and custom polygons accept arbitrary vertex pairs. The bench also includes beam splitters, transmission filters, linear polarizers, curved mirrors, ray-grating orders and waveguides. Use 2D mode to move the elements and 3D mode to orbit the scene. Simulations update when parameters change.

Save preserves the current project in browser storage on this computer. Export produces a JSON file that can be imported in another Lexpo session.

## Simulation model

The Rust optical engine uses 2D geometric ray tracing, Snell's law, wavelength-dependent refractive indices, specular reflection, total internal reflection and approximate transmission loss. Explicit beam splitters branch into reflected and transmitted rays; ideal gratings generate directional orders, and polarizers track a linear polarization angle with Malus's law. The 3D optical view extrudes geometry to illustrate the same planar experiment. Wave-optics experiments use separate scalar analytical and numerical models in the Experiment library. Out-of-plane optics, vector electromagnetic wave propagation, coherent coupling between custom bench components, and arbitrary 3D materials are outside these models. Length and wavelength are shown in millimetres and nanometres.

The mechanics integration uses the fourth-order Runge–Kutta method and models drag in two dimensions. The spatial view shows the resulting planar trajectory in 3D. Mechanical quantities use SI units. Chemistry uses analytical concentration updates for idealized, well-mixed kinetic models, rather than molecular dynamics or a general chemical reaction predictor.

The formula engine handles real-valued arithmetic and an allowlist of mathematical functions. Variable values are numerical and use consistent units chosen by the experimenter. Formula assignment supports paths such as `mechanics.speed`, `chemistry.temperature`, `optics.ambient` or `selected.index`.

The Experiment library includes a statement of the model assumptions for each experiment. Simulated instrument samples can include seeded noise. Sweep any exposed independent parameter over a chosen interval and measure any of the model's output metrics. NETRA's leakage curve is a sensitivity analysis driven by a user-supplied leakage fraction and an assumed angular distribution, so physical prototype measurements are required to validate privacy and optical performance.

## PhET simulations and legacy playback

PhET Interactive Simulations, University of Colorado Boulder, https://phet.colorado.edu.

The original regular HTML simulation files are used unmodified under PhET's [noncommercial licensing terms](https://phet.colorado.edu/en/licensing/). The library is intended for personal, noncommercial use. The current [physics collection](https://phet.colorado.edu/en/simulations/filter?subjects=physics) and PhET's public metadata were used to build the catalog.

- Regular HTML5 simulations run in the embedded workspace from local files once cached.
- Java simulations can be launched from the inspector using an installed Java runtime. Some older software may need Java 8, and Java browser-player options depend on internet access.
- Flash packages run through the [Ruffle](https://ruffle.rs/) emulator. The original Flash agreement and any preferences remain under the experimenter's control. Ruffle is provided under the included MIT/Apache licenses. Individual versions may differ in playback compatibility.
- `python phet_library.py` restores official cached simulation files when needed. Ruffle web assets can be restored with the official `@ruffle-rs/ruffle` self-hosted package extracted into `web/ruffle/package`.

## Implementation

- `engine/main.rs` — dependency-free Rust numerical engine.
- `lexpo.py` — local HTTP interface, formula evaluator, and kinetic models.
- `experiments.py` — experiment model registry, calculations, instrument outputs and parameter sweeps.
- `phet_library.py` — official simulation cache and Java launching.
- `web/` — interactive desktop-style interface and canvas visualization.
