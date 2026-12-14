// Package ftpmp3 dá a música do teste de FTP a quem tem um PIN em uso.
//
// A app do aluno chama esta função com o token de sessão do Firebase. A função confirma no
// Realtime Database que o aluno tem um PIN do teste em uso (ftpAtivo/<uid> → ftpPins/<pin>),
// e devolve um link assinado do Storage que caduca sozinho (duração da música + margem,
// nunca para lá das 4 h do PIN). Quando o bloco do teste acaba (ftpPins/<pin>/f), deixa de dar links.
// Os gestores fixos recebem sempre um link (para ouvirem a música na app do professor).
package ftpmp3

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/GoogleCloudPlatform/functions-framework-go/functions"
)

const (
	janelaPin = 4 * time.Hour    // depois de usado, o PIN dá música durante 4 h (igual às regras do Firebase)
	margem    = 15 * time.Minute // o link vale a duração da música mais isto (pausas, aquecimento lento)
	durPadrao = 60 * time.Minute // se não soubermos a duração da música
	minLink   = 5 * time.Minute
)

var gestores = map[string]bool{"marioteixeira.gote@gmail.com": true, "pedrobarbosasousa1994@gmail.com": true}

var origensFixas = map[string]bool{
	"https://playride.web.app": true, "https://playride.firebaseapp.com": true,
	"https://playride-coach.web.app": true, "https://playride-coach.firebaseapp.com": true,
	"https://perfil-de-aula.web.app": true, "https://perfil-de-aula.firebaseapp.com": true,
}

var rePin = regexp.MustCompile(`^[0-9]{6}$`)

// Utilizador é quem fez o pedido (do token do Firebase).
type Utilizador struct{ UID, Email string }

// Dependências externas, trocáveis nos testes.
type Verificador interface {
	Verifica(ctx context.Context, token string) (Utilizador, error)
}
type Base interface {
	Le(ctx context.Context, caminho string, v any) error
}
type Assinador interface {
	Assina(ctx context.Context, objeto string, expira time.Time) (string, error)
}

type Musica struct {
	Path string  `json:"path"`
	Nome string  `json:"nome"`
	Dur  float64 `json:"dur"`
}
type Ativo struct {
	Pin string  `json:"pin"`
	T   float64 `json:"t"`
}
type Pin struct {
	U string  `json:"u"`
	F float64 `json:"f"`
	T float64 `json:"t"`
}

type Resposta struct {
	URL  string  `json:"url"`
	Exp  int64   `json:"exp"`
	Nome string  `json:"nome"`
	Dur  float64 `json:"dur"`
}

// Erro com o código HTTP e um código curto que a app percebe.
type Erro struct {
	Estado int
	Codigo string
}

func (e *Erro) Error() string { return e.Codigo }

// Servico junta as dependências; Agora existe para os testes.
type Servico struct {
	V     Verificador
	B     Base
	A     Assinador
	Agora func() time.Time
	Extra map[string]bool // origens a mais (variável ORIGENS)
}

// Link decide se o utilizador pode ouvir a música e, se puder, devolve o link assinado.
func (s *Servico) Link(ctx context.Context, u Utilizador) (*Resposta, error) {
	agora := s.Agora()
	var m Musica
	if err := s.B.Le(ctx, "ftpTeste/mp3", &m); err != nil {
		return nil, err
	}
	if m.Path == "" || !strings.HasPrefix(m.Path, "ftp-teste/") {
		return nil, &Erro{http.StatusNotFound, "sem-musica"}
	}
	dur := durPadrao
	if m.Dur > 0 {
		dur = time.Duration(m.Dur * float64(time.Second))
	}
	expira := agora.Add(dur + margem)

	if !gestores[strings.ToLower(u.Email)] {
		var a Ativo
		if err := s.B.Le(ctx, "ftpAtivo/"+u.UID, &a); err != nil {
			return nil, err
		}
		if !rePin.MatchString(a.Pin) {
			return nil, &Erro{http.StatusForbidden, "sem-pin"}
		}
		var p Pin
		if err := s.B.Le(ctx, "ftpPins/"+a.Pin, &p); err != nil {
			return nil, err
		}
		usado := time.UnixMilli(int64(p.T))
		switch {
		case p.U != u.UID:
			return nil, &Erro{http.StatusForbidden, "sem-pin"}
		case p.F > 0:
			return nil, &Erro{http.StatusForbidden, "teste-feito"}
		case p.T <= 0 || agora.Sub(usado) >= janelaPin:
			return nil, &Erro{http.StatusForbidden, "pin-caducado"}
		}
		if fim := usado.Add(janelaPin); expira.After(fim) {
			expira = fim
		}
		if expira.Sub(agora) < minLink {
			expira = agora.Add(minLink)
		}
	}
	url, err := s.A.Assina(ctx, m.Path, expira)
	if err != nil {
		return nil, err
	}
	return &Resposta{URL: url, Exp: expira.UnixMilli(), Nome: m.Nome, Dur: m.Dur}, nil
}

func (s *Servico) origemOk(o string) bool {
	if origensFixas[o] || s.Extra[o] {
		return true
	}
	return false
}

// ServeHTTP: POST com "Authorization: Bearer <token do Firebase>".
func (s *Servico) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if o := r.Header.Get("Origin"); o != "" {
		if !s.origemOk(o) {
			http.Error(w, "origem", http.StatusForbidden)
			return
		}
		w.Header().Set("Access-Control-Allow-Origin", o)
		w.Header().Set("Vary", "Origin")
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
		w.Header().Set("Access-Control-Max-Age", "3600")
	}
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		escreveErro(w, &Erro{http.StatusMethodNotAllowed, "metodo"})
		return
	}
	tok, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || tok == "" {
		escreveErro(w, &Erro{http.StatusUnauthorized, "sem-sessao"})
		return
	}
	u, err := s.V.Verifica(r.Context(), tok)
	if err != nil {
		escreveErro(w, &Erro{http.StatusUnauthorized, "sem-sessao"})
		return
	}
	res, err := s.Link(r.Context(), u)
	if err != nil {
		var e *Erro
		if !errors.As(err, &e) {
			log.Printf("ftpmp3: %s: %v", u.UID, err)
			e = &Erro{http.StatusInternalServerError, "erro"}
		}
		escreveErro(w, e)
		return
	}
	json.NewEncoder(w).Encode(res)
}

func escreveErro(w http.ResponseWriter, e *Erro) {
	w.WriteHeader(e.Estado)
	json.NewEncoder(w).Encode(map[string]string{"erro": e.Codigo})
}

var (
	servico   *Servico
	servicoMu sync.Mutex
)

// As ligações ao Firebase abrem no primeiro pedido (e voltam a tentar se falharem).
func entrada(w http.ResponseWriter, r *http.Request) {
	servicoMu.Lock()
	if servico == nil {
		s, err := novoServicoReal(r.Context())
		if err != nil {
			servicoMu.Unlock()
			log.Printf("ftpmp3: arranque: %v", err)
			escreveErro(w, &Erro{http.StatusServiceUnavailable, "arranque"})
			return
		}
		servico = s
	}
	s := servico
	servicoMu.Unlock()
	s.ServeHTTP(w, r)
}

func origensExtra() map[string]bool {
	m := map[string]bool{}
	for _, o := range strings.Split(os.Getenv("ORIGENS"), ",") {
		if o = strings.TrimSpace(o); o != "" {
			m[o] = true
		}
	}
	return m
}

func init() { functions.HTTP("FtpMp3", entrada) }
