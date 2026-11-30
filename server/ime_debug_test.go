package main

import (
	"bytes"
	"log"
	"strings"
	"testing"
)

func TestIMETraceMetadataOnly(t *testing.T) {
	var buf bytes.Buffer
	old := log.Writer()
	log.SetOutput(&buf)
	defer log.SetOutput(old)

	status := pbString(pbVarint(nil, 1, 7), 2, "private-text")
	status = pbString(status, 6, "private-label")
	top := wireField{number: 22, kind: 2, bytes: pbBytes(nil, 2, status)}
	r := &Remote{host: "test-tv", imeCounter: 3, fieldCounter: 4}
	r.traceIncomingIME(top)
	if buf.Len() != 0 {
		t.Fatal("diagnostics enabled by default")
	}
	r.imeDebug = true
	r.traceIncomingIME(top)
	r.traceIncomingIME(wireField{number: 21, kind: 2, bytes: pbVarint(nil, 1, 9)})
	r.traceIncomingIME(wireField{number: 23, kind: 2, bytes: []byte("private-payload")})
	r.traceIncomingIME(wireField{number: 8, kind: 2})
	got := buf.String()
	for _, want := range []string{"IME_DEBUG utc=", "tv=\"test-tv\"", "rx field=22 text_field_counter=7", "stored_ime_counter=3 stored_field_counter=4", "rx field=21 ime_counter=9 field_counter=absent", "rx field=23"} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %q in %s", want, got)
		}
	}
	for _, forbidden := range []string{"private-text", "private-label", "private-payload", "rx field=8"} {
		if strings.Contains(got, forbidden) {
			t.Errorf("unexpected %q in log", forbidden)
		}
	}
}
