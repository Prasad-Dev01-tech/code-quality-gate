# Code Quality Gate

A small, offline checker for common project health signals. It helps review code written by a person or an AI coding assistant, without sending source code to an AI service. It is a learning tool, not a complete security scanner.

## Browser demo

Open the static demo in `site/index.html` or visit <https://prasad-dev01-tech.github.io/code-quality-gate/>. Choose a project folder and run the browser check. It reads selected files on your device; it does not upload their contents.

![Code Quality Gate browser demo](screenshots/code-quality-gate-demo.png)

The browser demo supports up to 100 relevant files and 1 MB of source files per scan. It checks the same lightweight signals as the command-line tool. Local browser access is useful for a quick review; the CLI is better for scanning larger folders.

## Run it

Node.js 20 or newer is required. No packages or API keys are needed.

```powershell
node scan.js "C:\path\to\your-project"
```

To print JSON instead of a readable report:

```powershell
node scan.js "C:\path\to\your-project" --json
```

Run its own checks with:

```powershell
node --test
```

## What it checks

- Whether `package.json` defines test and lint scripts.
- Whether `.env` is listed in `.gitignore`.
- Common credential-like text patterns (the matching value is never printed).
- `console.log` and TODO/FIXME markers in JavaScript and TypeScript files.

The checker does not execute a scanned project's scripts and does not send its source anywhere. Pattern checks can miss problems or flag harmless text; review each finding yourself.

## Project structure

- `scan.js` walks a project, gathers findings, and prints the report.
- `test/scan.test.js` checks representative results using Node's built-in test runner.
- `site/` contains the private, browser-only version for the online demo.

## Interview explanation

“I built a dependency-free Node.js tool that scans JavaScript and TypeScript projects for basic quality and secret-handling signals. It summarizes test/lint setup, checks whether environment files are ignored, and reports heuristic findings without printing credential values or executing the target project's code.”
