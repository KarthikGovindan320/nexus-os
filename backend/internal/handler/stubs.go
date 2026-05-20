package handler

import "net/http"

func stub(name string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		Error(w, http.StatusNotImplemented, name+" not yet implemented")
	}
}
