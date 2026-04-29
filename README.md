# MoreChrome

[中文说明](./README.zh-CN.md)

MoreChrome is a local multi-profile Chrome launcher with proxy management, per-profile runtime isolation, and a lightweight MCP service for automation workflows.

## Features

- Create, edit, launch, and delete independent browser profiles.
- Manage reusable proxy entries and attach them to profiles.
- Store profile data outside the repository by default.
- Expose a local MCP-compatible endpoint for profile automation.
- Package the app for Windows with Electron and for macOS with the native launcher script.

## Project Structure

```text
backend/   Express API, profile storage, browser launcher, MCP service
frontend/  React + Vite management panel
electron/  Windows desktop shell
macos/     macOS app launcher, icons, and packaging script
```

## Requirements

- Node.js 18+
- npm
- Google Chrome installed locally
- macOS or Windows for desktop packaging

## Local Development

Install dependencies:

```bash
npm install
npm --prefix backend install
npm --prefix frontend install
```

Start the backend and frontend separately:

```bash
npm --prefix backend start
npm --prefix frontend run dev -- --host 127.0.0.1 --port 4479
```

Then open [http://127.0.0.1:4479](http://127.0.0.1:4479).

On macOS you can also use:

```bash
./start.command
```

## Configuration

Committed defaults live in [`backend/config.json`](./backend/config.json). For machine-specific overrides, create `backend/config.local.json`, which is ignored by Git.

Example:

```json
{
  "profileDataDir": "~/morechrome",
  "executablePath": "/path/to/Google Chrome"
}
```

Chrome executable lookup order:

1. `MORECHROME_CHROME_PATH`
2. `backend/config.local.json`
3. `backend/config.json`
4. Platform default install paths
5. Puppeteer's bundled browser path

## Data and Privacy

- Runtime profile, proxy, and settings data are stored under `~/morechrome` by default, not inside the repository.
- The backend binds to loopback by default (`127.0.0.1`).
- Local override files such as `backend/config.local.json` are Git-ignored.
- Build artifacts, logs, cache files, and `node_modules` should stay out of version control.

## Packaging

Windows package:

```bash
npm run dist:win
```

macOS app bundle:

```bash
./macos/build_app.sh
```

## License

This project is licensed under [`AGPL-3.0-only`](./LICENSE).

- Commercial use is allowed.
- If you distribute modified versions, you must provide the corresponding source under AGPLv3.
- If you run a modified version for users over a network, you must also offer the corresponding source to those users.
- The software is provided without warranty.

## Repository Hygiene Before Push

This repository previously tracked generated assets and dependency folders. Before the first public push, remove them from the Git index while keeping local files:

```bash
git rm -r --cached backend/node_modules frontend/node_modules frontend/dist .DS_Store backend/.DS_Store macos/.DS_Store
```

Then review the staged changes and commit.
