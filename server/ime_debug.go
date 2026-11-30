package main

import (
	"fmt"
	"log"
	"time"
)

// Diagnostic output deliberately excludes text, field labels, raw frames,
// app links and credentials. It must not affect the protocol or send keys.
func (r *Remote) traceIME(format string, args ...any) {
	if !r.imeDebug {
		return
	}
	log.Printf("IME_DEBUG utc=%s tv=%q %s", time.Now().UTC().Format(time.RFC3339Nano), r.host, fmt.Sprintf(format, args...))
}

func (r *Remote) traceIMEState(action string) {
	if !r.imeDebug {
		return
	}
	r.stateMu.RLock()
	a, b := r.imeCounter, r.fieldCounter
	r.stateMu.RUnlock()
	r.traceIME("action=%s stored_ime_counter=%d stored_field_counter=%d", action, a, b)
}

func imeCounterValue(data []byte, field int) string {
	if v, ok := nestedVarint(data, field); ok {
		return fmt.Sprint(v)
	}
	return "absent"
}

// Keep unknown message numbers (except keepalives) for correlation. Do not
// interpret unknown messages as visibility notifications.
func (r *Remote) traceIncomingIME(top wireField) {
	if !r.imeDebug {
		return
	}
	switch top.number {
	case 8, 9:
		return
	case 20, 22:
		inner, _ := parseWire(top.bytes)
		counter := "absent"
		if f, ok := firstField(inner, 2); ok && f.kind == 2 {
			counter = imeCounterValue(f.bytes, 1)
		}
		r.traceIME("rx field=%d text_field_counter=%s", top.number, counter)
		r.traceIMEState("before_focus_or_show")
	case 21:
		r.traceIME("rx field=21 ime_counter=%s field_counter=%s", imeCounterValue(top.bytes, 1), imeCounterValue(top.bytes, 2))
		r.traceIMEState("before_batch")
	default:
		r.traceIME("rx field=%d", top.number)
	}
}
