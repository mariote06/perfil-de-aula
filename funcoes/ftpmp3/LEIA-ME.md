# Música do teste de FTP (serviço ftpmp3)

Pequena função em Go no Google Cloud (Cloud Run functions, `europe-west1`). Dá à app do aluno um
link do MP3 do teste que **caduca sozinho**: só a quem tem um PIN do teste em uso, nunca depois
de o bloco do teste acabar, e com validade de duração da música + 15 min (máximo 4 h depois de usar o PIN).

- Endereço: `https://europe-west1-perfil-de-aula.cloudfunctions.net/ftpmp3` (POST, `Authorization: Bearer <token do Firebase>`)
- Lê: `ftpTeste/mp3` { path, nome, dur }, `ftpAtivo/<uid>` { pin, t }, `ftpPins/<pin>` { u, t, f }
- O MP3 fica em `ftp-teste/` no Storage: só os gestores lhe chegam diretamente (ver `storage.rules`).

## Instalar / atualizar
Cloud Shell, na pasta desta função: `bash instalar.sh`.

## Testes
- `go test ./...`
- Com emuladores: `firebase emulators:start --only auth,database --project demo-pr` e
  `FTP_EMULADORES=1 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 go test -run Emuladores -v ./...`
