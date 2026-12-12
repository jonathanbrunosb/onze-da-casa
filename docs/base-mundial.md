# Base mundial do Onze da Casa

Modo opcional que leva temporadas, competições, clubes e elencos de fontes abertas para o jogo, sem mudar o modo clássico. O site publica a **base completa** (`public/world/base`), com nomes reais de clubes e atletas, além da base fictícia de demonstração.

## Linha legal

- **Decisão de 2026-12-12:** o responsável pelo projeto decidiu publicar a base completa no site, ciente do risco. A licença CC BY-SA 4.0 dos dados cobre a compilação, mas não cobre marcas de clubes (Lei 9.615/98, art. 87; Lei 9.279/96) nem direito de imagem de atletas (CC art. 20; Lei 9.615/98, art. 87-A).
- **Mitigação:** nenhum escudo, logo, uniforme ou foto real. Escudos e uniformes são desenhos originais gerados a partir das cores da fonte (`src/world/kits.js`). Atribuição e licença ficam no manifesto e na tela Dados e créditos, e os dados são redistribuídos sob CC BY-SA 4.0.
- **Para retirar do ar:** apague `public/world/base` e publique. O jogo volta a oferecer só a demonstração e a base local.
- **Atualizar a base publicada:** `python -m tools.world build --all`, depois `python -m tools.world export-public`. O comando confere os hashes antes de copiar.
- **Só local (pastas `data/` e `dist/`, fora do Git):** dados brutos e intermediários.
- `python -m tools.world verify` procura cada nome real em tudo o que é versionado, exceto `public/world/base` (`index.html`, `src/`, `public/`, `reports/world/`, `docs/`, `tests/`, `README.md`), e reprova se achar algum. Assim os nomes reais ficam só nos pacotes de dados.

## Fontes

O registro completo (URL, versão, licença, termos de imagem, limites, situação e motivo) fica em `config/world/sources.json` e, com o estado da última coleta, em `reports/world/sources.json`.

| Fonte | Situação | Uso |
|---|---|---|
| OpenFootballBase (release `data-*`, Parquet + manifesto SHA-256) | habilitada, local | clubes, competições, edições, elencos, nascimento, notas e valores |
| openfootball/football.json (CC0) | habilitada, local | calendários e resultados; edições que a OFB não tem |
| API-Football | desabilitada | exige chave paga; o jogo não guarda chave nem faz chamadas |
| transfermarkt-datasets, Brasfoot, repositórios de escudos e de uniformes | bloqueadas | termos incompatíveis, marcas ou dados sem participantes por edição |

Nenhum código baixado é executado. Arquivos remotos são tratados como dados: o tar.gz é extraído numa pasta temporária, recusando links, caminhos para fora, tipos inesperados e tamanhos acima do limite; cada arquivo é conferido pelo SHA-256 do manifesto.

## Comandos

```sh
python -m pip install -r requirements-world.txt
python -m tools.world discover            # versões disponíveis por fonte (não baixa)
python -m tools.world sync                # baixa a versão fixada; --latest usa a mais nova; --offline só cache
python -m tools.world validate --strict   # erros bloqueiam; casos incertos vão para conflicts.csv
python -m tools.world build               # valida, gera a versão candidata e ativa de forma atômica
python -m tools.world build --dry-run     # simula sem gravar
python -m tools.world report              # reports/world/*
python -m tools.world verify --rebuild    # hashes, reprodutibilidade e vazamento de nomes reais
python -m tools.world status              # versão ativa e anteriores
python -m tools.world rollback            # reativa a versão anterior
python -m tools.world demo                # regenera public/world/demo-pack.js (fictício, determinístico)
```

Filtros: `--country BRA ENG`, `--league BRA-SA`, `--edition 2026 2025/26`, `--source ofb`.

**Atualizar:** `sync --latest`, `build`, `report`, `verify --rebuild`. A versão de dados é `ofb-<tag>.of-<commit>.cfg-<hash da configuração>`; mesma entrada gera os mesmos IDs, contagens e hashes. **Reverter:** `rollback` troca o ponteiro `dist/world/current.json` para a versão anterior, que continua em disco.

## Abrir no jogo

1. Abra `index.html` (direto do disco ou pelo site). Nada é baixado da internet.
2. Clube → *Modos de jogo* → **Nova carreira mundial** → **Importar base local** e escolha a pasta `dist/world/<versão>` (ou os arquivos `manifest.json`, `index.json` e `packs/*.odcpack.json.gz`).
3. O jogo confere tamanho e SHA-256 de cada arquivo contra o manifesto e grava tudo no IndexedDB numa única transação. Se um arquivo não confere, nada é instalado e a base anterior continua.
4. Escolha temporada, país (busca sem acento), competição e clube. Edições com complementos pedem aceite.

Sem base local, **Usar demonstração** carrega a base fictícia.

## Situação de cada edição

| Situação | Critério |
|---|---|
| Jogável com dados reais | participantes conferidos (regulamento cadastrado ou calendário da fonte), todos os clubes com elenco escalável (≥ 11 e goleiro) e sem aproximação de regra |
| Jogável com complementos | participantes conferidos, mas falta algo: elencos (atletas gerados), regulamento cadastrado (desempate padrão) ou playoff (simplificado). O motivo aparece antes do aceite |
| Somente consulta | copa sem chave completa, continental, formato não suportado (apertura/clausura, conferências, playoffs com pontos divididos), participantes incompletos ou não conferidos |
| Bloqueada | fonte não autorizada ou licença incerta |

O jogo nunca inventa clubes para completar uma tabela oficial.

## Regras de competição

`config/world/rules.json` guarda, por competição e período: número de clubes, turnos, rebaixados, acesso, playoffs, divisão vizinha e critérios de desempate em ordem, com a fonte conferida. Critérios suportados: pontos, vitórias, saldo, gols pró, gols como visitante, confronto direto (pontos, saldo, gols, gols fora, calculados só entre os empatados), menos vermelhos, menos amarelos, fair play, jogo-desempate (simulado com semente) e sorteio (com semente). Gol fora, ordem alfabética e sorteio não são adotados se a regra não disser.

Número ímpar de clubes: cada rodada tem um clube de folga (método do círculo com um "fantasma"). 19 clubes em turno e returno: 38 rodadas, 342 jogos, 2 folgas por clube.

## Força dos atletas (1 a 99)

- Com valor de mercado (índice 0–100 da fonte): `56 + 0,36 × índice`.
- Com nota de desempenho (0–100): `50 + 0,8 × (nota − 45)`.
- Com os dois, a média. Ajuste por idade: −1,2 por ano acima de 32; −1,5 por ano abaixo de 21. Limites 48 a 94.
- Sem nenhum dado: mediana do clube − 3 a + 1 (determinística), marcada com `e` (*estimada* na tela).
- Atributos (finalização, passe, marcação, físico; goleiro: reflexos, posicionamento, reposição, físico): viés da posição igual ao do modo clássico, variação determinística de −4 a +4 e bônus de finalização pela média de gols por jogo.
- Idade pela data de nascimento na data de corte; sem nascimento, 25–30 determinística, marcada com `a`.
- Força do clube: média dos 14 melhores.

## Elenco e data de corte

- Temporada encerrada: elenco de abertura (sem quem chegou no meio da temporada; quem saiu no meio conta no clube antigo).
- Temporada em andamento: instantâneo da fonte na data da release.
- Empréstimo: o atleta fica no clube onde atua (`loan_in` prevalece).
- Atleta ativo em dois clubes na fonte: fica o da página mais recente e o caso vai para `conflicts.csv`.

## Modelo de dados e IDs

- IDs internos estáveis: `c`/`p`/`e` + 12 hex do SHA-1 de (fonte, tipo, identificador externo). Atleta com QID do Wikidata usa o QID; sem QID, temporada + clube + nome (homônimos sem QID nunca são unidos).
- Clubes do openfootball são ligados à OFB por apelido conferido nos resultados ou prefixo único no país; sem candidato único, ficam com identidade própria e o caso vai para `conflicts.csv`. Decisões revisadas entram em `config/world/mappings/club_decisions.csv` (`chave,club_id`).
- Pacote por temporada (`packs/<temporada>.odcpack.json.gz`): edições jogáveis com regra, clubes, elencos compactos `[id, nome, posição, idade, força, número, marcas, nacionalidade, atributos]` e a divisão vizinha.
- `index.json`: todas as edições (inclusive consulta e bloqueadas) com situação e motivos. `manifest.json`: tamanhos e SHA-256.

## Carreira mundial no jogo

- Save em `localStorage.onzeCasaMundo1` (versão 8), com `s.world`: versão da base, edição, data de corte, regra, clubes, elencos dos rivais e semente. O clássico fica em `onzeCasa2`; `onzeCasaModo` diz qual abrir. Saves antigos em `onzeCasa1` são copiados e conferidos, e a chave antiga fica intacta.
- Mesma semente, mesmo resultado: o jogo da rodada usa semente por carreira, temporada e rodada; 2D, por lances e "Até o fim" dão o mesmo placar com as mesmas decisões. Os demais jogos da rodada também têm semente.
- Mercado: atletas reais dos rivais (compra tira do elenco do clube de origem e recalcula a força dele) e agentes livres gerados.
- Virada de temporada: acesso e rebaixamento com a divisão vizinha pela regra da edição; rivais envelhecem, evoluem e se aposentam pelo jogo a partir do elenco de corte (não são dados reais da temporada seguinte).
- Copa nacional fica como *somente consulta* enquanto as fontes não trouxerem a chave completa.

## Testes

- `node tests/world/test_engine.mjs`, `node tests/world/test_kits.mjs`: calendários (8, 16, 19, 20, 24 clubes, turno único), mata-mata com folgas, desempates, sementes, contraste e daltonismo.
- `python -m unittest tests/world/test_pipeline.py`: empréstimos, saídas no meio da temporada, homônimos, IDs estáveis, força 1–99, extração segura, demo reprodutível.
- `python tests/world/test_world_e2e.py`: catálogo, folgas, duas viradas de temporada, troca de modo, determinismo, celular, sem rede, importação com SHA-256 e recusa de pacote adulterado. Com `WORLD_DIST=dist/world/<versão>`, também importa a base real e joga BRA-SA 2026 e ENG-PL.
