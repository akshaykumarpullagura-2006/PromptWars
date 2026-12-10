# Contributing to ReliefSwarm

## Workflow
1. Branch from `main` using a descriptive branch name.
2. Follow **Conventional Commits** (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `ci:`, `chore:`).
3. Keep all domain logic pure and unit-tested in `src/lib/domain/`.
4. Never commit `.env`, `.env.secrets`, or API keys.

## Quality Checks
```bash
npm ci
npm run lint
npm run typecheck
npm run test:coverage
npm run build
npm run test:e2e
```
