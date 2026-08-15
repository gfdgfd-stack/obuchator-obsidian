# Obuchator for Obsidian

Obuchator opens your learning workspace in an Obsidian tab, connects the current vault, and refreshes its study index when notes change.

## Requirements

- Obsidian Desktop 1.7.2 or newer on Windows, macOS, or Linux.
- A running Obuchator companion service. The default address is `http://127.0.0.1:3000`.

The companion service is distributed and maintained separately. Its source code is not included in this plugin repository. This release is intended for users who already have an Obuchator installation.

## Usage

1. Start the Obuchator companion service.
2. Open **Settings → Community plugins → Obuchator** and verify the service address.
3. Select the graduation-cap icon in the left ribbon, or run **Obuchator: Open application** from the command palette.
4. Keep **Auto-refresh notes** enabled to update the study index after vault changes.

The plugin keeps the full Obuchator interface and features inside its own Obsidian tab. It also provides commands for opening the workspace and manually syncing the current vault.

## Network and privacy disclosure

Obuchator uses the network as follows:

- The plugin sends `GET` and `POST` requests to the companion service address configured in settings.
- The default address uses the local loopback interface and does not leave your computer.
- The plugin sends the absolute path of the current vault so the local companion service can index its Markdown files.
- The Obuchator tab loads the configured service URL in an iframe.
- If you replace the local address with a remote URL, requests and the vault path are sent to that remote server. Only use a server you trust.
- The plugin contains no client-side telemetry and does not contact advertising or analytics services.

The companion application can use an AI provider configured by the user. That communication is performed by the companion service, not directly by this plugin.

## Development

```bash
npm install
npm run dev
```

Create a production build:

```bash
npm run build
```

The release assets are `main.js`, `manifest.json`, and `styles.css`.

## License

The Obuchator plugin wrapper is available under the [MIT License](LICENSE). The license does not apply to the separately distributed companion application.
