// 🌐 PlayRide multilíngua (pt · en · fr)
// O código das apps continua a escrever em português; este tradutor troca o texto no ecrã antes de ser pintado
// (MutationObserver corre antes da pintura, por isso o português nunca chega a aparecer).
// Dicionários: script type="application/json" class="i18n-dic" data-lang="en" com {"texto pt":"texto en", …}
// Ordem de procura num texto: 1) frase inteira; 2) frase com os números trocados por {#}; 3) pedaços conhecidos, do maior para o menor.
// Elementos com data-noi18n (nomes de alunos, aulas, músicas…) nunca são traduzidos.
(function(){
  const LANGS = ['pt', 'en', 'fr'], LS = 'prLang', LOC = { pt: 'pt-PT', en: 'en-GB', fr: 'fr-FR' };
  function detecta(){
    try{ const q = new URLSearchParams(location.search).get('lang'); if(LANGS.includes(q)){ localStorage.setItem(LS, q); return q; } }catch(e){}
    try{ const v = localStorage.getItem(LS); if(LANGS.includes(v)) return v; }catch(e){}
    const n = String((navigator.languages && navigator.languages[0]) || navigator.language || 'pt').slice(0, 2).toLowerCase();
    return LANGS.includes(n) ? n : 'en';   // outras línguas (es, de…) → inglês
  }
  const lang = detecta();
  const I = window.I18N = { lang, loc: LOC[lang], langs: LANGS,
    set(l){ if(!LANGS.includes(l) || l === lang) return; try{ localStorage.setItem(LS, l); }catch(e){} location.reload(); },
    t: s=> s, tv(s, vars){ let o = I.t(s); Object.keys(vars || {}).forEach(k=> o = o.split('{' + k + '}').join(vars[k])); return o; },
    falta: new Set() };
  document.documentElement.lang = LOC[lang];
  I.arranca = ()=>{};
  if(lang === 'pt') return;

  const EX = new Map(), NX = new Map(), IDX = new Map();
  const NUM = /\d+(?:[.,:]\d+)*/g, LETRA = /[\p{L}\p{N}]/u, PRIMEIRA = /^(?:[\p{L}\p{N}]+|\S)/u;
  const norm = s=> s.replace(NUM, '{#}');
  function carrega(){
    document.querySelectorAll('script.i18n-dic[data-lang="' + lang + '"]').forEach(sc=>{ let d = {}; try{ d = JSON.parse(sc.textContent); }catch(e){ return; }
      Object.keys(d).forEach(k=>{ const v = d[k]; if(typeof v !== 'string' || !v) return; EX.set(k, v);
        if(/\d/.test(k)) NX.set(norm(k), norm(v));   // modelo com números: os números do texto real entram no lugar dos {#}
        if(k.length >= 2){ const m = k.match(PRIMEIRA); if(m){ const a = IDX.get(m[0]) || []; a.push(k); IDX.set(m[0], a); } } }); sc.remove(); });
    IDX.forEach(a=> a.sort((x, y)=> y.length - x.length));
  }
  // pedaços: percorre o texto palavra a palavra e troca o maior pedaço conhecido que começa ali
  function pedacos(s){
    let o = '', i = 0, mudou = false;
    while(i < s.length){
      const c = s[i];
      if(/\s/.test(c) || (i > 0 && LETRA.test(s[i - 1]) && LETRA.test(c))){ o += c; i++; continue; }
      const m = s.slice(i, i + 40).match(PRIMEIRA), L = m && IDX.get(m[0]);
      let hit = null;
      if(L) for(const k of L){ if(s.startsWith(k, i)){ const nx = s[i + k.length]; if(nx === undefined || !LETRA.test(nx) || !LETRA.test(k[k.length - 1])){ hit = k; break; } } }
      if(hit){ o += EX.get(hit); i += hit.length; mudou = true; }
      else { const w = m ? m[0] : c; o += w; i += w.length; }
    }
    return mudou ? o : s;
  }
  const CACHE = new Map();
  function tx(s){
    if(!s || !LETRA.test(s)) return s;
    const hc = CACHE.get(s); if(hc !== undefined) return hc;
    const a = s.match(/^\s*/)[0], z = s.match(/\s*$/)[0], m = s.trim();
    let r = EX.get(m);
    if(r === undefined && /\d/.test(m)){ const t = NX.get(norm(m)); if(t !== undefined){ const ns = m.match(NUM); let k = 0; r = t.replace(/\{#\}/g, ()=> ns[k++] || ''); } }
    if(r === undefined){ const p = pedacos(m); r = p; if(p === m && /[áàâãéêíóôõúç]|\b(não|de|para|com|teu|tua)\b/i.test(m)) I.falta.add(m); }
    if(lang === 'en') r = r.replace(/(\d),(\d)/g, '$1.$2');   // em inglês as casas decimais levam ponto
    const out = a + r + z; if(CACHE.size > 4000) CACHE.clear(); CACHE.set(s, out); return out;
  }
  I.t = s=> tx(String(s));

  const FEITO = new WeakMap(), ATR = ['placeholder', 'title', 'aria-label', 'alt'];
  const salta = el=> !el || (el.closest && el.closest('[data-noi18n],script,style,textarea,code,pre'));
  function texto(n){ const v = n.data; if(FEITO.get(n) === v) return; if(salta(n.parentElement)) { FEITO.set(n, v); return; }
    const o = tx(v); FEITO.set(n, o); if(o !== v) n.data = o; }
  function atributo(el, a){ const v = el.getAttribute(a); if(!v || salta(el)) return; const k = el.__i18 || (el.__i18 = {}); if(k[a] === v) return; const o = tx(v); k[a] = o; if(o !== v) el.setAttribute(a, o); }
  function percorre(r){
    if(r.nodeType === 3){ texto(r); return; } if(r.nodeType !== 1 && r.nodeType !== 9 && r.nodeType !== 11) return;
    if(r.nodeType === 1){ if(salta(r)) return; ATR.forEach(a=> r.hasAttribute(a) && atributo(r, a)); }
    const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); let n; while((n = w.nextNode())) texto(n);
    if(r.querySelectorAll) r.querySelectorAll('[placeholder],[title],[aria-label],[alt]').forEach(el=> ATR.forEach(a=> el.hasAttribute(a) && atributo(el, a)));
  }
  const mo = new MutationObserver(L=>{ for(const m of L){
    if(m.type === 'characterData') texto(m.target);
    else if(m.type === 'attributes') atributo(m.target, m.attributeName);
    else m.addedNodes.forEach(percorre); } });
  // arranca logo a seguir aos dicionários (ainda no <head>): o que o browser vai lendo do <body> já entra traduzido
  let on = false;
  I.arranca = ()=>{ if(on) return; on = true; carrega(); percorre(document.documentElement); mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATR }); };
  // janelas nativas
  const A = window.alert, C = window.confirm, P = window.prompt;
  window.alert = m=> A.call(window, tx(String(m)));
  window.confirm = m=> C.call(window, tx(String(m)));
  window.prompt = (m, d)=> P.call(window, tx(String(m)), d);
})();
