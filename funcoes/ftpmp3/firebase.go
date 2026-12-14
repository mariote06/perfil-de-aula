package ftpmp3

import (
	"context"
	"os"
	"time"

	"cloud.google.com/go/storage"
	firebase "firebase.google.com/go/v4"
	"firebase.google.com/go/v4/auth"
	"firebase.google.com/go/v4/db"
)

// Valores do projeto (podem ser trocados por variáveis de ambiente).
func env(k, padrao string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return padrao
}

type verificadorFirebase struct{ c *auth.Client }

func (v verificadorFirebase) Verifica(ctx context.Context, tok string) (Utilizador, error) {
	t, err := v.c.VerifyIDToken(ctx, tok)
	if err != nil {
		return Utilizador{}, err
	}
	// a app do professor entra com email e palavra-passe, por isso o email não vem "confirmado";
	// basta o email do token, como nas regras do Firebase (o Firebase não deixa criar outra conta com o mesmo email)
	email, _ := t.Claims["email"].(string)
	return Utilizador{UID: t.UID, Email: email}, nil
}

type baseFirebase struct{ c *db.Client }

func (b baseFirebase) Le(ctx context.Context, caminho string, v any) error {
	return b.c.NewRef(caminho).Get(ctx, v)
}

// No Cloud Run, o SignedURL assina com a conta de serviço da função (API IAM signBlob).
type assinadorStorage struct{ b *storage.BucketHandle }

func (a assinadorStorage) Assina(_ context.Context, objeto string, expira time.Time) (string, error) {
	return a.b.SignedURL(objeto, &storage.SignedURLOptions{Scheme: storage.SigningSchemeV4, Method: "GET", Expires: expira})
}

func novoServicoReal(ctx context.Context) (*Servico, error) {
	app, err := firebase.NewApp(ctx, &firebase.Config{
		ProjectID:   env("PROJETO", "perfil-de-aula"),
		DatabaseURL: env("BASE_URL", "https://perfil-de-aula-default-rtdb.europe-west1.firebasedatabase.app"),
	})
	if err != nil {
		return nil, err
	}
	ac, err := app.Auth(ctx)
	if err != nil {
		return nil, err
	}
	dc, err := app.Database(ctx)
	if err != nil {
		return nil, err
	}
	sc, err := storage.NewClient(ctx)
	if err != nil {
		return nil, err
	}
	return &Servico{
		V: verificadorFirebase{ac}, B: baseFirebase{dc},
		A:     assinadorStorage{sc.Bucket(env("BALDE", "perfil-de-aula.firebasestorage.app"))},
		Agora: time.Now, Extra: origensExtra(),
	}, nil
}
