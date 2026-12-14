package ftpmp3

// Teste com os emuladores do Firebase (auth + database). Só corre com FTP_EMULADORES=1:
//   firebase emulators:start --only auth,database --project demo-pr
//   FTP_EMULADORES=1 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000 go test -run Emuladores -v ./...

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"os"
	"testing"
	"time"

	firebase "firebase.google.com/go/v4"
	"firebase.google.com/go/v4/auth"
)

func entraNoEmulador(t *testing.T, email, pass string) (tok, uid string) {
	t.Helper()
	corpo, _ := json.Marshal(map[string]any{"email": email, "password": pass, "returnSecureToken": true})
	r, err := http.Post("http://"+os.Getenv("FIREBASE_AUTH_EMULATOR_HOST")+"/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo", "application/json", bytes.NewReader(corpo))
	if err != nil {
		t.Fatal(err)
	}
	defer r.Body.Close()
	var v struct{ IdToken, LocalId string }
	json.NewDecoder(r.Body).Decode(&v)
	if v.IdToken == "" {
		t.Fatalf("não entrou (%d)", r.StatusCode)
	}
	return v.IdToken, v.LocalId
}

func TestEmuladores(t *testing.T) {
	if os.Getenv("FTP_EMULADORES") != "1" {
		t.Skip("sem emuladores")
	}
	ctx := context.Background()
	app, err := firebase.NewApp(ctx, &firebase.Config{ProjectID: "demo-pr", DatabaseURL: "localhost:9000?ns=demo-pr"})
	if err != nil {
		t.Fatal(err)
	}
	ac, err := app.Auth(ctx)
	if err != nil {
		t.Fatal(err)
	}
	dc, err := app.Database(ctx)
	if err != nil {
		t.Fatal(err)
	}
	ac.CreateUser(ctx, (&auth.UserToCreate{}).Email("ana@x.pt").Password("segredo123"))
	tok, uid := entraNoEmulador(t, "ana@x.pt", "segredo123")
	agora := time.Now()
	must := func(err error) {
		if err != nil {
			t.Fatal(err)
		}
	}
	must(dc.NewRef("ftpTeste/mp3").Set(ctx, map[string]any{"path": "ftp-teste/x.mp3", "nome": "Teste", "dur": 3480.5}))
	must(dc.NewRef("ftpPins/654321").Set(ctx, map[string]any{"c": agora.UnixMilli(), "por": "m", "u": uid, "n": "Ana", "t": agora.Add(-time.Minute).UnixMilli()}))
	must(dc.NewRef("ftpAtivo/"+uid).Set(ctx, map[string]any{"pin": "654321", "t": agora.UnixMilli()}))
	a := &assinFalso{}
	s := &Servico{V: verificadorFirebase{ac}, B: baseFirebase{dc}, A: a, Agora: time.Now}
	u, err := s.V.Verifica(ctx, tok)
	if err != nil || u.UID != uid || u.Email != "" {
		t.Fatalf("token: %+v %v (email não confirmado não pode contar como gestor)", u, err)
	}
	r, err := s.Link(ctx, u)
	if err != nil {
		t.Fatalf("link: %v", err)
	}
	if d := time.Until(time.UnixMilli(r.Exp)); d < 72*time.Minute || d > 74*time.Minute {
		t.Fatalf("validade %v", d)
	}
	t.Logf("link até %v: %s", time.UnixMilli(r.Exp).Format(time.TimeOnly), r.URL)
	must(dc.NewRef("ftpPins/654321/f").Set(ctx, time.Now().UnixMilli()))
	if _, err := s.Link(ctx, u); err == nil || err.Error() != "teste-feito" {
		t.Fatalf("depois do teste devia recusar: %v", err)
	}
	if _, err := s.V.Verifica(ctx, "nao-e-um-token"); err == nil {
		t.Fatal("token inválido devia falhar")
	}
}
