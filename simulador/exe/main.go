// Simulador da Casa para Windows: mostra a página numa janela própria.
// O programa só lê: o único pedido que faz à casa é um GET à Casa 3D, quando se carrega em «Copiar o estado real da casa».
// As «Luzes reais» são da página (src/ha.js): fala diretamente com o Home Assistant, com a conta de quem lá entrou.
// Nunca traz chaves. A casa vem de um ficheiro do próprio computador ou, numa construção privada, já dentro da página.
// Com -rede não abre janela: mostra a página a qualquer browser da rede de casa (porta 47317), sem acesso ao estado real.
//
//	simulador-casa.json   a casa (na pasta do utilizador ou ao lado do .exe); sem ele abre a casa de exemplo
//	casa3d-token.json     {"token":"…"} a mesma chave só de leitura que a Planta já usa
package main

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

//go:embed simulador.html
var pagina []byte

const morada = "127.0.0.1:47316" // sempre a mesma, para o browser se lembrar das mudanças
const portaRede = ":47317"
const torreRede = "http://192.168.1.104:47317"
const casa3d = "http://192.168.1.104:6082/api/casa3d?lista=1"

func ficheiro(nome string) ([]byte, string) {
	var sitios []string
	if h, e := os.UserHomeDir(); e == nil {
		sitios = append(sitios, h)
	}
	if x, e := os.Executable(); e == nil {
		sitios = append(sitios, filepath.Dir(x))
	}
	for _, d := range sitios {
		f := filepath.Join(d, nome)
		if b, e := os.ReadFile(f); e == nil {
			return bytes.TrimPrefix(b, []byte("\xef\xbb\xbf")), f
		}
	}
	return nil, ""
}

func comCasa() []byte {
	b, _ := ficheiro("simulador-casa.json")
	if b == nil || !json.Valid(b) {
		return pagina
	}
	var s bytes.Buffer
	s.WriteString("<script>window.CASA=")
	json.HTMLEscape(&s, b)
	s.WriteString("</script>")
	return bytes.Replace(pagina, []byte("<script>"), append(s.Bytes(), []byte("<script>")...), 1)
}

func erro(w http.ResponseWriter, t string) {
	w.WriteHeader(http.StatusBadGateway)
	json.NewEncoder(w).Encode(map[string]string{"erro": t})
}

func real(url string) http.HandlerFunc {
	cl := &http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		b, f := ficheiro("casa3d-token.json")
		var c struct{ Token, Cabecalho, Prefixo string }
		if b == nil {
			erro(w, "Falta o ficheiro casa3d-token.json na pasta do utilizador deste computador.")
			return
		}
		if json.Unmarshal(b, &c) != nil || strings.TrimSpace(c.Token) == "" {
			erro(w, "O ficheiro "+f+" não tem a chave.")
			return
		}
		if c.Cabecalho == "" {
			c.Cabecalho = "X-Planta"
		}
		q, _ := http.NewRequest(http.MethodGet, url, nil)
		q.Header.Set(c.Cabecalho, c.Prefixo+strings.TrimSpace(c.Token))
		p, e := cl.Do(q)
		if e != nil {
			erro(w, "Não cheguei à Casa 3D. A torre está ligada e este computador está na rede de casa?")
			return
		}
		defer p.Body.Close()
		if p.StatusCode != 200 {
			erro(w, fmt.Sprintf("A Casa 3D respondeu %d.", p.StatusCode))
			return
		}
		io.Copy(w, io.LimitReader(p.Body, 8<<20))
	}
}

func rotas(url string) http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Write(comCasa())
	})
	m.HandleFunc("GET /ola", func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "simulador-da-casa") })
	m.HandleFunc("GET /real", real(url))
	m.Handle("/torre/", aTorre(torreRede))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s := r.Header.Get("Sec-Fetch-Site"); r.Host != morada || (s == "cross-site" || s == "same-site") && !(r.URL.Path == "/" && r.Header.Get("Sec-Fetch-Mode") == "navigate" && r.Header.Get("Sec-Fetch-Dest") == "document") {
			http.Error(w, "não", http.StatusForbidden)
			return
		}
		m.ServeHTTP(w, r)
	})
}

// aTorre passa os pedidos da janela do .exe para a torre, que é quem desenha.
func aTorre(onde string) http.Handler {
	u, _ := url.Parse(onde)
	p := &httputil.ReverseProxy{Rewrite: func(q *httputil.ProxyRequest) {
		q.SetURL(u)
		q.Out.Header.Del("Cookie")
		q.Out.Header.Del("Origin")
	}, ErrorHandler: func(w http.ResponseWriter, _ *http.Request, _ error) { erro(w, "A torre não responde.") }}
	return p
}

// daCasa diz se o endereço é deste computador ou da rede de casa.
func daCasa(ip net.IP) bool { return ip != nil && (ip.IsLoopback() || ip.IsPrivate()) }

// naRede mostra só a página. Não tem o /real: quem estiver na rede não fica a ver o estado da casa.
func naRede() http.Handler {
	t := novaTorre()
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		de, _, _ := net.SplitHostPort(r.RemoteAddr)
		nome, _, e := net.SplitHostPort(r.Host)
		if e != nil {
			nome = r.Host
		}
		// um nome da internet a apontar para cá (DNS trocado) não entra
		certo := daCasa(net.ParseIP(nome)) || nome != "" && !strings.ContainsAny(nome, ".:") || strings.HasSuffix(nome, ".local")
		if !certo || !daCasa(net.ParseIP(de)) {
			http.Error(w, "não", http.StatusForbidden)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/torre/") {
			t.ServeHTTP(w, r)
			return
		}
		if r.URL.Path != "/" || r.Method != http.MethodGet {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Write(comCasa())
	})
}

// abre a janela e só volta quando ela se fecha; false se não houver Edge nem Chrome.
func janela(u string) bool {
	perfil := filepath.Join(os.Getenv("LOCALAPPDATA"), "SimuladorDaCasa")
	for _, v := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
		for _, p := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`} {
			x := filepath.Join(os.Getenv(v), p)
			if _, e := os.Stat(x); os.Getenv(v) == "" || e != nil {
				continue
			}
			c := exec.Command(x, "--app="+u, "--start-maximized", "--user-data-dir="+perfil, "--no-first-run", "--no-default-browser-check")
			if c.Start() == nil {
				c.Wait()
				return true
			}
		}
	}
	return false
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "-rede" {
		s := &http.Server{Addr: portaRede, Handler: naRede(), ReadHeaderTimeout: 10 * time.Second}
		if s.ListenAndServe() != nil {
			os.Exit(1)
		}
	}
	u := "http://" + morada + "/"
	l, e := net.Listen("tcp", morada)
	if e == nil {
		go http.Serve(l, rotas(casa3d))
	}
	if !janela(u) {
		exec.Command("rundll32", "url.dll,FileProtocolHandler", u).Start()
		if e == nil {
			time.Sleep(12 * time.Hour)
		}
	}
}
