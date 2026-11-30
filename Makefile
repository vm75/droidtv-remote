.PHONY: build build-container run start stop clean dev dev-stop dev-container test

GO ?= go

build:
	$(GO) build -trimpath -o droidtv-remote ./server

build-container:
	podman build -f deploy/Containerfile -t vm75/droidtv-remote:latest .

run:
	podman compose -f deploy/compose.yml up -d

start:
	podman compose -f deploy/compose.yml start

stop:
	podman compose -f deploy/compose.yml stop

clean:
	podman compose -f deploy/compose.yml down

# Run in the foreground, with the actual server PID (not the go run wrapper).
# The inherited lock prevents overlapping development servers in this checkout.
dev:
	@set -eu; \
	mkdir -p dev; \
	exec 9>dev/server.lock; \
	flock -n 9 || { echo "Development server already running or building"; exit 1; }; \
	$(GO) build -o dev/droidtv-remote ./server; \
	printf '%s\n' "$$$$" > dev/server.pid; \
	exec ./dev/droidtv-remote

dev-stop:
	@set -eu; \
	mkdir -p dev; \
	exec 9>dev/server.lock; \
	if flock -n 9; then echo "Development server is not running"; exit 0; fi; \
	pid=$$(cat dev/server.pid 2>/dev/null || true); \
	case "$$pid" in ''|*[!0-9]*) echo "Development server is still starting; retry shortly"; exit 1;; esac; \
	if [ "$$(readlink "/proc/$$pid/exe" 2>/dev/null || true)" != "$$(pwd -P)/dev/droidtv-remote" ]; then \
		echo "No matching development server process; it may still be starting"; exit 1; \
	fi; \
	kill -TERM "$$pid"; \
	flock -w 30 9 || { echo "Development server is still shutting down"; exit 1; }; \
	echo "Development server stopped"

dev-container:
	podman compose -f compose-dev.yml up --build

test:
	bash -n companion/setup-signing.sh scripts/monitor-ime.sh tests/test_ime_monitor.sh
	bash tests/test_ime_monitor.sh
	test -z "$$(gofmt -l server)"
	$(GO) test -race ./...
	$(GO) vet ./...
	node --check client/app.js
	node --check client/sw.js
	node tests/test_sw.js
	node tests/test_app.js
