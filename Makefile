.PHONY: deploy deploy-dry deploy-restart watch check test verify package gui-url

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
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check plugin/app.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check plugin/lib/schedule.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check plugin/lib/channels.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check plugin/lib/text.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check plugin/lib/watched.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check plugin/lib/learning.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check plugin/lib/platform.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check plugin/lib/quality.js
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --check property-inspector/youtube/inspector.js

test:
	"/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" --test tests/

verify:
	./scripts/verify.sh

package:
	./scripts/package.sh

# Print the authenticated config-GUI URL (token lives in the installed plugin).
gui-url:
	@T="$$HOME/Library/Application Support/Ulanzi/UlanziDeck/Plugins/com.ulanzi.YouTubeFlow.ulanziPlugin"; \
	if [ -s "$$T/gui-url.txt" ]; then \
		cat "$$T/gui-url.txt"; \
	else \
		printf 'http://127.0.0.1:47123/?token=%s\n' "$$(tr -d '\n' < "$$T/gui-token")"; \
	fi
