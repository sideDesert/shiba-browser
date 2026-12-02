package config

import (
	"os"
	"testing"
)

func TestLoad_AllRequiredEnvVars(t *testing.T) {
	// Set all required environment variables
	os.Setenv("JWT_SECRET", "test-secret")
	os.Setenv("GOOGLE_CLIENT_ID", "test-client-id")
	os.Setenv("GOOGLE_CLIENT_SECRET", "test-client-secret")
	os.Setenv("LIVEKIT_URL", "wss://livekit.example.com")
	os.Setenv("LIVEKIT_API_KEY", "test-api-key")
	os.Setenv("LIVEKIT_API_SECRET", "test-api-secret")

	defer func() {
		os.Unsetenv("JWT_SECRET")
		os.Unsetenv("GOOGLE_CLIENT_ID")
		os.Unsetenv("GOOGLE_CLIENT_SECRET")
		os.Unsetenv("LIVEKIT_URL")
		os.Unsetenv("LIVEKIT_API_KEY")
		os.Unsetenv("LIVEKIT_API_SECRET")
	}()

	cfg, err := Load()
	if err != nil {
		t.Fatalf("failed to load config: %v", err)
	}

	if cfg.JWTSecret != "test-secret" {
		t.Errorf("expected JWT_SECRET 'test-secret', got %s", cfg.JWTSecret)
	}

	if cfg.GoogleClientID != "test-client-id" {
		t.Errorf("expected GOOGLE_CLIENT_ID 'test-client-id', got %s", cfg.GoogleClientID)
	}

	if cfg.GoogleClientSecret != "test-client-secret" {
		t.Errorf("expected GOOGLE_CLIENT_SECRET 'test-client-secret', got %s", cfg.GoogleClientSecret)
	}

	if cfg.LiveKitURL != "wss://livekit.example.com" {
		t.Errorf("expected LIVEKIT_URL 'wss://livekit.example.com', got %s", cfg.LiveKitURL)
	}

	if cfg.LiveKitAPIKey != "test-api-key" {
		t.Errorf("expected LIVEKIT_API_KEY 'test-api-key', got %s", cfg.LiveKitAPIKey)
	}

	if cfg.LiveKitAPISecret != "test-api-secret" {
		t.Errorf("expected LIVEKIT_API_SECRET 'test-api-secret', got %s", cfg.LiveKitAPISecret)
	}
}

func TestLoad_MissingJWTSecret(t *testing.T) {
	os.Unsetenv("JWT_SECRET")
	os.Setenv("GOOGLE_CLIENT_ID", "test")
	os.Setenv("GOOGLE_CLIENT_SECRET", "test")
	os.Setenv("LIVEKIT_URL", "wss://test")
	os.Setenv("LIVEKIT_API_KEY", "test")
	os.Setenv("LIVEKIT_API_SECRET", "test")

	defer func() {
		os.Unsetenv("GOOGLE_CLIENT_ID")
		os.Unsetenv("GOOGLE_CLIENT_SECRET")
		os.Unsetenv("LIVEKIT_URL")
		os.Unsetenv("LIVEKIT_API_KEY")
		os.Unsetenv("LIVEKIT_API_SECRET")
	}()

	_, err := Load()
	if err == nil {
		t.Error("expected error for missing JWT_SECRET")
	}

	if err.Error() != "JWT_SECRET is required" {
		t.Errorf("expected 'JWT_SECRET is required', got %s", err.Error())
	}
}

func TestLoad_MissingGoogleClientID(t *testing.T) {
	os.Setenv("JWT_SECRET", "test")
	os.Unsetenv("GOOGLE_CLIENT_ID")
	os.Setenv("GOOGLE_CLIENT_SECRET", "test")
	os.Setenv("LIVEKIT_URL", "wss://test")
	os.Setenv("LIVEKIT_API_KEY", "test")
	os.Setenv("LIVEKIT_API_SECRET", "test")

	defer func() {
		os.Unsetenv("JWT_SECRET")
		os.Unsetenv("GOOGLE_CLIENT_SECRET")
		os.Unsetenv("LIVEKIT_URL")
		os.Unsetenv("LIVEKIT_API_KEY")
		os.Unsetenv("LIVEKIT_API_SECRET")
	}()

	_, err := Load()
	if err == nil {
		t.Error("expected error for missing GOOGLE_CLIENT_ID")
	}

	if err.Error() != "GOOGLE_CLIENT_ID is required" {
		t.Errorf("expected 'GOOGLE_CLIENT_ID is required', got %s", err.Error())
	}
}

func TestLoad_MissingGoogleClientSecret(t *testing.T) {
	os.Setenv("JWT_SECRET", "test")
	os.Setenv("GOOGLE_CLIENT_ID", "test")
	os.Unsetenv("GOOGLE_CLIENT_SECRET")
	os.Setenv("LIVEKIT_URL", "wss://test")
	os.Setenv("LIVEKIT_API_KEY", "test")
	os.Setenv("LIVEKIT_API_SECRET", "test")

	defer func() {
		os.Unsetenv("JWT_SECRET")
		os.Unsetenv("GOOGLE_CLIENT_ID")
		os.Unsetenv("LIVEKIT_URL")
		os.Unsetenv("LIVEKIT_API_KEY")
		os.Unsetenv("LIVEKIT_API_SECRET")
	}()

	_, err := Load()
	if err == nil {
		t.Error("expected error for missing GOOGLE_CLIENT_SECRET")
	}

	if err.Error() != "GOOGLE_CLIENT_SECRET is required" {
		t.Errorf("expected 'GOOGLE_CLIENT_SECRET is required', got %s", err.Error())
	}
}

func TestLoad_MissingLiveKitURL(t *testing.T) {
	os.Setenv("JWT_SECRET", "test")
	os.Setenv("GOOGLE_CLIENT_ID", "test")
	os.Setenv("GOOGLE_CLIENT_SECRET", "test")
	os.Unsetenv("LIVEKIT_URL")
	os.Setenv("LIVEKIT_API_KEY", "test")
	os.Setenv("LIVEKIT_API_SECRET", "test")

	defer func() {
		os.Unsetenv("JWT_SECRET")
		os.Unsetenv("GOOGLE_CLIENT_ID")
		os.Unsetenv("GOOGLE_CLIENT_SECRET")
		os.Unsetenv("LIVEKIT_API_KEY")
		os.Unsetenv("LIVEKIT_API_SECRET")
	}()

	_, err := Load()
	if err == nil {
		t.Error("expected error for missing LIVEKIT_URL")
	}

	if err.Error() != "LIVEKIT_URL is required" {
		t.Errorf("expected 'LIVEKIT_URL is required', got %s", err.Error())
	}
}

func TestLoad_MissingLiveKitAPIKey(t *testing.T) {
	os.Setenv("JWT_SECRET", "test")
	os.Setenv("GOOGLE_CLIENT_ID", "test")
	os.Setenv("GOOGLE_CLIENT_SECRET", "test")
	os.Setenv("LIVEKIT_URL", "wss://test")
	os.Unsetenv("LIVEKIT_API_KEY")
	os.Setenv("LIVEKIT_API_SECRET", "test")

	defer func() {
		os.Unsetenv("JWT_SECRET")
		os.Unsetenv("GOOGLE_CLIENT_ID")
		os.Unsetenv("GOOGLE_CLIENT_SECRET")
		os.Unsetenv("LIVEKIT_URL")
		os.Unsetenv("LIVEKIT_API_SECRET")
	}()

	_, err := Load()
	if err == nil {
		t.Error("expected error for missing LIVEKIT_API_KEY")
	}

	if err.Error() != "LIVEKIT_API_KEY is required" {
		t.Errorf("expected 'LIVEKIT_API_KEY is required', got %s", err.Error())
	}
}

func TestLoad_MissingLiveKitAPISecret(t *testing.T) {
	os.Setenv("JWT_SECRET", "test")
	os.Setenv("GOOGLE_CLIENT_ID", "test")
	os.Setenv("GOOGLE_CLIENT_SECRET", "test")
	os.Setenv("LIVEKIT_URL", "wss://test")
	os.Setenv("LIVEKIT_API_KEY", "test")
	os.Unsetenv("LIVEKIT_API_SECRET")

	defer func() {
		os.Unsetenv("JWT_SECRET")
		os.Unsetenv("GOOGLE_CLIENT_ID")
		os.Unsetenv("GOOGLE_CLIENT_SECRET")
		os.Unsetenv("LIVEKIT_URL")
		os.Unsetenv("LIVEKIT_API_KEY")
	}()

	_, err := Load()
	if err == nil {
		t.Error("expected error for missing LIVEKIT_API_SECRET")
	}

	if err.Error() != "LIVEKIT_API_SECRET is required" {
		t.Errorf("expected 'LIVEKIT_API_SECRET is required', got %s", err.Error())
	}
}

func TestLoad_DefaultValues(t *testing.T) {
	// Set only required values
	os.Setenv("JWT_SECRET", "test")
	os.Setenv("GOOGLE_CLIENT_ID", "test")
	os.Setenv("GOOGLE_CLIENT_SECRET", "test")
	os.Setenv("LIVEKIT_URL", "wss://test")
	os.Setenv("LIVEKIT_API_KEY", "test")
	os.Setenv("LIVEKIT_API_SECRET", "test")

	// Clear optional values to test defaults
	os.Unsetenv("PORT")
	os.Unsetenv("ENV")
	os.Unsetenv("DATABASE_URL")
	os.Unsetenv("JWT_EXPIRY_HOURS")
	os.Unsetenv("JWT_REFRESH_EXPIRY_DAYS")
	os.Unsetenv("GOOGLE_REDIRECT_URL")
	os.Unsetenv("BROWSER_IMAGE")
	os.Unsetenv("NATS_URL")

	defer func() {
		os.Unsetenv("JWT_SECRET")
		os.Unsetenv("GOOGLE_CLIENT_ID")
		os.Unsetenv("GOOGLE_CLIENT_SECRET")
		os.Unsetenv("LIVEKIT_URL")
		os.Unsetenv("LIVEKIT_API_KEY")
		os.Unsetenv("LIVEKIT_API_SECRET")
	}()

	cfg, err := Load()
	if err != nil {
		t.Fatalf("failed to load config: %v", err)
	}

	if cfg.Port != "8080" {
		t.Errorf("expected default Port '8080', got %s", cfg.Port)
	}

	if cfg.Env != "development" {
		t.Errorf("expected default Env 'development', got %s", cfg.Env)
	}

	if cfg.DatabaseURL != "postgres://postgres:postgres@localhost:5432/shiba?sslmode=disable" {
		t.Errorf("unexpected default DatabaseURL: %s", cfg.DatabaseURL)
	}

	if cfg.JWTExpiryHours != 24 {
		t.Errorf("expected default JWTExpiryHours 24, got %d", cfg.JWTExpiryHours)
	}

	if cfg.JWTRefreshExpiryDays != 7 {
		t.Errorf("expected default JWTRefreshExpiryDays 7, got %d", cfg.JWTRefreshExpiryDays)
	}

	if cfg.GoogleRedirectURL != "http://localhost:8080/auth/google/callback" {
		t.Errorf("unexpected default GoogleRedirectURL: %s", cfg.GoogleRedirectURL)
	}

	if cfg.BrowserImage != "browser-stream" {
		t.Errorf("expected default BrowserImage 'browser-stream', got %s", cfg.BrowserImage)
	}

	if cfg.NatsURL != "nats://localhost:4222" {
		t.Errorf("expected default NatsURL 'nats://localhost:4222', got %s", cfg.NatsURL)
	}
}

func TestLoad_CustomValues(t *testing.T) {
	os.Setenv("PORT", "9000")
	os.Setenv("ENV", "production")
	os.Setenv("DATABASE_URL", "postgres://custom@db:5432/mydb")
	os.Setenv("JWT_SECRET", "secret123")
	os.Setenv("JWT_EXPIRY_HOURS", "48")
	os.Setenv("JWT_REFRESH_EXPIRY_DAYS", "14")
	os.Setenv("GOOGLE_CLIENT_ID", "google-id")
	os.Setenv("GOOGLE_CLIENT_SECRET", "google-secret")
	os.Setenv("GOOGLE_REDIRECT_URL", "https://example.com/callback")
	os.Setenv("LIVEKIT_URL", "wss://livekit.example.com")
	os.Setenv("LIVEKIT_API_KEY", "livekit-key")
	os.Setenv("LIVEKIT_API_SECRET", "livekit-secret")
	os.Setenv("BROWSER_IMAGE", "custom-browser")
	os.Setenv("NATS_URL", "nats://custom:4222")

	defer func() {
		os.Unsetenv("PORT")
		os.Unsetenv("ENV")
		os.Unsetenv("DATABASE_URL")
		os.Unsetenv("JWT_SECRET")
		os.Unsetenv("JWT_EXPIRY_HOURS")
		os.Unsetenv("JWT_REFRESH_EXPIRY_DAYS")
		os.Unsetenv("GOOGLE_CLIENT_ID")
		os.Unsetenv("GOOGLE_CLIENT_SECRET")
		os.Unsetenv("GOOGLE_REDIRECT_URL")
		os.Unsetenv("LIVEKIT_URL")
		os.Unsetenv("LIVEKIT_API_KEY")
		os.Unsetenv("LIVEKIT_API_SECRET")
		os.Unsetenv("BROWSER_IMAGE")
		os.Unsetenv("NATS_URL")
	}()

	cfg, err := Load()
	if err != nil {
		t.Fatalf("failed to load config: %v", err)
	}

	if cfg.Port != "9000" {
		t.Errorf("expected Port '9000', got %s", cfg.Port)
	}

	if cfg.Env != "production" {
		t.Errorf("expected Env 'production', got %s", cfg.Env)
	}

	if cfg.JWTExpiryHours != 48 {
		t.Errorf("expected JWTExpiryHours 48, got %d", cfg.JWTExpiryHours)
	}

	if cfg.JWTRefreshExpiryDays != 14 {
		t.Errorf("expected JWTRefreshExpiryDays 14, got %d", cfg.JWTRefreshExpiryDays)
	}

	if cfg.GoogleRedirectURL != "https://example.com/callback" {
		t.Errorf("expected GoogleRedirectURL 'https://example.com/callback', got %s", cfg.GoogleRedirectURL)
	}

	if cfg.BrowserImage != "custom-browser" {
		t.Errorf("expected BrowserImage 'custom-browser', got %s", cfg.BrowserImage)
	}

	if cfg.NatsURL != "nats://custom:4222" {
		t.Errorf("expected NatsURL 'nats://custom:4222', got %s", cfg.NatsURL)
	}
}

func TestConfig_IsDevelopment(t *testing.T) {
	tests := []struct {
		env      string
		expected bool
	}{
		{"development", true},
		{"production", false},
		{"staging", false},
		{"", false},
	}

	for _, tt := range tests {
		t.Run(tt.env, func(t *testing.T) {
			cfg := &Config{Env: tt.env}
			got := cfg.IsDevelopment()
			if got != tt.expected {
				t.Errorf("IsDevelopment() for env %q: expected %v, got %v", tt.env, tt.expected, got)
			}
		})
	}
}

func TestGetEnv(t *testing.T) {
	// Test with existing env var
	os.Setenv("TEST_VAR", "test-value")
	defer os.Unsetenv("TEST_VAR")

	got := getEnv("TEST_VAR", "default")
	if got != "test-value" {
		t.Errorf("expected 'test-value', got %s", got)
	}

	// Test with non-existing env var
	got = getEnv("NON_EXISTING_VAR", "default")
	if got != "default" {
		t.Errorf("expected 'default', got %s", got)
	}
}

func TestGetEnvInt(t *testing.T) {
	// Test with valid int
	os.Setenv("TEST_INT", "42")
	defer os.Unsetenv("TEST_INT")

	got := getEnvInt("TEST_INT", 10)
	if got != 42 {
		t.Errorf("expected 42, got %d", got)
	}

	// Test with invalid int
	os.Setenv("TEST_INVALID_INT", "not-a-number")
	defer os.Unsetenv("TEST_INVALID_INT")

	got = getEnvInt("TEST_INVALID_INT", 10)
	if got != 10 {
		t.Errorf("expected default 10, got %d", got)
	}

	// Test with non-existing env var
	got = getEnvInt("NON_EXISTING_INT", 99)
	if got != 99 {
		t.Errorf("expected default 99, got %d", got)
	}
}
