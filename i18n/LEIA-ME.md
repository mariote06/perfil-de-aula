# PlayRide multilíngua (pt · en · fr)

- `core.js`: tradutor que corre no browser. O código das apps escreve em português e o tradutor troca o texto no ecrã antes de ser pintado.
- `<app>.en.json` / `<app>.fr.json`: dicionários (português → língua). `comum.*.json` vale para todas as apps.
- `injeta.py <app.html> <prefixos…>`: mete o tradutor e os dicionários no `<head>` da app (entre `<!--i18n:inicio-->` e `<!--i18n:fim-->`).
  - app do aluno: `python3 injeta.py aula-ao-vivo.html aluno aluno2`
- Elementos com `data-noi18n` nunca são traduzidos.
- A língua escolhe-se pela do telemóvel ou com `?lang=en`; fica guardada em `localStorage.prLang`.
- Esta pasta não vai para o site (a deploy só copia a lista de `build/build.mjs`).
