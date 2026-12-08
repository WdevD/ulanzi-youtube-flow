# Publishing YouTube Flow

## One-time setup

The repository already follows the Ulanzi Community Store layout:

- `com.ulanzi.YouTubeFlow.ulanziPlugin/manifest.json` at the repository root;
- `store.json` with cover, screenshots and listing metadata;
- `.github/workflows/release.yml` builds and publishes releases;
- `scripts/package.sh` validates the package and creates both
  `com.ulanzi.YouTubeFlow.ulanziPlugin.zip` and the versioned zip.

## Release checklist

1. **Update the version**
   - Use `make bump-patch`, `make bump-minor` or `make bump-major`; this updates both
     `manifest.json` and `package.json`.
   - Or edit `Version` in `com.ulanzi.YouTubeFlow.ulanziPlugin/manifest.json` and the matching
     `version` in `com.ulanzi.YouTubeFlow.ulanziPlugin/package.json`.
2. **Update `release_notes.md`**
   - Keep the `## What's new` section at the top; the store quotes it.
3. **Refresh screenshots (optional)**
   - Start Ulanzi Studio with the plugin installed, then run:
     `node scripts/capture-store-screenshots.mjs`
   - Commit the updated files under `resources/`.
4. **Validate locally**
   - `make verify`
   - `make package`
   - Optional: `make smoke` (requires Google Chrome)
5. **Publish**
   - Commit and push to `main`. The release workflow triggers when the manifest
     changes and creates the GitHub Release.
   - Or run the `release-plugin` workflow manually with a version.
6. **Submit to the Community Store**
   - Open the store's Publish page or the desktop app's **Send plugin** tab.
   - Paste the repository URL. The validator checks the latest release asset,
     `com.ulanzi.YouTubeFlow.ulanziPlugin/manifest.json` and `store.json`.
   - Merge the registry PR opened by the bot.
7. **After listing**
   - Add the store badge to `README.md`.

## Store metadata

`store.json` fields:

- `cover` / `screenshots` — paths relative to the repository root.
- `longDescription` — Markdown or plain text.
- `deviceTypes` — `deck` and/or `dial`.
- `tags` — free-form discovery tags.

## Known pre-release gates

- Native review of `pt_PT` and `pt_BR`.
- Real-device validation (Windows, macOS Intel, other Ulanzi decks/dials).
- Safari multi-window validation.
