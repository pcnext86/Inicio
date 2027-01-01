package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func pede(h http.Handler, metodo, c, host string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(metodo, c, nil)
	r.Host = host
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestSoLe(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	var metodos []string
	casa := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		metodos = append(metodos, r.Method)
		if r.Header.Get("X-Planta") != "abc" {
			w.WriteHeader(401)
			return
		}
		w.Write([]byte(`{"luzes":{}}`))
	}))
	defer casa.Close()
	h := rotas(casa.URL)
	if w := pede(h, "GET", "/real", morada); w.Code != 502 || !strings.Contains(w.Body.String(), "casa3d-token.json") {
		t.Fatal("sem chave:", w.Code, w.Body)
	}
	os.WriteFile(filepath.Join(home, "casa3d-token.json"), []byte("\xef\xbb\xbf{\"token\":\"abc\"}"), 0o600)
	if w := pede(h, "GET", "/real", morada); w.Code != 200 || w.Body.String() != `{"luzes":{}}` {
		t.Fatal("com chave:", w.Code, w.Body)
	}
	if w := pede(h, "POST", "/real", morada); w.Code != 405 {
		t.Fatal("POST devia ser recusado:", w.Code)
	}
	if w := pede(h, "GET", "/real", "mau.example"); w.Code != 403 {
		t.Fatal("outro nome devia ser recusado:", w.Code)
	}
	if strings.Join(metodos, ",") != "GET" {
		t.Fatal("a casa só pode receber GET:", metodos)
	}
}

func TestCasa(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	h := rotas("")
	if strings.Contains(pede(h, "GET", "/", morada).Body.String(), "window.CASA={\"nome") {
		t.Fatal("não devia trazer casa")
	}
	os.WriteFile(filepath.Join(home, "simulador-casa.json"), []byte(`{"nome":"</script>"}`), 0o600)
	if b := pede(h, "GET", "/", morada).Body.String(); !strings.Contains(b, `window.CASA={"nome":"\u003c/script\u003e"}`) {
		t.Fatal("casa não entrou")
	}
}
