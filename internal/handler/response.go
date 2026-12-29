package handler

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"
)

type ErrorResponse struct {
	Error   string `json:"error"`
	Message string `json:"message,omitempty"`
}

func JSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if data != nil {
		json.NewEncoder(w).Encode(data)
	}
}

func Error(w http.ResponseWriter, status int, err string, message string) {
	JSON(w, status, ErrorResponse{
		Error:   err,
		Message: message,
	})
}

type failure struct {
	cause         error
	status        int
	code, message string
}

func failed(w http.ResponseWriter, err error, cases ...failure) bool {
	if err == nil {
		return false
	}
	for _, c := range cases {
		if err == c.cause {
			Error(w, c.status, c.code, c.message)
			return true
		}
	}
	Error(w, http.StatusInternalServerError, "internal_error", err.Error())
	return true
}

func array[T any](items []T) []T {
	if items == nil {
		return []T{}
	}
	return items
}

func confirmation(w http.ResponseWriter, message string) {
	JSON(w, http.StatusOK, struct {
		Message string `json:"message"`
	}{message})
}

func historyJSON(w http.ResponseWriter, r *http.Request, page any) {
	w.Header().Set("Cache-Control", "private, no-store")
	// The frontend derives the initial validator from the full response.
	offered := r.Header.Get("If-None-Match")
	if offered == "" {
		JSON(w, http.StatusOK, page)
		return
	}
	body, err := json.Marshal(page)
	if err != nil {
		Error(w, http.StatusInternalServerError, "history_unavailable", "Couldn’t load messages.")
		return
	}
	body = append(body, '\n')
	access := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	mac := hmac.New(sha256.New, []byte(access))
	mac.Write([]byte("history-v2:" + r.URL.RequestURI() + "\x00"))
	mac.Write(body)
	tag := `W/"` + base64.RawURLEncoding.EncodeToString(mac.Sum(nil)) + `"`
	w.Header().Set("ETag", tag)
	if offered == tag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	w.Write(body)
}
