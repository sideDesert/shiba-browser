package handler

import (
	"bytes"
	"encoding/json"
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
