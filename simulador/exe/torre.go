// Renderização na torre: os aparelhos mandam a casa e o ponto de vista, e uma página escondida, aberta aqui com a placa gráfica deste computador, devolve imagens.
// Só existe com -rede. A página escondida abre no primeiro pedido e fecha-se sozinha quando já ninguém está a ver.
package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

const maxAparelhos = 8

type sessao struct {
	casa, estado, imagem []byte
	nCasa, n, p          int
	pendente             bool
	desde, visto         time.Time
}

type torre struct {
	mu       sync.Mutex
	muda     chan struct{} // fecha-se e troca-se a cada mudança
	aps      map[string]*sessao
	chave    string
	cmd      *exec.Cmd
	arrancou time.Time
	abre     func(url string, vulkan bool) *exec.Cmd
	parado   time.Duration // um aparelho calado este tempo deixa de contar
	vive     time.Duration // a página escondida fica aberta este tempo depois do último pedido: preparar a placa é o que mais demora
	semVulk  bool          // o Vulkan não serviu neste computador: volta ao modo normal do navegador
	veio     bool          // a página escondida já pediu trabalho
	arranque time.Duration // tempo para a página dar sinal
}

var idBom = regexp.MustCompile(`^[a-z0-9]{6,16}$`)

func novaTorre() *torre {
	b := make([]byte, 16)
	rand.Read(b)
	return &torre{muda: make(chan struct{}), aps: map[string]*sessao{}, chave: hex.EncodeToString(b), abre: abreOficina, parado: 3 * time.Minute, vive: 15 * time.Minute, arranque: 45 * time.Second}
}

func (t *torre) avisa() { close(t.muda); t.muda = make(chan struct{}) }

// espera até f dar verdadeiro (com o cadeado na mão) ou passar o tempo.
func (t *torre) espera(r *http.Request, d time.Duration, f func() bool) bool {
	fim := time.After(d)
	for {
		t.mu.Lock()
		if f() {
			return true // quem chama solta o cadeado
		}
		c := t.muda
		t.mu.Unlock()
		select {
		case <-c:
		case <-fim:
			return false
		case <-r.Context().Done():
			return false
		}
	}
}

func (t *torre) sessao(id string, cria bool) *sessao {
	s := t.aps[id]
	if s == nil && cria {
		for k, v := range t.aps {
			if time.Since(v.visto) > t.parado {
				delete(t.aps, k)
			}
		}
		if len(t.aps) >= maxAparelhos {
			return nil
		}
		s = &sessao{}
		t.aps[id] = s
	}
	if s != nil {
		s.visto = time.Now()
	}
	return s
}

// liga abre a página escondida, se não estiver aberta. Chamar com o cadeado na mão.
func (t *torre) liga() {
	if t.cmd != nil || time.Since(t.arrancou) < 8*time.Second {
		return
	}
	t.arrancou = time.Now()
	vulkan := !t.semVulk
	t.veio = false
	c := t.abre("http://127.0.0.1"+portaRede+"/#torre="+t.chave, vulkan)
	if c == nil {
		return
	}
	t.cmd = c
	acabou := make(chan struct{})
	go func() {
		c.Wait()
		t.mu.Lock()
		t.cmd = nil
		if vulkan && !t.veio { // nem chegou a abrir
			t.semVulk, t.arrancou = true, time.Time{}
		}
		for _, s := range t.aps {
			s.pendente = s.estado != nil
		}
		t.mu.Unlock()
		close(acabou)
	}()
	go func() {
		select {
		case <-acabou:
			return
		case <-time.After(t.arranque):
		}
		t.mu.Lock()
		mudo := !t.veio
		t.mu.Unlock()
		if mudo {
			c.Process.Kill()
			return
		}
		for {
			select {
			case <-acabou:
				return
			case <-time.After(t.vive / 30):
			}
			t.mu.Lock()
			vivo := false
			for _, s := range t.aps {
				vivo = vivo || time.Since(s.visto) < t.vive
			}
			t.mu.Unlock()
			if !vivo {
				c.Process.Kill()
				return
			}
		}
	}()
}

// oficina: só a página escondida, neste computador e com a chave desta vez.
func (t *torre) oficina(r *http.Request) bool {
	h, _, _ := net.SplitHostPort(r.RemoteAddr)
	ip := net.ParseIP(h)
	return ip != nil && ip.IsLoopback() && r.URL.Query().Get("chave") == t.chave
}

func (t *torre) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	q, que := r.URL.Query(), strings.TrimPrefix(r.URL.Path, "/torre/")
	id, post := q.Get("id"), r.Method == http.MethodPost
	if s := r.Header.Get("Sec-Fetch-Site"); s != "" && s != "same-origin" && s != "none" || !post && r.Method != http.MethodGet {
		http.Error(w, "não", http.StatusForbidden)
		return
	}
	if que == "ha" {
		w.Header().Set("Content-Type", "application/json")
		io.WriteString(w, `{"torre":true}`)
		return
	}
	if que == "trabalho" && t.oficina(r) {
		var m *sessao
		t.mu.Lock()
		t.veio = true
		if q.Get("nova") != "" { // a página acabou de abrir: tudo o que se está a ver é para desenhar outra vez
			for _, s := range t.aps {
				s.pendente = s.estado != nil
			}
		}
		if p := strings.ToLower(q.Get("placa")); !t.semVulk && t.cmd != nil && (strings.Contains(p, "swiftshader") || strings.Contains(p, "llvmpipe")) {
			t.semVulk, t.arrancou = true, time.Time{} // sem placa neste modo: abre outra vez no modo normal
			t.cmd.Process.Kill()
			t.mu.Unlock()
			w.WriteHeader(http.StatusNoContent)
			return
		}
		t.mu.Unlock()
		if !t.espera(r, 20*time.Second, func() bool {
			m = nil
			for k, s := range t.aps {
				if s.pendente && s.casa != nil && s.estado != nil && (m == nil || s.desde.Before(m.desde)) {
					m, id = s, k
				}
			}
			return m != nil
		}) {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		m.pendente = false
		b, _ := json.Marshal(map[string]any{"id": id, "casa": m.nCasa, "estado": json.RawMessage(m.estado)})
		t.mu.Unlock()
		w.Write(b)
		return
	}
	if !idBom.MatchString(id) {
		http.NotFound(w, r)
		return
	}
	var corpo []byte
	if post {
		var e error
		if corpo, e = io.ReadAll(http.MaxBytesReader(w, r.Body, 12<<20)); e != nil {
			http.Error(w, "grande de mais", http.StatusRequestEntityTooLarge)
			return
		}
	}
	switch {
	case que == "casa" && !post && t.oficina(r):
		t.mu.Lock()
		var b []byte
		if s := t.aps[id]; s != nil {
			b = s.casa
		}
		t.mu.Unlock()
		if b == nil {
			http.NotFound(w, r)
			return
		}
		w.Write(b)
	case (que == "casa" || que == "pede") && post:
		if !json.Valid(corpo) || que == "pede" && len(corpo) > 1<<20 {
			http.Error(w, "não", http.StatusBadRequest)
			return
		}
		t.mu.Lock()
		defer t.mu.Unlock()
		s := t.sessao(id, true)
		if s == nil {
			http.Error(w, "já há muitos aparelhos", http.StatusServiceUnavailable)
			return
		}
		if que == "casa" {
			s.casa = corpo
			s.nCasa++
		} else {
			s.estado = corpo
		}
		if !s.pendente {
			s.desde = time.Now()
		}
		s.pendente = s.estado != nil
		t.liga()
		t.avisa()
		w.WriteHeader(http.StatusNoContent)
	case que == "pronto" && post && t.oficina(r):
		t.mu.Lock()
		defer t.mu.Unlock()
		if s := t.aps[id]; s != nil && len(corpo) > 0 {
			s.imagem = corpo
			s.n++
			s.p, _ = strconv.Atoi(q.Get("p"))
			t.avisa()
		}
		w.WriteHeader(http.StatusNoContent)
	case que == "ve" && !post:
		n, _ := strconv.Atoi(q.Get("n"))
		t.mu.Lock()
		if s := t.sessao(id, false); s != nil && s.estado != nil {
			t.liga()
		}
		t.mu.Unlock()
		if !t.espera(r, 10*time.Second, func() bool { s := t.aps[id]; return s != nil && s.imagem != nil && s.n != n }) {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		s := t.aps[id]
		b, k, p := s.imagem, s.n, s.p
		t.mu.Unlock()
		w.Header().Set("Content-Type", "image/jpeg")
		w.Header().Set("X-N", strconv.Itoa(k))
		w.Header().Set("X-P", strconv.Itoa(p))
		w.Write(b)
	default:
		http.NotFound(w, r)
	}
}

// abreOficina abre o Chrome ou o Edge sem janela, com a placa gráfica.
func abreOficina(u string, vulkan bool) *exec.Cmd {
	l := []string{os.Getenv("CASA_BROWSER")}
	for _, p := range []string{`Google\Chrome\Application\chrome.exe`, `Microsoft\Edge\Application\msedge.exe`} {
		for _, v := range []string{"ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"} {
			if d := os.Getenv(v); d != "" {
				l = append(l, filepath.Join(d, p))
			}
		}
	}
	perfil := filepath.Join(os.TempDir(), "SimuladorDaCasa-torre")
	for _, x := range l {
		if _, e := os.Stat(x); x == "" || e != nil {
			continue
		}
		a := append([]string{"--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--force_high_performance_gpu", "--user-data-dir=" + perfil, "--no-first-run", "--no-default-browser-check", "--mute-audio", "--window-size=1600,1000", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"}, strings.Fields(os.Getenv("CASA_BROWSER_MAIS"))...)
		if vulkan { // em Direct3D a placa da torre levou mais de 4 minutos a preparar a imagem realista; em Vulkan, menos de 1
			a = append(a, "--use-angle=vulkan", "--enable-features=Vulkan")
		}
		c := exec.Command(x, append(a, u)...)
		if c.Start() == nil {
			return c
		}
	}
	return nil
}
