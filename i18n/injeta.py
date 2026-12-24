# mete o tradutor e os dicionários no <head> de uma app (entre <!--i18n:inicio--> e <!--i18n:fim-->)
# uso: python3 injeta.py <app.html> <prefixo do dicionário: aluno|coach|proj> [mais prefixos…]
import sys, json, os, re
D = os.path.dirname(os.path.abspath(__file__))
f = sys.argv[1]; pref = sys.argv[2:] + ['comum']
s = open(f, encoding='utf-8').read()
core = open(os.path.join(D, 'core.js'), encoding='utf-8').read()
bloco = '<!--i18n:inicio--><script>' + core + '</script>'
N = {}
for lang in ('en', 'fr'):
    dic = {}
    for p in pref:
        fp = os.path.join(D, f'{p}.{lang}.json')
        if os.path.exists(fp): dic.update({k: v for k, v in json.load(open(fp, encoding='utf-8')).items() if v})
    N[lang] = len(dic)
    js = json.dumps(dic, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    bloco += f'<script type="application/json" class="i18n-dic" data-lang="{lang}">{js}</script>'
bloco += '<script>I18N.arranca();</script><!--i18n:fim-->'
s = re.sub(r'<!--i18n:inicio-->.*?<!--i18n:fim-->', '', s, flags=re.S)
m = re.search(r'<meta charset[^>]*>', s) or re.search(r'<head[^>]*>', s)
s = s[:m.end()] + bloco + s[m.end():]
open(f, 'w', encoding='utf-8').write(s)
print(f, 'dicionários:', N)
