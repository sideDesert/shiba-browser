package main

import (
	"errors"
	"net"
	"os"
	"os/exec"
	"strings"
	"sync/atomic"
	"syscall"
	"time"
)

// The input queue owns this connection. Each packet is an opcode and a
// literal payload. Wait for XSync before allowing the next pointer or key.
type keyProcess struct {
	cmd    *exec.Cmd
	conn   net.Conn
	done   chan struct{}
	closed atomic.Bool
	held   bool
}

func startKeys(display string, reset func()) (*keyProcess, error) {
	fds, err := syscall.Socketpair(syscall.AF_UNIX, syscall.SOCK_SEQPACKET|syscall.SOCK_CLOEXEC, 0)
	if err != nil {
		return nil, err
	}
	parent := os.NewFile(uintptr(fds[0]), "input")
	child := os.NewFile(uintptr(fds[1]), "xkeys")
	defer parent.Close()
	defer child.Close()
	conn, err := net.FileConn(parent)
	if err != nil {
		return nil, err
	}
	cmd := exec.Command("xkeys")
	cmd.Env = []string{"DISPLAY=" + display, "HOME=" + os.Getenv("HOME")}
	if auth, ok := os.LookupEnv("XAUTHORITY"); ok {
		cmd.Env = append(cmd.Env, "XAUTHORITY="+auth)
	}
	cmd.Stdin, cmd.Stdout = child, child
	if err := cmd.Start(); err != nil {
		conn.Close()
		return nil, err
	}
	k := &keyProcess{cmd: cmd, conn: conn, done: make(chan struct{})}
	go func() {
		cmd.Wait()
		if !k.closed.Swap(true) && reset != nil {
			// Wake an idle consumer too: the process may have left Ctrl down.
			reset()
		}
		close(k.done)
	}()
	return k, nil
}

func (x *XdotoolExecutor) closeKeys() {
	if k := x.keys; k != nil {
		x.keys = nil
		k.closed.Store(true)
		k.conn.Close()
		select {
		case <-k.done:
		case <-time.After(250 * time.Millisecond):
			k.cmd.Process.Kill()
			<-k.done
		}
	}
}

func (x *XdotoolExecutor) sendKey(op byte, key string) error {
	if len(key) > 256 || strings.IndexByte(key, 0) >= 0 || op != 't' && strings.Count(key, "+") > 4 {
		return errors.New("invalid key sequence")
	}
	deadline := time.Now().Add(2 * time.Second)
	if x.keys != nil && x.keys.closed.Load() {
		x.closeKeys()
	}
	var err error
	if x.keys == nil {
		x.keys, err = startKeys(x.display, x.onTimeout)
		if err != nil {
			return err
		}
	}
	k := x.keys
	if err = k.conn.SetDeadline(deadline); err == nil {
		_, err = k.conn.Write(append([]byte{op}, key...))
	}
	if err == nil {
		var ack [1]byte
		if _, err = k.conn.Read(ack[:]); err == nil {
			if ack[0] == '1' {
				if op == 'd' || op == 'r' {
					k.held = op == 'd'
				}
				return nil
			}
			return errors.New("key rejected")
		}
	}
	// Delivery is uncertain. Never replay the packet, even after a timeout.
	k.cmd.Process.Kill()
	<-k.done
	return err
}

func (x *XdotoolExecutor) resetKeys() {
	x.ctrl, x.shift, x.alt = false, false, false
	// Ordinary key presses are balanced. Only a legacy hold or crash
	// needs a round trip to X when the queue discards a backlog.
	if k := x.keys; k != nil && (k.held || k.closed.Load()) && x.sendKey('r', "") != nil {
		x.closeKeys()
	}
}
