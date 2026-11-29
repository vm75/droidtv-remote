package main

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log"
	"net"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

const companionDiscoveryPort = 7503 // UDP, independent of the configured HTTP port.

func signCompanion(cert tls.Certificate, parts ...string) (string, string, error) {
	key, ok := cert.PrivateKey.(*rsa.PrivateKey)
	if !ok {
		return "", "", errors.New("pairing key is not RSA")
	}
	pub, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		return "", "", err
	}
	digest := sha256.Sum256([]byte(strings.Join(parts, "\n")))
	signature, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	if err != nil {
		return "", "", err
	}
	return base64.RawURLEncoding.EncodeToString(pub), base64.RawURLEncoding.EncodeToString(signature), nil
}

type companionDiscoveryQuery struct {
	Protocol string `json:"protocol"`
	Nonce    string `json:"nonce"`
}

type companionDiscoveryReply struct {
	Protocol  string `json:"protocol"`
	Nonce     string `json:"nonce"`
	Server    string `json:"server"`
	Key       string `json:"key"`
	Signature string `json:"signature"`
}

// Only configured TV addresses are answered. DNS lookups are bounded.
func (s *Server) discoveryTV(ctx context.Context, peer net.IP) string {
	s.mu.RLock()
	tvs := make([]TV, 0, len(s.tvs))
	for _, id := range s.tvOrder {
		if tv := s.tvs[id]; tv != nil {
			tvs = append(tvs, *tv)
		}
	}
	s.mu.RUnlock()
	for _, tv := range tvs {
		if ip := net.ParseIP(tv.Host); ip != nil {
			if ip.Equal(peer) {
				return tv.ID
			}
			continue
		}
		lookup, cancel := context.WithTimeout(ctx, 500*time.Millisecond)
		ips, _ := net.DefaultResolver.LookupIPAddr(lookup, tv.Host)
		cancel()
		for _, ip := range ips {
			if ip.IP.Equal(peer) {
				return tv.ID
			}
		}
	}
	return ""
}

func (s *Server) discoveryReply(ctx context.Context, peer *net.UDPAddr, query companionDiscoveryQuery) (companionDiscoveryReply, error) {
	if query.Protocol != "droidtv-discover-v1" || len(query.Nonce) != 32 || strings.Trim(query.Nonce, "0123456789abcdef") != "" || !peer.IP.IsPrivate() {
		return companionDiscoveryReply{}, errors.New("invalid discovery query")
	}
	id := s.discoveryTV(ctx, peer.IP)
	if id == "" {
		return companionDiscoveryReply{}, errors.New("unknown TV")
	}
	cert, err := tls.LoadX509KeyPair(filepath.Join(s.tvDir(id), "cert.pem"), filepath.Join(s.tvDir(id), "key.pem"))
	if err != nil {
		return companionDiscoveryReply{}, err
	}
	// A connected UDP socket selects the same routable interface without sending data.
	conn, err := net.DialUDP("udp", nil, peer)
	if err != nil {
		return companionDiscoveryReply{}, err
	}
	local := conn.LocalAddr().(*net.UDPAddr)
	_ = conn.Close()
	if !local.IP.IsPrivate() || local.Zone != "" {
		return companionDiscoveryReply{}, errors.New("no private LAN address")
	}
	s.mu.RLock()
	cfg := s.config
	s.mu.RUnlock()
	server, err := normalizePublicURL(cfg.PublicURL)
	if err != nil {
		return companionDiscoveryReply{}, err
	}
	if server == "" {
		server = "http://" + net.JoinHostPort(local.IP.String(), strconv.Itoa(serverPort(cfg))) + "/"
	}
	key, signature, err := signCompanion(cert, "discovery", query.Nonce, server)
	if err != nil {
		return companionDiscoveryReply{}, err
	}
	return companionDiscoveryReply{Protocol: query.Protocol, Nonce: query.Nonce, Server: server, Key: key, Signature: signature}, nil
}

func (s *Server) serveCompanionDiscovery(ctx context.Context) {
	conn, err := net.ListenUDP("udp4", &net.UDPAddr{Port: companionDiscoveryPort})
	if err != nil {
		log.Printf("companion LAN discovery unavailable: %v", err)
		return
	}
	defer conn.Close()
	go func() {
		<-ctx.Done()
		_ = conn.Close()
	}()
	buf := make([]byte, 512)
	for {
		n, peer, err := conn.ReadFromUDP(buf)
		if err != nil {
			return
		}
		var query companionDiscoveryQuery
		if json.Unmarshal(buf[:n], &query) != nil {
			continue
		}
		reply, err := s.discoveryReply(ctx, peer, query)
		if err != nil {
			continue
		}
		body, err := json.Marshal(reply)
		if err == nil && len(body) <= 2048 {
			_, _ = conn.WriteToUDP(body, peer)
		}
	}
}
