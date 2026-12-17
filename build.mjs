// Cria as pastas que vão para o site: o JavaScript das páginas é ofuscado.
// O código legível fica só neste repositório.
//   dist/        -> perfil-de-aula.web.app  (endereço antigo, continua a funcionar)
//   dist-coach/  -> playride-coach.web.app  (professores: a página inicial é a app do professor)
//   dist-aluno/  -> playride.web.app        (alunos: a página inicial é a app do aluno)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import JavaScriptObfuscator from 'javascript-obfuscator';

const PAGES = ['perfil-de-aula.html', 'aula-ao-vivo.html', 'index.html', 'projecao.html'];   // projecao.html: 📺 projeção da aula no PC de casa
const COPY = ['sw.js', 'manifest.json', 'manifest-prof.json', 'manifest-projecao.json', 'icon-192.png', 'icon-512.png', 'icon-prof-192.png', 'icon-prof-512.png', 'icon-maskable-192.png', 'icon-maskable-512.png', 'instalar.js', 'logo-sala.png', 'logo-parceiro.png',
  'ciclista_m.glb', 'ciclista_f.glb', 'bonecos-ajustes.json',
  'yamnet.tflite', 'yamnet-LICENCA.txt'];   // corpos dos ciclistas realistas e afinações feitas no editor-bonecos.html (o editor não vai para o site) · 🎭 YAMNet (Google, Apache 2.0) para o estilo das músicas no Estúdio
const OPTIONS = {
  compact: true,
  simplify: true,
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayThreshold: 0.75,
  splitStrings: true,
  splitStringsChunkLength: 8,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  selfDefending: false,
  unicodeEscapeSequence: false
};

const built = {};
for (const page of PAGES) {
  if (!existsSync(page)) continue;
  let html = readFileSync(page, 'utf8');
  // carimbo da versão (data e hora da publicação, hora de Lisboa): para confirmar no telemóvel que a app já é a nova
  const agora = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date()).replace(',', '');
  html = html.replace(/versão \d\d\/\d\d \d\d:\d\d/g, 'versão ' + agora);
  let n = 0;
  // também a caixa da análise de músicas do Estúdio (<script type="text/js-worker">), que corre em workers à parte
  html = html.replace(/<script( type="text\/js-worker"[^>]*)?>([\s\S]*?)<\/script>/g, (all, attrs, code) => {
    n++;
    const out = JavaScriptObfuscator.obfuscate(code, OPTIONS).getObfuscatedCode();
    return '<script' + (attrs || '') + '>' + out.replace(/<\/script/gi, '<\\/script') + '</script>';
  });
  built[page] = html;
  console.log(`${page}: ${n} script(s) ofuscado(s)`);
}

function site(dir, home, manifest) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
  for (const [page, html] of Object.entries(built)) writeFileSync(`${dir}/${page}`, html);
  for (const f of COPY) if (existsSync(f)) copyFileSync(f, `${dir}/${f}`);
  if (home) {
    writeFileSync(`${dir}/index.html`, built[home]);
    const m = JSON.parse(readFileSync(manifest, 'utf8'));
    m.id = './'; m.start_url = './';
    writeFileSync(`${dir}/${manifest}`, JSON.stringify(m, null, 2));
  }
  console.log(`${dir}: pronto`);
}

site('dist', null, null);
site('dist-coach', 'perfil-de-aula.html', 'manifest-prof.json');
site('dist-aluno', 'aula-ao-vivo.html', 'manifest.json');
