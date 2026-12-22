# Contributing to Lexpo

Lexpo welcomes contributions from students, educators, researchers, engineers, and software developers. You can contribute experimental models, numerical improvements, translations, accessible interfaces, documentation, bug reports, and new equipment.

## Find something to work on

- Browse [open issues](https://github.com/vaibhavkr2008/Lexpo/issues) and [discussions](https://github.com/vaibhavkr2008/Lexpo/discussions).
- Open an issue for a reproducible bug or a proposed experiment. For a substantial change, discuss the design with maintainers before investing in a large implementation.
- Follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report security concerns according to the [Security Policy](SECURITY.md).

## Development setup

1. Fork [Lexpo](https://github.com/vaibhavkr2008/Lexpo) and clone your fork.
2. Install Python 3.12 or later, Rust with Cargo, and Node.js 22 or later for the browser build.
3. Install dependencies and start the local laboratory.

   ```sh
   python -m pip install -r requirements.txt
   python lexpo.py
   ```

4. Create a feature branch from `main`.

   ```sh
   git switch -c feature/your-change
   ```

5. Open `http://127.0.0.1:8118` for local testing.

For the WebAssembly edition, run `rustup target add wasm32-unknown-unknown`, then `python build_pages.py`. The full build downloads the browser runtimes and the original PhET assets. The `site-build/` folder contains the produced website.

## Project structure

| Path | Responsibility |
| --- | --- |
| `engine/` | Rust optical and numerical simulation engine |
| `science.py`, `experiments.py` | Mathematical models, experiments and analysis |
| `labchem.py` | Configurable chemistry bench and equipment operations |
| `lexpo.py` | Local HTTP service |
| `web/` | Laboratory interface, visualizations and browser runtime |
| `client/`, `database/` | Account client and database schema |
| `build_pages.py`, `phet_library.py` | Static build and simulation cache |

## Validate your changes

Run the relevant checks before opening a pull request.

```sh
cargo test --locked
cargo build --lib --release --target wasm32-unknown-unknown --locked
python -m compileall -q lexpo.py science.py experiments.py labchem.py build_pages.py phet_library.py
npm ci
npm run bundle:auth
```

Test the affected experiment in Easy and Advanced mode where applicable. Include screenshots for visual changes or before-and-after measurements for numerical changes. For scientific models, document the equations, units, assumptions, references, applicable range, and expected benchmark results. Preserve existing projects' ability to load when changing a saved-data format.

Use local projects or a dedicated development database for account-related changes. Keep credentials, private experiment data, personal information and downloaded build outputs out of commits and issue attachments.

## Pull requests

- Keep a pull request focused on one change and use a descriptive title.
- Explain the problem, implementation, and validation. Link related issues.
- Include the source and license for third-party material. The [third-party notices](THIRD_PARTY_NOTICES.md) describe the licenses already used by Lexpo.
- Address review feedback and allow the automated checks to finish.

By submitting your original contributions, you agree to make them available under Lexpo's [MIT License](LICENSE). Retain any applicable notices when contributing third-party material you have permission to share.
