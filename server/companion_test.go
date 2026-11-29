package main

import (
	"strings"
	"testing"
)

func TestCompanionLauncherValidation(t *testing.T) {
	target := "droidtv://launch?id=org.example.app&install=https%3A%2F%2Fexample.org%2F" + strings.Repeat("a", 300)
	if err := validateApp("Example", target, ""); err != nil {
		t.Fatal(err)
	}
	if err := validateApp("Example", strings.Repeat("a", 256), ""); err == nil {
		t.Fatal("ordinary target should retain length limit")
	}
	if err := (&Remote{}).Launch("droidtv-key://999"); err == nil {
		t.Fatal("unsupported system key accepted")
	}
}
