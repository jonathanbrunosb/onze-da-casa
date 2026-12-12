# Relatório de testes · base mundial · 2026-12-12

Ambiente: contêiner Linux, Chromium do Playwright, Python 3.13, Node 22. Base local `ofb-1.46.3.of-3b8066e.cfg-9247347d` (OpenFootballBase `data-1.46.3` + openfootball `3b8066e`).

## Linha de base (antes da mudança)

`python test.py` no código da `main` (615e05a): passou. Nenhuma falha pré-existente.

## Resultados

| Suíte | Resultado |
|---|---|
| `python test.py` (modo clássico, regressão, migração v1→v8 e da chave `onzeCasa1`) | passou |
| `node tests/world/test_engine.mjs` | 13 de 13 |
| `node tests/world/test_kits.mjs` | 5 de 5 |
| `python -m unittest tests/world/test_pipeline.py` | 17 de 17 |
| `python tests/world/test_world_e2e.py` (base fictícia, como no CI) | 36 de 36 |
| `WORLD_DIST=… python tests/world/test_world_e2e.py` (base fictícia + base real local) | 46 de 46 |
| `python -m tools.world validate --strict` | 0 erros; 4.194 casos incertos em `conflicts.csv` |
| `python -m tools.world verify --rebuild` | hashes ok; reconstrução com mesmos IDs, contagens e hashes; nenhum nome real no build público |

## O que os testes cobrem

- Calendário: 8 clubes (14 rodadas, 56 jogos), 16 (30/240), 20 (38/380, 19 mandos), 19 (38/342, 2 folgas por clube), 24 (46/552), turno único com 9; copa de 13 com 12 confrontos e 3 folgas.
- Carreira mundial pela tela: catálogo, busca sem acento, filtros, edição somente consulta e bloqueada com motivo, aceite de complementos, prévia do clube, início, troca para o clássico e volta.
- Temporada completa de 19 clubes com 2 folgas, duas viradas de temporada com acesso pela regra, recarga do save no meio.
- Mesmo resultado em 2D, por lances e "Até o fim" com a mesma semente.
- Celular (390×844): catálogo, prévia e tela do time sem rolagem horizontal.
- Sem rede: toda requisição http(s) é bloqueada e contada (zero). Escudos e uniformes em SVG, sem imagem remota.
- Importação: SHA-256 conferido, pacote adulterado recusado sem apagar a base já instalada, temporada ausente informada.
- Save mundial ilegível: abre o clássico e guarda a cópia `.bak`.
- Pipeline: empréstimo prevalece, saída no meio da temporada, atleta ativo em dois clubes vira conflito, homônimos sem identificador não são unidos, homônimos de clube no mesmo país viram conflito, IDs estáveis, força entre 48 e 94 com marcas de estimativa, extração recusa `../`, links e executáveis, base de demonstração reprodutível.

## Base real (evidência local, nada publicado)

| Carreira | Edição | Clubes / rodadas | Elenco do clube | Clubes da divisão vizinha | 3 rodadas | Save |
|---|---|---|---|---|---|---|
| BRA-SA | 2026 (dados reais) | 20 / 38 | 27 atletas reais | 15 (Série B 2025, sem os 5 que já estão na Série A 2026) | 0,7 s | 92 KB |
| ENG-PL | 2026/27 (dados reais) | 20 / 38 | 27 atletas reais | 24 (Championship) | 0,6 s | 114 KB |

BRA-SB 2025 aparece como *Jogável com complementos* e exige aceite (sem elencos na fonte).

## Medições

| Medida | Valor |
|---|---|
| Carregar `index.html` (file://, até `load`) | 95 ms |
| `index.html` | 161 KB (motor 7,9 KB, uniformes 9,3 KB e tela 36,7 KB em arquivos à parte) |
| Base de demonstração (carregada só quando usada) | 169 KB |
| Base local completa | 27 pacotes, 8,7 MB compactados; maior pacote 833 KB (2026/27) |
| Importar a base completa no navegador (SHA-256 + IndexedDB) | 0,2 s |
| Do catálogo à carreira iniciada (demo, pela tela) | 1,1 s |
| Temporada de 38 rodadas com "Até o fim" | 6,4 s |
| 1.000 simulações de jogo em lote | 1 ms |
| Memória JS com a base real aberta | 28 MB |

## Limites conhecidos

- Copas nacionais e competições continentais ficam como *Somente consulta*: as fontes não trazem a chave completa e o motor ainda não joga fase de liga ou grupos.
- Playoffs de acesso e de permanência são simplificados (o colocado sobe ou cai direto) e isso aparece como complemento.
- Da segunda temporada em diante a carreira é simulação a partir do elenco da data de corte, não dados reais da temporada seguinte.
