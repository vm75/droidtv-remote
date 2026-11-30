package main

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"errors"
	"strings"
)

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
