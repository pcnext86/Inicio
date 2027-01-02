package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os/exec"
	"strings"
	"testing"
	"time"
)

func TestTorre(t *testing.T) {
	to := novaTorre()
	abriu := ""
	to.abre = func(u string, _ bool) *exec.Cmd { abriu = u; return nil }
	pede := func(met, u, corpo, de string, cab ...string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(met, u, strings.NewReader(corpo))
		r.RemoteAddr = de + ":999"
		for i := 0; i+1 < len(cab); i += 2 {
			r.Header.Set(cab[i], cab[i+1])
		}
		w := httptest.NewRecorder()
		to.ServeHTTP(w, r)
		return w
	}
	const fora, ca = "192.168.1.50", "127.0.0.1"
	if w := pede("GET", "/torre/ha", "", fora); w.Code != 200 || !strings.Contains(w.Body.String(), "true") {
		t.Fatal("ha", w.Code)
	}
	if w := pede("GET", "/torre/ha", "", fora, "Sec-Fetch-Site", "cross-site"); w.Code != 403 {
		t.Fatal("outro sítio entrou", w.Code)
	}
	if w := pede("POST", "/torre/casa?id=abcdef1", `{"a":1}`, fora); w.Code != 204 {
		t.Fatal("casa", w.Code)
	}
	if w := pede("POST", "/torre/pede?id=abcdef1", `{"cam":[1]}`, fora); w.Code != 204 || !strings.HasSuffix(abriu, to.chave) {
		t.Fatal("pede", w.Code, abriu)
	}
	if w := pede("POST", "/torre/pede?id=abcdef1", `não`, fora); w.Code != 400 {
		t.Fatal("aceitou lixo", w.Code)
	}
	// o trabalho e a casa só para a página escondida
	for _, x := range [][2]string{{fora, to.chave}, {ca, "x"}} {
		if w := pede("GET", "/torre/trabalho?chave="+x[1], "", x[0]); w.Code != 404 {
			t.Fatal("trabalho dado a", x, w.Code)
		}
		if w := pede("GET", "/torre/casa?id=abcdef1&chave="+x[1], "", x[0]); w.Code != 404 {
			t.Fatal("casa dada a", x, w.Code)
		}
		if w := pede("POST", "/torre/pronto?id=abcdef1&chave="+x[1], "jpg", x[0]); w.Code != 404 {
			t.Fatal("imagem aceite de", x, w.Code)
		}
	}
	var tr struct {
		ID     string
		Casa   int
		Estado map[string]any
	}
	if w := pede("GET", "/torre/trabalho?chave="+to.chave, "", ca); json.Unmarshal(w.Body.Bytes(), &tr) != nil || tr.ID != "abcdef1" || tr.Casa != 1 || tr.Estado["cam"] == nil {
		t.Fatal("trabalho", w.Body.String())
	}
	if w := pede("GET", "/torre/casa?id=abcdef1&chave="+to.chave, "", ca); w.Body.String() != `{"a":1}` {
		t.Fatal("casa", w.Body.String())
	}
	// quem espera recebe logo que a imagem chega
	c := make(chan *httptest.ResponseRecorder)
	go func() { c <- pede("GET", "/torre/ve?id=abcdef1&n=0", "", fora) }()
	time.Sleep(30 * time.Millisecond)
	pede("POST", "/torre/pronto?p=6&id=abcdef1&chave="+to.chave, "jpg", ca)
	select {
	case w := <-c:
		b, _ := io.ReadAll(w.Body)
		if w.Code != 200 || string(b) != "jpg" || w.Header().Get("X-N") != "1" || w.Header().Get("X-P") != "6" {
			t.Fatal("ve", w.Code, string(b), w.Header())
		}
	case <-time.After(3 * time.Second):
		t.Fatal("a imagem não chegou")
	}
	for i := 0; i < maxAparelhos; i++ {
		pede("POST", "/torre/casa?id=outros"+string(rune('a'+i)), `{}`, fora)
	}
	if w := pede("POST", "/torre/casa?id=demais1", `{}`, fora); w.Code != http.StatusServiceUnavailable {
		t.Fatal("aparelhos a mais", w.Code)
	}
}

// Sem sinal da página aberta em Vulkan, ou sem placa nesse modo, a seguinte abre no modo normal.
func TestVoltaDoVulkan(t *testing.T) {
	for _, caso := range []string{"muda", "swiftshader"} {
		to := novaTorre()
		to.arranque = 100 * time.Millisecond
		if caso == "swiftshader" {
			to.arranque = time.Minute
		}
		modos := make(chan bool, 4)
		to.abre = func(u string, v bool) *exec.Cmd {
			c := exec.Command("sleep", "30")
			if c.Start() != nil {
				t.Skip("sem sleep")
			}
			t.Cleanup(func() { c.Process.Kill() })
			modos <- v
			return c
		}
		abre := func() { to.mu.Lock(); to.liga(); to.mu.Unlock() }
		abre()
		if !<-modos {
			t.Fatal("a primeira devia ser em Vulkan")
		}
		if caso == "swiftshader" {
			r := httptest.NewRequest("GET", "/torre/trabalho?placa=Google+SwiftShader&chave="+to.chave, nil)
			r.RemoteAddr = "127.0.0.1:9"
			to.ServeHTTP(httptest.NewRecorder(), r)
		}
		for i := 0; i < 100; i++ {
			time.Sleep(20 * time.Millisecond)
			abre()
			if len(modos) > 0 {
				break
			}
		}
		if len(modos) == 0 || <-modos {
			t.Fatal(caso, ": não voltou ao modo normal")
		}
	}
}
