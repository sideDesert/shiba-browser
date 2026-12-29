package handler

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHistoryValidatorCoversAuthorizedRepresentation(t *testing.T) {
	type row struct {
		Name string
		Text string
	}
	page := []row{{"Aya", "<Hello> & 🌻"}}
	get := func(token, path, tag string) *httptest.ResponseRecorder {
		request := httptest.NewRequest(http.MethodGet, path, nil)
		request.Header.Set("Authorization", "Bearer "+token)
		request.Header.Set("If-None-Match", tag)
		out := httptest.NewRecorder()
		historyJSON(out, request, page)
		if out.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatal("cacheable history")
		}
		return out
	}
	const path = "/api/friends/peer/messages"
	first := get("access", path, "")
	if first.Header().Get("ETag") != "" {
		t.Fatal("unconditional request needlessly signed")
	}
	tag := get("access", path, "stale").Header().Get("ETag")
	var encoded bytes.Buffer
	if err := json.NewEncoder(&encoded).Encode(page); err != nil {
		t.Fatal(err)
	}
	if first.Code != 200 || tag == "" || !bytes.Equal(first.Body.Bytes(), encoded.Bytes()) {
		t.Fatal("full history changed")
	}
	same := get("access", path, tag)
	if same.Code != 304 || same.Body.Len() != 0 || same.Header().Get("ETag") != tag {
		t.Fatal("expected empty, matching 304")
	}
	for _, res := range []*httptest.ResponseRecorder{
		get("new", path, tag), get("access", "/api/friends/other/messages", tag), get("access", path+"?cursor=older", tag),
	} {
		if res.Code != 200 || res.Header().Get("ETag") == tag {
			t.Fatal("validator crossed session or resource")
		}
	}
	if get("access", path, "*").Code != 200 {
		t.Fatal("wildcard must not suppress fresh history")
	}
	page[0].Name = "Updated"
	if get("access", path, tag).Code != 200 {
		t.Fatal("missed rename")
	}
}

func TestRouteErrorBoundaries(t *testing.T) {
	wrapped := fmt.Errorf("lookup: %w", missingMessage.cause)
	for _, tc := range []struct {
		name    string
		respond func(http.ResponseWriter, error, ...failure) bool
		err     error
		rules   []failure
		status  int
		body    string
	}{
		{"exact", failed, missingMessage.cause, []failure{missingMessage}, 404, `{"error":"not_found","message":"message not found"}`},
		{"wrapped message", failed, wrapped, []failure{missingMessage}, 500, `{"error":"internal_error","message":"lookup: message not found"}`},
		{"wrapped call", callFailed, fmt.Errorf("lookup: %w", missingCall.cause), []failure{missingCall}, 404, `{"error":"call_not_found","message":"call not found"}`},
		{"call precedence", callFailed, errors.Join(notCallMember.cause, noActiveCall.cause), []failure{noActiveCall, notCallMember}, 404, `{"error":"no_active_call","message":"no active call in this chatroom"}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			if tc.respond(w, nil, tc.rules...) || w.Body.Len() > 0 || len(w.Header()) > 0 {
				t.Fatal("success wrote an error")
			}
			if !tc.respond(w, tc.err, tc.rules...) || w.Code != tc.status || w.Body.String() != tc.body+"\n" {
				t.Fatalf("got %d %s", w.Code, w.Body)
			}
		})
	}
}
