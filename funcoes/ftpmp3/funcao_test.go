package ftpmp3

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type verifFalso map[string]Utilizador

func (v verifFalso) Verifica(_ context.Context, t string) (Utilizador, error) {
	if u, ok := v[t]; ok {
		return u, nil
	}
	return Utilizador{}, errors.New("token inválido")
}

type baseFalsa map[string]any

func (b baseFalsa) Le(_ context.Context, c string, v any) error {
	x, ok := b[c]
	if !ok {
		return nil // o Firebase devolve null: o valor fica vazio
	}
	j, _ := json.Marshal(x)
	return json.Unmarshal(j, v)
}

type assinFalso struct{ ultimo time.Time }

func (a *assinFalso) Assina(_ context.Context, o string, e time.Time) (string, error) {
	a.ultimo = e
	return "https://storage.example/" + o + "?exp=" + e.UTC().Format(time.RFC3339), nil
}

var agora = time.Date(2026, 12, 14, 12, 0, 0, 0, time.UTC)

func ms(t time.Time) float64 { return float64(t.UnixMilli()) }

func novo(b baseFalsa) (*Servico, *assinFalso) {
	a := &assinFalso{}
	return &Servico{
		V: verifFalso{"tAna": {UID: "ana", Email: "ana@x.pt"}, "tMario": {UID: "m1", Email: "MarioTeixeira.gote@gmail.com"}, "tRui": {UID: "rui", Email: "rui@x.pt"}},
		B: b, A: a, Agora: func() time.Time { return agora }, Extra: map[string]bool{"http://127.0.0.1:8765": true},
	}, a
}

func baseBoa() baseFalsa {
	return baseFalsa{
		"ftpTeste/mp3":   Musica{Path: "ftp-teste/x.mp3", Nome: "Teste", Dur: 3480},
		"ftpAtivo/ana":   Ativo{Pin: "123456", T: ms(agora.Add(-10 * time.Minute))},
		"ftpPins/123456": Pin{U: "ana", T: ms(agora.Add(-10 * time.Minute))},
	}
}

func pede(s *Servico, tok, origem string) (*httptest.ResponseRecorder, map[string]any) {
	r := httptest.NewRequest(http.MethodPost, "/", nil)
	if tok != "" {
		r.Header.Set("Authorization", "Bearer "+tok)
	}
	if origem != "" {
		r.Header.Set("Origin", origem)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	m := map[string]any{}
	json.Unmarshal(w.Body.Bytes(), &m)
	return w, m
}

func TestAlunoComPinRecebeLinkQueCaduca(t *testing.T) {
	s, a := novo(baseBoa())
	w, m := pede(s, "tAna", "https://playride.web.app")
	if w.Code != 200 || !strings.Contains(m["url"].(string), "ftp-teste/x.mp3") {
		t.Fatalf("esperava link: %d %v", w.Code, m)
	}
	if want := agora.Add(58*time.Minute + margem); !a.ultimo.Equal(want) {
		t.Fatalf("expira %v, esperava %v", a.ultimo, want)
	}
	if w.Header().Get("Access-Control-Allow-Origin") != "https://playride.web.app" || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("cabeçalhos: %v", w.Header())
	}
}

func TestLinkNuncaPassaDas4HorasDoPin(t *testing.T) {
	b := baseBoa()
	b["ftpPins/123456"] = Pin{U: "ana", T: ms(agora.Add(-3*time.Hour - 30*time.Minute))}
	s, a := novo(b)
	if w, _ := pede(s, "tAna", ""); w.Code != 200 {
		t.Fatal(w.Code)
	}
	if want := agora.Add(30 * time.Minute); !a.ultimo.Equal(want) {
		t.Fatalf("expira %v, esperava %v", a.ultimo, want)
	}
}

func TestRecusas(t *testing.T) {
	casos := []struct {
		nome, tok, codigo string
		estado            int
		muda              func(baseFalsa)
	}{
		{"sem sessão", "", "sem-sessao", 401, nil},
		{"token falso", "xpto", "sem-sessao", 401, nil},
		{"aluno sem PIN", "tRui", "sem-pin", 403, nil},
		{"PIN de outro aluno", "tRui", "sem-pin", 403, func(b baseFalsa) { b["ftpAtivo/rui"] = Ativo{Pin: "123456", T: ms(agora)} }},
		{"teste já feito", "tAna", "teste-feito", 403, func(b baseFalsa) { b["ftpPins/123456"] = Pin{U: "ana", T: ms(agora.Add(-time.Hour)), F: ms(agora.Add(-time.Minute))} }},
		{"PIN com mais de 4 h", "tAna", "pin-caducado", 403, func(b baseFalsa) { b["ftpPins/123456"] = Pin{U: "ana", T: ms(agora.Add(-5 * time.Hour))} }},
		{"PIN mal formado", "tAna", "sem-pin", 403, func(b baseFalsa) { b["ftpAtivo/ana"] = Ativo{Pin: "../x", T: ms(agora)} }},
		{"sem música", "tAna", "sem-musica", 404, func(b baseFalsa) { delete(b, "ftpTeste/mp3") }},
		{"caminho fora de ftp-teste/", "tMario", "sem-musica", 404, func(b baseFalsa) { b["ftpTeste/mp3"] = Musica{Path: "musicas/x.mp3"} }},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			b := baseBoa()
			if c.muda != nil {
				c.muda(b)
			}
			s, _ := novo(b)
			w, m := pede(s, c.tok, "")
			if w.Code != c.estado || m["erro"] != c.codigo {
				t.Fatalf("recebi %d %v, esperava %d %s", w.Code, m, c.estado, c.codigo)
			}
		})
	}
}

func TestGestorOuveSemPin(t *testing.T) {
	s, a := novo(baseBoa())
	if w, _ := pede(s, "tMario", ""); w.Code != 200 {
		t.Fatal(w.Code)
	}
	if want := agora.Add(58*time.Minute + margem); !a.ultimo.Equal(want) {
		t.Fatal(a.ultimo)
	}
}

func TestOrigens(t *testing.T) {
	s, _ := novo(baseBoa())
	if w, _ := pede(s, "tAna", "https://site-estranho.com"); w.Code != 403 {
		t.Fatalf("origem estranha: %d", w.Code)
	}
	if w, _ := pede(s, "tAna", "http://127.0.0.1:8765"); w.Code != 200 {
		t.Fatalf("origem extra: %d", w.Code)
	}
	r := httptest.NewRequest(http.MethodOptions, "/", nil)
	r.Header.Set("Origin", "https://playride.web.app")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 204 || !strings.Contains(w.Header().Get("Access-Control-Allow-Headers"), "Authorization") {
		t.Fatalf("preflight: %d %v", w.Code, w.Header())
	}
	g := httptest.NewRequest(http.MethodGet, "/", nil)
	w = httptest.NewRecorder()
	s.ServeHTTP(w, g)
	if w.Code != 405 {
		t.Fatalf("GET: %d", w.Code)
	}
}

func TestErroDaBaseNaoDizNadaAoAluno(t *testing.T) {
	s, _ := novo(baseBoa())
	s.B = baseErro{}
	w, m := pede(s, "tAna", "")
	if w.Code != 500 || m["erro"] != "erro" {
		t.Fatalf("%d %v", w.Code, m)
	}
}

type baseErro struct{}

func (baseErro) Le(context.Context, string, any) error { return errors.New("rede") }
