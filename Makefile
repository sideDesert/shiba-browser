# Shiba Makefile
# Real-time communication platform with chat, video calls, and browser streaming

.PHONY: build run dev clean test test-coverage lint fmt vet check migrate-up migrate-down docker-build docker-run help

# Binary name
BINARY_NAME=shiba-server
BINARY_PATH=./bin/$(BINARY_NAME)

# Go parameters
GOCMD=go
GOBUILD=$(GOCMD) build
GORUN=$(GOCMD) run
GOTEST=$(GOCMD) test
GOGET=$(GOCMD) get
GOMOD=$(GOCMD) mod
GOFMT=gofmt
GOVET=$(GOCMD) vet

# Build flags
LDFLAGS=-ldflags "-s -w"

# Default target
all: build

## build: Build the server binary
build:
	@echo "Building $(BINARY_NAME)..."
	@mkdir -p bin
	$(GOBUILD) $(LDFLAGS) -o $(BINARY_PATH) ./cmd/server

## run: Run the server
run: build
	@echo "Running $(BINARY_NAME)..."
	$(BINARY_PATH)

## dev: Run the server with hot reload (requires air)
dev:
	@if command -v air > /dev/null; then \
		air; \
	else \
		echo "Air not installed. Install with: go install github.com/air-verse/air@latest"; \
		echo "Falling back to go run..."; \
		$(GORUN) ./cmd/server; \
	fi

## clean: Clean build artifacts
clean:
	@echo "Cleaning..."
	@rm -rf bin/
	@$(GOCMD) clean

## test: Run all tests
test:
	@echo "Running tests..."
	$(GOTEST) -v ./...

## test-coverage: Run tests with coverage report
test-coverage:
	@echo "Running tests with coverage..."
	$(GOTEST) -v -coverprofile=coverage.out ./...
	$(GOCMD) tool cover -html=coverage.out -o coverage.html
	@echo "Coverage report generated: coverage.html"

## test-short: Run short tests only
test-short:
	@echo "Running short tests..."
	$(GOTEST) -v -short ./...

## lint: Run golangci-lint
lint:
	@if command -v golangci-lint > /dev/null; then \
		golangci-lint run ./...; \
	else \
		echo "golangci-lint not installed. Install with: brew install golangci-lint"; \
	fi

## fmt: Format code
fmt:
	@echo "Formatting code..."
	$(GOFMT) -s -w .

## vet: Run go vet
vet:
	@echo "Running go vet..."
	$(GOVET) ./...

## check: Run all checks (fmt, vet, lint, test)
check: fmt vet lint test

## deps: Download dependencies
deps:
	@echo "Downloading dependencies..."
	$(GOMOD) download

## tidy: Tidy and verify dependencies
tidy:
	@echo "Tidying dependencies..."
	$(GOMOD) tidy
	$(GOMOD) verify

## migrate-up: Run database migrations (requires migrate CLI)
migrate-up:
	@if [ -z "$(DATABASE_URL)" ]; then \
		echo "DATABASE_URL not set. Please set it or source .env"; \
		exit 1; \
	fi
	@if command -v migrate > /dev/null; then \
		migrate -path ./migrations -database "$(DATABASE_URL)" up; \
	else \
		echo "migrate CLI not installed. Install with: brew install golang-migrate"; \
	fi

## migrate-down: Rollback last migration
migrate-down:
	@if [ -z "$(DATABASE_URL)" ]; then \
		echo "DATABASE_URL not set. Please set it or source .env"; \
		exit 1; \
	fi
	@if command -v migrate > /dev/null; then \
		migrate -path ./migrations -database "$(DATABASE_URL)" down 1; \
	else \
		echo "migrate CLI not installed. Install with: brew install golang-migrate"; \
	fi

## migrate-create: Create a new migration (usage: make migrate-create name=migration_name)
migrate-create:
	@if [ -z "$(name)" ]; then \
		echo "Usage: make migrate-create name=migration_name"; \
		exit 1; \
	fi
	@if command -v migrate > /dev/null; then \
		migrate create -ext sql -dir ./migrations -seq $(name); \
	else \
		echo "migrate CLI not installed. Install with: brew install golang-migrate"; \
	fi

## docker-build-browser: Build the browser streaming container
docker-build-browser:
	@echo "Building browser streaming container..."
	docker build -t browser-stream ./etc/browser-container

## docker-run: Run the application with Docker Compose (if available)
docker-run:
	@if [ -f docker-compose.yml ]; then \
		docker-compose up -d; \
	else \
		echo "docker-compose.yml not found"; \
	fi

## docker-stop: Stop Docker Compose services
docker-stop:
	@if [ -f docker-compose.yml ]; then \
		docker-compose down; \
	else \
		echo "docker-compose.yml not found"; \
	fi

## env-check: Check if required environment variables are set
env-check:
	@echo "Checking environment variables..."
	@test -n "$(DATABASE_URL)" || (echo "DATABASE_URL is not set" && exit 1)
	@test -n "$(JWT_SECRET)" || (echo "JWT_SECRET is not set" && exit 1)
	@test -n "$(GOOGLE_CLIENT_ID)" || (echo "GOOGLE_CLIENT_ID is not set" && exit 1)
	@test -n "$(GOOGLE_CLIENT_SECRET)" || (echo "GOOGLE_CLIENT_SECRET is not set" && exit 1)
	@test -n "$(LIVEKIT_API_KEY)" || (echo "LIVEKIT_API_KEY is not set" && exit 1)
	@test -n "$(LIVEKIT_API_SECRET)" || (echo "LIVEKIT_API_SECRET is not set" && exit 1)
	@echo "All required environment variables are set!"

## help: Show this help message
help:
	@echo "Shiba - Real-time Communication Platform"
	@echo ""
	@echo "Usage: make [target]"
	@echo ""
	@echo "Targets:"
	@sed -n 's/^##//p' $(MAKEFILE_LIST) | column -t -s ':' | sed -e 's/^/ /'
