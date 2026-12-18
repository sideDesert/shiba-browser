package nats

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/nats-io/nats-server/v2/server"
	gonats "github.com/nats-io/nats.go"
)

// Exercise the deployed subject rules with an isolated loopback broker.
// TLS is checked separately during the Kubernetes rollout.
func TestBackendSubjectPermissions(t *testing.T) {
	raw, err := os.ReadFile("../../k8s/nats.yml")
	if err != nil {
		t.Fatal(err)
	}
	_, block, ok := strings.Cut(string(raw), "    authorization {")
	if !ok {
		t.Fatal("missing NATS authorization")
	}
	block, _, _ = strings.Cut(block, "\n---")
	t.Setenv("NATS_PASSWORD", "test-only-local")
	file := filepath.Join(t.TempDir(), "nats.conf")
	if err := os.WriteFile(file, []byte("authorization {"+block), 0600); err != nil {
		t.Fatal(err)
	}
	opts, err := server.ProcessConfigFile(file)
	if err != nil {
		t.Fatal(err)
	}
	opts.Host = "127.0.0.1"
	opts.Port = -1
	opts.NoLog = true
	opts.NoSigs = true
	broker, err := server.NewServer(opts)
	if err != nil {
		t.Fatal(err)
	}
	go broker.Start()
	defer broker.Shutdown()
	if !broker.ReadyForConnections(3 * time.Second) {
		t.Fatal("broker not ready")
	}
	if c, err := gonats.Connect(broker.ClientURL()); err == nil {
		c.Close()
		t.Fatal("anonymous connection succeeded")
	}
	failures := make(chan error, 4)
	c, err := gonats.Connect(broker.ClientURL(), gonats.UserInfo("shiba-backend", "test-only-local"), gonats.ErrorHandler(func(_ *gonats.Conn, _ *gonats.Subscription, e error) { failures <- e }))
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	sub, err := c.SubscribeSync("chatroom.room.messages")
	if err != nil {
		t.Fatal(err)
	}
	if err := c.Publish("chatroom.room.messages", []byte("test")); err != nil {
		t.Fatal(err)
	}
	if _, err := sub.NextMsg(2 * time.Second); err != nil {
		t.Fatal(err)
	}
	if err := c.Publish("unrelated.events", nil); err != nil {
		t.Fatal(err)
	}
	select {
	case e := <-failures:
		if !strings.Contains(strings.ToLower(e.Error()), "permissions violation") {
			t.Fatal(e)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("out-of-scope publish was not rejected")
	}
}
