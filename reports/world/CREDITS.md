# Créditos e licenças da base mundial

A licença MIT do Onze da Casa vale para o código. Não se estende aos dados nem às marcas.

## OpenFootballBase-Data

- Endereço: https://github.com/florentfougeres/OpenFootballBase-Data
- Situação: habilitada
- Versão: data-1.46.3
- Licença do código: MIT
- Licença dos dados: CC BY-SA 4.0 (texto da Wikipedia) + CC0 (Wikidata) + domínio público (OpenFootball)
- Imagens: Logos e fotos da Wikimedia, muitas vezes não livres (fair use): não usados.
- Atribuição: OpenFootballBase (florentfougeres), contribuidores da Wikipedia e da Wikidata. Página e revisão de origem preservadas por elenco (source_title, source_revid).
- Limites: Elenco é a união dos instantâneos das páginas da temporada, não a lista de inscritos. Atributos não existem na fonte: player_rating e player_value são índices calculados pela própria OFB a partir de estatísticas. Temporada aberta muda a cada release.
- Distribuição: A licença de dados (CC BY-SA) cobre direito autoral da compilação, não marcas nem direito de imagem. Nomes e símbolos de clubes (Lei 9.615/98, art. 87; Lei 9.279/96) e nomes de atletas (CC art. 20; Lei 9.615/98, art. 87-A) exigem autorização para uso em jogo. Por isso os pacotes com nomes reais são gerados só no aparelho do responsável e nunca entram no repositório nem no build público.

## OpenFootball football.json

- Endereço: https://github.com/openfootball/football.json
- Situação: habilitada
- Versão: 3b8066e9c5825a84536185b8f11482cee3c7cb97
- Licença do código: CC0 1.0
- Licença dos dados: CC0 1.0 (domínio público)
- Imagens: Sem imagens.
- Atribuição: openfootball (Gerald Bauer e contribuidores).
- Limites: Só calendários e resultados, com nomes de clubes como texto. Sem elencos. Usado para validar participantes e formato e para descobrir divisões que a OFB não cobre.
- Distribuição: Dados em domínio público, mas os nomes de clubes continuam sendo marcas: só em pacote local.

## API-Football v3

- Endereço: https://www.api-football.com/documentation-v3
- Situação: não importada
- Licença do código: n/a
- Licença dos dados: Termos comerciais (https://www.api-football.com/terms): uso conforme plano; redistribuição das respostas não permitida.
- Imagens: Logos servidos pela API pertencem aos clubes.
- Atribuição: API-Sports.
- Limites: Cota diária por plano; elenco atual não comprova elenco histórico.
- Distribuição: Nenhuma chave configurada (variável API_FOOTBALL_KEY ausente) e o host não está na rede permitida desta sessão. O adaptador estima consumo e para antes de chamar sem chave.

## Transfermarkt Datasets (dcaribou)

- Endereço: https://github.com/dcaribou/transfermarkt-datasets
- Situação: não importada
- Licença do código: Ver repositório
- Licença dos dados: Dados raspados de transfermarkt.com; os termos do Transfermarkt proíbem reutilização sem autorização.
- Imagens: n/a
- Atribuição: dcaribou/transfermarkt-datasets; Transfermarkt.
- Limites: Valores de mercado e transferências; moeda EUR.
- Distribuição: Procedência incompatível com o uso pretendido (raspagem de site com termos restritivos). Valores de mercado vêm do índice próprio da OFB (player_value), calculado por ela a partir de estatísticas.

## Brasfoot Next Database

- Endereço: https://github.com/Brasfoot-Next/database
- Situação: não importada
- Licença do código: CC BY-SA 4.0
- Licença dos dados: CC BY-SA 4.0 declarada; o projeto descreve conversão de um patch antigo e potenciais recalculados.
- Imagens: 1.122 escudos e 2.805 camisas de clubes reais: marcas de terceiros.
- Atribuição: Brasfoot Next e contribuidores.
- Limites: Avaliado em 2026-12-12: 64 clubes brasileiros, campo level é reputação (1 a 25) e não divisão; nenhuma lista de participantes por edição; idades e potenciais de um patch antigo (vários atletas com 24 anos).
- Distribuição: Procedência factual não documentada e sem participantes por edição: não serve como prova de elenco nem de divisão. Imagens são marcas. Leitor de CSV/TOML disponível (tools/world/sources_brasfoot.py) apenas para inventário.

## football-logos (JoseArroyave)

- Endereço: https://github.com/JoseArroyave/football-logos
- Situação: não importada
- Licença dos dados: Imagens de escudos de clubes reais.
- Distribuição: Escudos são marcas dos clubes; a licença do repositório não transfere esse direito. Escudos gerados pelo jogo no lugar.

## football-logos UEFA (luukhopman)

- Endereço: https://github.com/luukhopman/football-logos
- Situação: não importada
- Licença dos dados: Imagens de escudos de clubes reais.
- Distribuição: Escudos são marcas dos clubes. Escudos gerados pelo jogo no lugar.

## Escudos dos Clubes do Brasileirão 2026 (Lobobinho)

- Endereço: https://github.com/Lobobinho/Escudos-dos-Clubes-do-Brasileirao-2026
- Situação: não importada
- Licença dos dados: Imagens de escudos de clubes reais.
- Distribuição: Escudos são marcas dos clubes (Lei 9.615/98, art. 87). Escudos gerados pelo jogo no lugar.

## FM26 Standard Kits (sortitoutsi)

- Endereço: https://sortitoutsi.net/graphics/style/41/fm26-standard-kits
- Situação: não importada
- Licença dos dados: Pacote gráfico feito para outro jogo.
- Distribuição: A especificação proíbe incorporar pacotes gráficos de outros jogos sem autorização; o host também não está na rede permitida. Uniformes gerados pelo jogo.

## FootballKit (monashunisoccer)

- Endereço: https://github.com/monashunisoccer/footballkit
- Situação: não importada
- Licença dos dados: Não avaliado como dado: é ferramenta de desenho de uniformes.
- Distribuição: Gerador original de uniformes em SVG no próprio jogo (src/world/kits.js); nenhum código ou arte copiados.

## Foot.io kits

- Endereço: https://foot.io/kits
- Situação: não importada
- Licença dos dados: Imagens de uniformes reais (marcas e desenhos dos clubes e fornecedores).
- Distribuição: Uniformes reais são desenhos protegidos; host fora da rede permitida. Uniformes gerados pelo jogo.

## Compartilhamento pela mesma licença

Os pacotes locais derivam da Wikipedia via OpenFootballBase e ficam sob CC BY-SA 4.0. Quem redistribuir um pacote (o que este projeto não faz, por causa de marcas e direito de imagem) precisa manter esta atribuição e a mesma licença.

## Arte

Escudos e uniformes do modo mundial são gerados pelo jogo a partir das cores (formas geométricas e iniciais). Nenhum escudo, camisa ou pacote gráfico de terceiros é usado.
