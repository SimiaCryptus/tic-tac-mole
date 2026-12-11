# Contributing

Thanks for your interest in improving this game! Contributions of every size are welcome — whether you are fixing a typo, balancing gameplay, adding a theme, or opening an issue with a rough idea.

> **No coding background required:** Non-coders opening issues with gameplay ideas, balance feedback, or bug reports are just as welcome as pull requests.

## Quick Contribution Walkthrough

1. **Fork** the repository on GitHub and clone your fork locally:
   ```bash
   git clone https://github.com/<your-username>/<repo>.git
   cd <repo>
   ```
2. **Run setup** (checks Node.js 20+ and installs dev tools):
   ```bash
   ./setup
   ```
3. **Create a branch** for your change:
   ```bash
   git checkout -b my-tweak
   ```
4. **Play & iterate locally:**
   ```bash
   ./serve
   ```
5. **Run the full quality gate** before committing:
   ```bash
   ./check
   ```
   This verifies formatting, linting, theme/audio assets (if present), unit tests with coverage, and a standalone production build.
6. **Push and open a Pull Request** back to `main`. GitHub Actions will automatically run `./check` and report the result on your PR.

## Documentation Guidelines

- **`README.md`** is for developers, forkers, and contributors.
- **`COGNOTIK.md`** is the player-facing arcade introduction shown on Cognotik Games. When adding new player-visible features, keep `COGNOTIK.md` warm, plain-spoken, and free of technical jargon.
