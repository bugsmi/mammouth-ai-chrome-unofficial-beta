# Mammouth AI for Chrome — unofficial beta

[Français](README.md) · **English**

> **Independent, unofficial, experimental community project in beta, built with the help of an AI.** It is not developed, endorsed or supported by Mammouth AI. It is provided without any warranty. Mammouth AI is a trademark of its owner; this project does not claim to represent the company.

Manifest V3 Chrome extension: chat with Mammouth AI from a side panel, read a page or several tabs, then interact with pages on your instructions.

<p align="center"><img src="docs/screenshot.png" alt="Side panel of the Mammouth AI for Chrome extension" width="351"></p>

## Features

- Streaming chat with `https://api.mammouth.ai/v1/chat/completions`, including tool calls.
- Models loaded from `/v1/models` or `/public/models`.
- API key stored in `chrome.storage.local` and sent only to `api.mammouth.ai`.
- Reads visible text, the current selection and several tabs; references to interactive elements.
- Clicks, forms, key presses, scrolling and navigation.
- Approval required before actions by default; optional autonomous mode for browser actions.
- Passwords, one-time codes and payment data are masked and blocked from being filled in.
- Page text is treated as untrusted content; protected Chrome pages are not accessible.
- Optional access to selected files and authorized folders from the options page. No command execution and no general disk access.

## Optional local file access

In the extension options, pick specific files or a folder. Chrome shows its native picker; no other location on the computer is accessible. Permissions can be revoked on the same page, and Chrome may ask to restore them after a restart.

- Folders are **read-only by default**. A separate button lets you explicitly pick a read/write folder.
- The agent can only list authorized folders; it rejects absolute paths, `..` and paths leaving the folder.
- Files larger than 5 MB are rejected. Only text is sent; binary files are not interpreted.
- Before each content read, the interface asks for a one-time approval stating that the text will be sent to the Mammouth API.
- Before each file write or overwrite, the interface asks for a one-time approval, even in autonomous mode. Permanent per-site approval is disabled for these operations.
- The extension cannot launch applications, run commands, inspect processes or access folders you did not choose.

## Installation

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. Open the options, enter your Mammouth API key, choose a model and click **Tester la connexion** (Test connection).
4. Click the extension icon to open the panel; default shortcut: `Alt+Shift+M`.

On Linux, the `scripts/installer-desktop.sh` script opens the required Chrome page. Loading an unpacked extension still requires a manual click from the user.

The extension interface is currently in French.

## Development and tests

Node.js 26+:

```sh
npm ci
npm test
npm run check
npm run e2e
npm run smoke
npm run package
```

The E2E test uses Chrome for Testing with local pages and fake endpoints. No user secret is included.

## Privacy and limitations

- The key in `chrome.storage.local` is not synced, but the extension does not encrypt it.
- Conversation history and keeping page excerpts are two separate options, both off by default. Local file names and contents from file tools are excluded from the persistent history.
- File and folder handles are stored locally in IndexedDB and limited to explicit selections.
- Access to `<all_urls>` is requested to allow reading several tabs.
- Clicks and typing are synthetic DOM events; some sites reject them.
- Check actions before any sending, purchase, publication or deletion.
- `keys/key.pem` is a private development key: never publish it or include it in an archive.

See [PRIVACY.md](PRIVACY.md) for the full privacy policy (in French).
