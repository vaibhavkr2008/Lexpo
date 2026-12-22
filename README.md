# Lexpo

[![MIT License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Contributor checks](https://github.com/vaibhavkr2008/Lexpo/actions/workflows/checks.yml/badge.svg)](https://github.com/vaibhavkr2008/Lexpo/actions/workflows/checks.yml)
[![Deploy GitHub Pages](https://github.com/vaibhavkr2008/Lexpo/actions/workflows/pages.yml/badge.svg)](https://github.com/vaibhavkr2008/Lexpo/actions/workflows/pages.yml)

Lexpo is a local, browser-based experimental laboratory. The application runs on your own computer with a Rust simulation engine and a Python mathematical and numerical engine. The built-in laboratory runs offline. The PhET library also supports cached offline simulations.

The [GitHub Pages edition](https://vaibhavkr2008.github.io/Lexpo/) runs the same Rust engine using WebAssembly and the same Python experiment models using Pyodide, with calculations in a browser worker. It includes the full experiment library and original PhET simulation files. Desktop Java simulations are downloadable from the hosted edition; where available, PhET's browser-based Java player can also be opened.

**[Open Lexpo](https://vaibhavkr2008.github.io/Lexpo/)** · [Contribute](CONTRIBUTING.md) · [Report a bug](https://github.com/vaibhavkr2008/Lexpo/issues/new/choose) · [Join the discussion](https://github.com/vaibhavkr2008/Lexpo/discussions)

## Run locally

- Install Python 3.10 or later, NumPy (`python -m pip install -r requirements.txt`) and a stable Rust toolchain (with Cargo).
- On Windows, double-click `Launch Lexpo.cmd`.
- Alternatively, run `python lexpo.py` from the project directory.

Lexpo builds its Rust engine and opens the workspace at `http://127.0.0.1:8118`. Keep the terminal open while experimenting. If the port is already occupied, use `python lexpo.py --port 8119`.

To build the static edition locally, install the Rust `wasm32-unknown-unknown` target and run `python build_pages.py`. The build produces `site-build/`, which includes the browser runtime and cached simulation assets. The GitHub Pages workflow builds and deploys this directory on pushes to `main`.

## Experiments available in version 0.5

| Workspace | Capabilities |
| --- | --- |
| Optics | Configurable ray sources, lenses and custom geometry, mirrors, prisms, waveguides, directional couplers, polarization splitters and rotators, angular filters, neutral-density filters, baffles, Fresnel reflections, material absorption, directional detectors and optical parameter sweeps. |
| Mechanics | Projectile motion with gravity, quadratic air resistance, air density, wind, mass, drag coefficient, cross-sectional area and ground restitution. |
| Chemistry | Configurable wet laboratory with movable glassware, 32 stock chemicals, custom solutes, instruments, titration, precipitation, filtration, gas collection, calorimetry, spectroscopy and electrochemical cells. Includes first-order, bimolecular and reversible kinetics in a separate workspace. |
| Mathematics | Evaluate formulas, define variables and constants, graph functions, and assign a computed value to an experiment parameter. |
| Experiment library | All 52 experiments from the Light Experiments Sandbox Guide, with adjustable model inputs, equipment lists, detector plots or images, parameter sweeps and measurement CSV export. |
| NETRA | Directional output coupler, field angle, eye relief, horizontal pupil collection, clear transmission and an assumed world-side leakage budget. Geometry, eyebox and observer views. |
| Engineering | Gaussian beams, imaging MTF, electrical RC filters, cantilever deflection, transient heat transfer and pipe flow. |
| PhET | 190 entries across physics, chemistry, biology, Earth and space science, and mathematics. 129 HTML5 files, 53 Java JARs and 8 Flash SWFs are cached locally. |

Select an element on the optical bench or in the object list to edit its properties. Custom lenses use two editable signed parabolic surface profiles, and custom polygons accept arbitrary vertex pairs. The bench also includes beam splitters, transmission filters, linear polarizers, curved mirrors, ray-grating orders and waveguides. Use 2D mode to move the elements and 3D mode to orbit the scene. Simulations update when parameters change.

### Build and research your own optical system

Open **Optics** and switch to **Advanced** to access the complete optical component inventory. Choose **Empty bench** to start from scratch, add sources and components, drag them into position, and enter dimensions and angles in the inspector. The fit control frames the setup, including millimetre-scale optics. Scroll to zoom and Shift-drag to pan. Use **Equations** to define geometry, a spatial refractive-index field, or parameter laws.

The **NETRA PrivateView bench** preset supplies a 40 mm model waveguide with an injected 530 nm green beam, four editable output couplers, an absorbing end stop, a 4 mm pupil detector at 18 mm eye relief, and a separate world-facing detector. The initial 2D design is a starting point for investigating eye collection and outward leakage, with idealized coupler efficiencies supplied as adjustable parameters.

Use **Optical research & sweeps** to vary an object's position, size, rotation, refractive index, absorption, coating, optical coupling, or other supported property. Select a primary and optional comparison detector to plot received power, spot width, angular spread, or hit count. Each completed sweep records its original setup and sampled results in the project. Export the measurements as CSV or apply a sample to the editable bench.

Suggested NETRA study sequence:

1. Sweep the pupil's X position across the proposed horizontal eyebox. Compare collection across the range.
2. Sweep the pupil's Y position to vary eye relief. Rotate or reposition the world-side detector to sample other observation geometries.
3. Sweep output deflection, extraction fraction, coating reflectance scale, and counter-directed leakage. These parameters are phenomenological inputs for comparing design sensitivity.
4. Add angular filters, mirrors, absorbers, source polarization and polarizing beam splitters, and repeat the same measurement sequence. If investigating multiple light sources, select the source channel at each detector to measure its own contribution.
5. Check convergence by increasing emitted ray count and lowering the ray power cutoff. Reduce the interaction limit or sampling density if the ray budget is reached and compare any changed results.

Fresnel ghost tracing creates reflected branches with the averaged s/p dielectric power reflectance. The residual reflectance control scales subcritical interface reflection, while bulk absorption uses the Beer–Lambert exponential law. A positive coating thickness enables a lossless single-layer thin-film interference model. For example, a quarter-wave layer on glass can be investigated by sweeping its thickness and refractive index at 530 nm, using residual reflectance scale 1. Interfaces with evanescent fields inside the film fall back to the bare-interface model. The directional coupler is an approximate three-way power splitter with a user-defined deflection and opposite-direction leakage. The model does not resolve physical microstructure, coherent wavefronts between arbitrary components, two-dimensional pupil expansion, image legibility, or out-of-plane escape. Prototype measurements and optical engineering validation remain necessary for assessing real NETRA privacy and safety. See [Fresnel equations](https://www.rp-photonics.com/fresnel_equations.html), [thin-film coating design](https://www.comsol.com/blogs/modeling-thin-dielectric-films-in-optics) and [waveguide-based AR display design and challenges](https://link.springer.com/article/10.1186/s43593-023-00057-z).

Save preserves the current project in browser storage on this computer. Export produces a JSON file that can be imported in another Lexpo session.

### Easy and Advanced interfaces

Easy mode shows student-friendly sliders, instructions, starter equipment and experiments with the same underlying numerical models. Advanced mode exposes the entire component library, numerical settings, equation controls and instrument measurements. Switch modes at any time without resetting the current experiment.

### Equation workbench

Open **Equations** in Advanced mode or use the **ƒx** control beside a numerical parameter. For example:

- Link a source's rotation to `base + 15*sin(2*pi*t)` and animate the equation clock.
- Link the lens position to `base + speed*t`, with `speed = 20` in the shared variables.
- Define a custom lens using `-w-25*(1-u^2)` and `w+15*(1-u^2)` for its two local surfaces.
- Generate an arbitrary closed polygon using `w*cos(u)` and `h*sin(u)` for local x and y over 0 to 2*pi.
- Enable a graded-index field with `1.42 - 0.14*v^2` or `1.35 + 0.16*v` and observe curved ray paths. The index is sampled on a two-dimensional grid and interpolated by the Rust ray engine, which integrates the geometric-optics ray equation. The field has an adjustable taper to the ambient index at its boundary.
- Define acceleration laws such as `dragx - 0.8*x` and `-gravity + dragy` for custom motion, or specify a chemical rate law such as `k*a*b`.

Equation bindings run in list order using the base project values and previously evaluated aliases such as `object_2_angle` and `mechanics_speed`. Lengths in the optical bench are millimetres, and time is seconds. Formulas are evaluated by a restricted mathematical-expression interpreter, not arbitrary executable code. The solver uses finite grids and integration steps, so high-gradient index fields, sharp geometry and stiff dynamics require checking numerical convergence. The ray model remains two-dimensional, even with the 3D scene view.

Select a detector to view relative received power, hit count, spot centroid and RMS spot width. The measurements use weighted geometric ray impacts; they do not model optical phase or sensor electronics. Export its hits and wavelengths as CSV.

### Chemistry laboratory

Open **Chemistry** and choose a prepared experiment or an empty laboratory. Add equipment from the inventory and arrange it on the bench. Select a vessel to prepare a stock solution, add a dry reagent or add an indicator. Transfers conserve the sample's volume and constituent amounts. A funnel retains precipitated solids while transferring liquid, and a burette records a sequence of pH readings during titration. Add a hot plate, gas syringe, spectrometer, voltmeter or other measuring instrument to perform the corresponding operations. The Data view displays titration curves, spectra and measurement history; export the readings as CSV.

Advanced mode allows new model solutes with adjustable molar mass, density and optical properties, and custom stoichiometric reactions between those solutes with a specified conversion and reaction enthalpy. The lab state, inventory, measurements and custom definitions are stored with the project. The **Reaction kinetics** workspace provides time-dependent concentration and custom rate-law experiments.

The bench uses ideal aqueous charge and component balances, acid dissociation constants at 25 °C, a finite set of ideal solubility products, limiting conductivity estimates, representative absorption bands and a lumped heat-transfer model. Electrochemical readings use metal/ion reduction potentials and the Nernst equation for two half-cells at open circuit. Activity coefficients, complex formation, electrode kinetics, and general reaction prediction are outside this model. Measurements at concentrated or strongly nonideal conditions should be treated as qualitative. Reference material includes [acid–base titration](https://openstax.org/books/chemistry-2e/pages/14-7-acid-base-titrations), [solubility equilibria](https://openstax.org/books/chemistry-2e/pages/15-summary) and [electrochemical cell potentials](https://openstax.org/books/chemistry-2e/pages/17-4-potential-free-energy-and-equilibrium).

### Named projects and accounts

Projects can be saved, opened, renamed, duplicated as a copy, or removed in the project manager. Local storage stays on the device. Online projects use a Neon database with per-user Row-Level Security, and its authentication client runs in the browser. Email accounts require verification. GitHub sign-in requires an OAuth provider registered in Neon Auth, and its registration for the hosted instance remains pending. OAuth client secrets belong in the provider's server-side settings. The schema is available in `database/schema.sql`.

Reference materials for the new models and infrastructure include [gradient-index ray propagation](https://www.mdpi.com/2673-3269/7/4/55), the [Neon Data API security model](https://neon.com/docs/data-api/access-control), and [GitHub's OAuth authorization flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps).

## Simulation model

The Rust optical engine uses 2D geometric ray tracing, Snell's law, wavelength-dependent refractive indices, specular reflection, total internal reflection, bulk absorption and optional Fresnel reflection branches. Explicit beam splitters branch into reflected and transmitted rays; ideal gratings generate directional orders, and polarizers track a linear polarization angle with Malus's law. The 3D optical view extrudes geometry to illustrate the same planar experiment. Wave-optics experiments use separate scalar analytical and numerical models in the Experiment library. Out-of-plane optics, vector electromagnetic wave propagation, coherent coupling between custom bench components, and arbitrary 3D materials are outside these models. Length and wavelength are shown in millimetres and nanometres.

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
- `labchem.py` — configurable aqueous laboratory, solution chemistry, instruments and bench operations.
- `phet_library.py` — official simulation cache and Java launching.
- `web/` — interactive desktop-style interface and canvas visualization.

## Community and licensing

Contributions from anyone interested in science, engineering or education are welcome. Start with the [contribution guide](CONTRIBUTING.md), browse [issues](https://github.com/vaibhavkr2008/Lexpo/issues), or share experiment ideas in [discussions](https://github.com/vaibhavkr2008/Lexpo/discussions). Review the [code of conduct](CODE_OF_CONDUCT.md), [data and privacy information](PRIVACY.md), and report vulnerabilities privately using the [security policy](SECURITY.md).

Lexpo's original software is open source under the [MIT License](LICENSE). Third-party runtimes, PhET simulations and contributed educational material have their own license terms, listed in [Third-party notices](THIRD_PARTY_NOTICES.md). To cite Lexpo in research or teaching, see [CITATION.cff](CITATION.cff).
