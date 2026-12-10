# PlayRide Professor (app instalada)

A app do professor instalada no PC (Windows ou Mac). Abre o mesmo PlayRide de sempre (`playride-coach.web.app`), por isso as atualizações chegam quando publicas no GitHub, sem reinstalar. A diferença é que a análise de áudio do Estúdio (as ondas detalhadas) é feita em Rust, fora da janela, e o ecrã não prende.

## Onde pôr no GitHub
- A pasta `desktop/` vai para a raiz do repositório `mariote06/perfil-de-aula`.
- O ficheiro `desktop/.github/workflows/app-professor.yml` vai para `.github/workflows/app-professor.yml`, na raiz do repositório, ao lado das outras ações.

## Gerar os instaladores
GitHub → Actions → **App do professor** → **Run workflow**. Ao fim de uns 10 minutos, na execução, em **Artifacts**:
- `PlayRide-Professor-windows` → `PlayRide-Professor-1.0.0-win-x64.exe`
- `PlayRide-Professor-mac` → um `.dmg` para Mac Apple Silicon (arm64) e outro para Mac Intel (x64)

## Instalar
- **Windows:** abre o `.exe`. Como não está assinado, o Windows mostra "O Windows protegeu o computador": carrega em **Mais informações → Executar mesmo assim**.
- **Mac:** abre o `.dmg` e arrasta a app para Aplicações. Na 1.ª vez: botão direito na app → **Abrir** → **Abrir** (não está notarizada pela Apple).

## Primeira vez
1. A app precisa de internet na 1.ª abertura. Depois abre sem internet.
2. Inicia sessão como no Chrome.
3. No Chrome: Estúdio → **💾 Cópia**. Na app: Estúdio → **📥 Repor** com esse ficheiro.
4. Na app: **📁 Ligar pasta** e escolhe a mesma pasta das músicas.

## Voltar atrás
Desinstala a app e continua no Chrome. O que mudaste na biblioteca passa com 💾 Cópia (na app) e 📥 Repor (no Chrome), respondendo OK a "ficar com os dados da cópia".

## Para programadores
- `native/`: Rust (napi-rs + symphonia). `cargo test --release` dentro de `native/`.
- `npm ci && npm run nativo && npm start` para correr no PC.
- `PLAYRIDE_URL=http://localhost:8080/perfil-de-aula.html npm start` para testar com uma cópia local do site.
