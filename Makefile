.PHONY: deploy deploy-dry deploy-restart watch check test verify smoke package bump-patch bump-minor bump-major gui-url lint format

# Sync code/assets into the installed Ulanzi plugin folder (runtime DB preserved).
deploy:
	./scripts/deploy.sh --yes

# Show what a deploy would change, without copying.
deploy-dry:
	./scripts/deploy.sh --dry-run

# Sync and restart Ulanzi Studio so the new code is loaded.
deploy-restart:
	./scripts/deploy.sh --yes --restart

# Re-sync continuously while developing.
watch:
	./scripts/deploy.sh --watch

# Cheap static validation (uses the Node bundled with Ulanzi Studio).
check:
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/app.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/schedule.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/channels.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/text.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/watched.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/learning.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/platform.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/quality.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/browser-target.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/hub-nav.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/youtube.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/blobs.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/db-serialize.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/gui-server.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/render-text.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/hub-image.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/images.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/render.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/db-store.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/locales.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/video-filter.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/view-browse.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/property-inspector/youtube/inspector.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check com.ulanzi.YouTubeFlow.ulanziPlugin/property-inspector/youtube/pi-i18n.js

test:
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --test tests/

smoke:
	@if [ -x "/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" ]; then \
		"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" tests/gui-smoke.mjs; \
	else \
		node tests/gui-smoke.mjs; \
	fi

verify:
	./scripts/verify.sh

package:
	./scripts/package.sh

bump-patch:
	./scripts/bump-version.py patch

bump-minor:
	./scripts/bump-version.py minor

bump-major:
	./scripts/bump-version.py major

# Print the authenticated config-GUI URL (token lives in the installed plugin).
lint:
	@command -v eslint >/dev/null 2>&1 || { echo "eslint not found — install it or use CI"; exit 1; }
	eslint com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/app.js com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib tests "tests/**/*.mjs" "scripts/**/*.mjs" com.ulanzi.YouTubeFlow.ulanziPlugin/property-inspector/youtube/inspector.js com.ulanzi.YouTubeFlow.ulanziPlugin/property-inspector/youtube/pi-i18n.js

format:
	@command -v prettier >/dev/null 2>&1 || { echo "prettier not found — install it or use CI"; exit 1; }
	prettier --write com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/app.js "com.ulanzi.YouTubeFlow.ulanziPlugin/plugin/lib/**/*.js" "tests/**/*.js" "tests/**/*.mjs" "scripts/**/*.mjs" com.ulanzi.YouTubeFlow.ulanziPlugin/property-inspector/youtube/inspector.js com.ulanzi.YouTubeFlow.ulanziPlugin/property-inspector/youtube/pi-i18n.js eslint.config.js package.json store.json com.ulanzi.YouTubeFlow.ulanziPlugin/package.json

gui-url:
	@T="$$HOME/Library/Application Support/Ulanzi/UlanziDeck/Plugins/com.ulanzi.YouTubeFlow.ulanziPlugin"; \
	if [ -s "$$T/gui-url.txt" ]; then \
		cat "$$T/gui-url.txt"; \
	else \
		printf 'http://127.0.0.1:47123/?token=%s\n' "$$(tr -d '\n' < "$$T/gui-token")"; \
	fi
