# Project Rules

These rules are mandatory for every agent working in this repository.

## 1. Never end sessions

- Do not quit, restart, or kill the running Pulse Overlay app or Electron processes.
- Do not close or log out web-session windows (MAX, Telegram, VK, WhatsApp).
- Do not call `app.quit`, `logoutWebSession`, session cleanup, or equivalent unless the user explicitly asks.
- Do not restart the app to test changes while a user session is running; build and test without terminating the live session where possible.
- Never terminate the current agent/chat session voluntarily.

## 2. Always commit

Every coherent change must be committed before reporting it as done.

- Run the relevant checks first (`npm run typecheck`, `npm run build`).
- Commit all tracked source/docs changes with a clear Conventional Commit message.
- Leave the working tree clean after every task.
- Do not push unless explicitly requested; report the commit hash and branch.
- Keep the stable baseline available: `main` / tag `stable-before-tabs`.
