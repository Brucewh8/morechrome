# MoreChrome MCP Service

This folder contains a lightweight MCP-compatible JSON-RPC service for controlling MoreChrome profiles.

## Run locally

From the repository root:

```bash
cd backend
npm run mcp:start
```

Default endpoint:

- `POST http://127.0.0.1:39200/mcp`
- Health: `GET http://127.0.0.1:39200/health`

## Exposed tools

1. `list_profiles`
2. `launch_profile`
3. `run_task_via_cdp`
4. `close_profile`

## Notes

- MCP service calls backend APIs at `MORECHROME_API_BASE` (default `http://127.0.0.1:3001/api`).
- In packaged macOS app, MCP service is auto-started by the native launcher.
