# Contributing to Phoneify

Keep pull requests focused and describe how they affect customer, executive, admin, or deployment workflows. Read the applicable `AGENTS.md` before editing a project area.

## Before opening a pull request

- Do not include populated `.env` files, credentials, tokens, identity documents, or customer data.
- Treat frontend `VITE_*` variables as public values.
- Run `npm test` from the repository root for the mocked backend workflow suite and `npm run build` from `frontend/` for frontend changes. Run relevant syntax checks for backend or email-service JavaScript changes. The frontend `lint` script is a placeholder, not lint coverage.
- Update the relevant deployment or feature documentation when behavior or environment variable requirements change.
- Include any manual verification and known limitations in the pull request description.

Open an issue first for broad changes to authentication, data storage, deployment topology, or customer/admin workflows.
