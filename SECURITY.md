# Security policy

## Supported versions

Security fixes are developed on the current `main` branch and released through the official GitHub Pages build. The currently supported version is 0.5.x.

## Report a vulnerability

Use GitHub's [private vulnerability reporting form](https://github.com/vaibhavkr2008/Lexpo/security/advisories/new). The repository maintainers will receive the report privately and assess the impact, reproduction and potential fix.

Include the impacted component and version, the conditions necessary to reproduce the issue, the potential impact, and a minimal sanitized proof of concept if available. Describe any known mitigation.

Please keep exploitable details and sensitive user data out of public issues, pull requests and discussions. Coordinate disclosure with the maintainers so users have an opportunity to update.

## Scope

- Lexpo's local HTTP server, Rust engine, Python models and browser interface.
- User authentication, access control and project storage in the official hosted edition.
- Build and deployment configuration, and dependencies used by Lexpo.

For vulnerabilities in upstream software, report to the relevant upstream project and notify Lexpo if its integration is affected. For ordinary bugs, including numerical discrepancies that do not create a security vulnerability, use the [issue tracker](https://github.com/vaibhavkr2008/Lexpo/issues).

When testing, use projects and accounts you control and minimize access to other users' data. Avoid denial-of-service testing against the shared public service.
