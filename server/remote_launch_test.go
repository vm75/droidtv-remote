package main

import (
	"bufio"
	"crypto/tls"
	"fmt"
	"net"
	"strings"
	"testing"
	"time"
)

func TestAppLinkMessage(t *testing.T) {
	for _, tc := range []struct{ input, want string }{
		{"com.netflix.ninja", "droidtv://launch?id=com.netflix.ninja"},
		{"netflix://", "netflix://"},
		{"io.github.vm75.droidtv.companion", "droidtv://open"},
		{"org.example.app", "droidtv://launch?id=org.example.app"},
		{"com.google.android.youtube.tv", "droidtv://launch?id=com.google.android.youtube.tv"},
		{"droidtv://launch?id=org.example.app&install=none", "droidtv://launch?id=org.example.app&install=none"},
		{"market://details?id=org.example.app", "market://details?id=org.example.app"},
		{"droidtv://launch?id=org.example.app", "droidtv://launch?id=org.example.app"},
	} {
		input, want := tc.input, tc.want
		payload, err := appLinkMessage(input)
		if err != nil {
			t.Fatal(err)
		}
		if string(payload) != string(pbBytes(nil, 90, pbString(nil, 1, want))) {
			t.Errorf("unexpected app link message for %q: %x", input, payload)
		}
	}
	for _, target := range []string{"%invalid", "not-a-package", "market://launch?id=org.example.app", "MARKET://LAUNCH?id=org.example.app"} {
		if _, err := appLinkMessage(target); err == nil {
			t.Errorf("unsupported target accepted: %q", target)
		}
		if err := validateApp("Example", target, ""); err == nil {
			t.Errorf("unsupported target can be saved: %q", target)
		}
	}
}

// Simulate a TV that rejects an unhandled link and closes only the launch
// connection. A subsequent key must arrive on the original TLS connection.
func TestRejectedAppLaunchKeepsControlConnection(t *testing.T) {
	dir := t.TempDir()
	cert, _, err := ensureCertificate(dir+"/cert.pem", dir+"/key.pem")
	if err != nil {
		t.Fatal(err)
	}
	listener, err := tls.Listen("tcp", "127.0.0.1:0", &tls.Config{Certificates: []tls.Certificate{cert}})
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	result := make(chan error, 1)
	go func() {
		result <- func() error {
			primary, err := listener.Accept()
			if err != nil {
				return err
			}
			defer primary.Close()
			_ = primary.SetDeadline(time.Now().Add(15 * time.Second))
			if err := primary.(*tls.Conn).Handshake(); err != nil {
				return err
			}
			controlReader := bufio.NewReader(primary)
			native, err := readFrame(controlReader, 4096)
			if err != nil || string(native) != string(pbBytes(nil, 90, pbString(nil, 1, "netflix://"))) {
				return fmt.Errorf("native Netflix link not sent on primary: %x, %v", native, err)
			}
			launch, err := listener.Accept()
			if err != nil {
				return err
			}
			defer launch.Close()
			_ = launch.SetDeadline(time.Now().Add(10 * time.Second))
			reader := bufio.NewReader(launch)
			if err := writeFrame(launch, pbBytes(nil, 1, pbVarint(nil, 1, activeFeatures))); err != nil {
				return err
			}
			config, err := readFrame(reader, 4096)
			if err != nil || string(config) != string(configureMessage(launchFeatures)) {
				return fmt.Errorf("unexpected launch configure: %x, %v", config, err)
			}
			if err := writeFrame(launch, pbBytes(nil, 2, nil)); err != nil {
				return err
			}
			active, err := readFrame(reader, 4096)
			if err != nil || string(active) != string(setActiveMessage(launchFeatures)) {
				return fmt.Errorf("unexpected launch active: %x, %v", active, err)
			}
			if err := writeFrame(launch, pbBytes(nil, 40, pbVarint(nil, 1, 1))); err != nil {
				return err
			}
			msg, err := readFrame(reader, 4096)
			if err != nil || string(msg) != string(pbBytes(nil, 90, pbString(nil, 1, "missing://"))) {
				return fmt.Errorf("unexpected launch message: %x, %v", msg, err)
			}
			if err := writeFrame(launch, pbBytes(nil, 3, pbVarint(nil, 1, 7))); err != nil {
				return err
			}
			_ = launch.Close()
			key, err := readFrame(controlReader, 4096)
			want := pbBytes(nil, 10, pbVarint(pbVarint(nil, 1, 3), 2, 3))
			if err != nil || string(key) != string(want) {
				return fmt.Errorf("control connection did not receive HOME: %x, %v", key, err)
			}
			return nil
		}()
	}()
	dialer := &net.Dialer{Timeout: 5 * time.Second}
	conn, err := tls.DialWithDialer(dialer, "tcp", listener.Addr().String(), &tls.Config{InsecureSkipVerify: true})
	if err != nil {
		t.Fatal(err)
	}
	_ = conn.SetDeadline(time.Now().Add(15 * time.Second))
	remote := &Remote{conn: conn, cert: cert, done: make(chan error, 1), closed: make(chan struct{})}
	defer remote.Close()
	if err := remote.Launch("netflix://"); err != nil {
		t.Fatalf("native Netflix launch: %v", err)
	}
	if err := remote.Launch("missing://"); err == nil || !strings.Contains(err.Error(), "error 7") {
		t.Fatalf("expected launch rejection, got %v", err)
	}
	if err := remote.SendKey("HOME"); err != nil {
		t.Fatal(err)
	}
	select {
	case err := <-result:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("TV did not receive the key on the primary connection")
	}
	select {
	case err := <-remote.Done():
		t.Fatalf("control connection unexpectedly failed: %v", err)
	default:
	}
}
