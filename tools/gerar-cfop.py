# Gera js/cfop-dados.js a partir do cfop.json.
# O painel também abre com dois cliques (file://), onde o navegador não deixa ler JSON com fetch,
# por isso os dados vão como um arquivo .js. Rode de novo sempre que o cfop.json mudar:
#   python tools/gerar-cfop.py
import json, pathlib
raiz = pathlib.Path(__file__).resolve().parent.parent
j = json.loads((raiz / 'cfop.json').read_text(encoding='utf-8'))
linhas = ',\n'.join(json.dumps([d['cfop'], d['descricao'], d['ambito']], ensure_ascii=False) for d in j['dados'])
(raiz / 'js' / 'cfop-dados.js').write_text(
    "'use strict';\n// Gerado por tools/gerar-cfop.py a partir do cfop.json. Não edite à mão.\n"
    "// [CFOP, descrição, âmbito]\nconst CFOP_DADOS = [\n" + linhas + "\n];\n", encoding='utf-8', newline='\n')
print(len(j['dados']), 'CFOPs')
