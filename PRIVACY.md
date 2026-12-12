# Privacy — Mammouth AI for Chrome (independent beta)

**English** · [Français](PRIVACY.fr.md)

Last updated: December 12, 2026

*This is a translation of [PRIVACY.fr.md](PRIVACY.fr.md). If the two versions differ, the French version prevails.*

## Status and project owner

This extension is an independent, unofficial, experimental project built with the help of an AI. It is not developed, endorsed or supported by Mammouth AI. The owner publishing the repository must add their identity and a contact address here before distributing the extension to the public. Until these fields are filled in, this documentation is not a complete public privacy notice.

## Data stored locally

- The Mammouth API key is stored in the Chrome profile's `chrome.storage.local`. The extension restricts it to trusted extension pages; Chrome does not encrypt this value on the extension's behalf.
- By default, page text is not automatically attached to a message and conversation history is not kept after closing. The current conversation stays in the panel's memory while it is open.
- If the option « Conserver les conversations localement dans Chrome » (keep conversations locally in Chrome) is turned on, up to 80 messages are stored in `chrome.storage.local`. This option is off by default.
- Page excerpts read by tools are removed from saved results by default. The separate option « Conserver les extraits lus des pages » (keep page excerpts that were read) must also be turned on to keep them. File contents and file/folder names from local tools are always excluded from persistent history.
- Handles of explicitly chosen files/folders and the metadata of these selections are stored in the extension origin's IndexedDB, so they can be used later and revoked in the options. Chrome may require a new permission.
- The opaque identifier of a local selection and its relative path may appear in the in-memory conversation so the model can complete the action; file contents are removed from persisted results.
- Autonomous mode and allowed domains are stored in `chrome.storage.local`.

## Data sent to Mammouth AI

The extension sends HTTPS requests to `https://api.mammouth.ai` with the key as `Authorization: Bearer …`. It does not send this key to any other domain. Requests may include:

- the typed message, previous replies in the current conversation and the agent's system prompt;
- the title and URL of the active tab;
- page text only if the user turns on the corresponding option, or if the model calls a reading tool;
- selected text only if the user explicitly ticks « Joindre cette sélection à Mammouth » (attach this selection to Mammouth);
- local file names and contents only after a one-time approval request;
- results of browsing and interaction tools needed for the answer.

Mammouth's documentation states that prompts are sent to the chosen model and may be processed by model providers. Retention rules, subprocessors and processing may vary by model. See the [Mammouth privacy policy](https://info.mammouth.ai/docs/privacy-policy/) and the [privacy with model providers](https://info.mammouth.ai/docs/privacy-with-model-providers/) page. This project does not control logs and retention on Mammouth's or the model provider's side and does not promise zero retention.

## Access to browser pages

The manifest requests `host_permissions: <all_urls>` and `tabs`/`scripting`, needed to work across several sites and tabs. The page agent is injected when a reading or action tool is called, not declared as a permanent script on every site. Chrome internal pages and some protected pages are not accessible. Actions are simulated in the DOM and some sites block them.

Page content may contain personal data. Automatic page text is off by default; a reading tool called by the agent may still send the content in order to answer. Do not ask the agent to read data you are not allowed to send to the service and to the chosen model provider. Page text is marked as untrusted content to help resist embedded malicious instructions, but this mechanism does not guarantee the absence of prompt injection.

## Optional access to local files

No general file system access is granted. The user picks files or folders one by one in Chrome's native picker. Folders are read-only by default; read/write access requires a separate selection. The extension provides no tool to run commands, launch applications or inspect processes.

- Listing files reveals their names to the model after approval.
- Reading sends the text to Mammouth after a one-time approval, with a 5 MB limit per file and a character cap; binary files are rejected.
- Each write is confirmed separately, shows the path and a preview of the text, and stays limited to the explicitly authorized folder, even in autonomous mode.
- Absolute paths and traversals (`..`) are rejected.
- Permissions can be revoked in the options or in Chrome's controls.

## Telemetry, advertising and third parties

This extension's code contains no analytics, advertising, telemetry or sending to a server run by this project. API requests go to Mammouth. Markdown links may open a third-party site if the user clicks them. The Puppeteer development dependency is not included in the production extension.

## Security and limitations

- This beta has not undergone an independent security audit or a legal review.
- Broad permissions on web pages increase the potential impact of a compromise.
- The API key remains accessible to the Chrome profile and to anyone with access to that profile or to the unlocked computer.
- Write tools can modify or replace files in folders the user grants read/write access to; always review the content shown in the approval request.
- The AI agent can make mistakes. An interface approval is not an absolute security guarantee.

## Choices and deletion

The user can turn off automatic page sharing and history persistence, clear their key from the options, remove file/folder selections and uninstall the extension. Data sent to Mammouth cannot be deleted by the extension; see Mammouth's settings and policy for service-side requests.

## Compliance

This notice describes the expected behavior of the code as of the date above; it does not certify compliance with the GDPR, Mammouth's terms of use, Chrome Web Store requirements or applicable laws. The repository owner must have the terms of use checked, fill in their identity/contact details, and provide the disclosures and declarations required before public distribution.
