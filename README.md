# Onze da Casa

[▶ Jogar no navegador](https://jonathanbrunosb.github.io/onze-da-casa/)

Jogo brasileiro de gestão de futebol sob licença MIT. Abra index.html em um navegador moderno, sem cadastro ou instalação. O progresso fica no navegador, quando permitido. Recarregar no meio do jogo volta ao começo da partida.

## Primeira temporada

Assuma o Maré Alta. Toque na camisa para fazer uma troca antes da partida. A força considera a energia do atleta e uma penalidade de 12 pontos fora da posição. Escolha entre 4-3-3, 4-4-2 e 3-5-2.

- A Liga do Sol tem 14 rodadas e oito clubes fictícios. Desempate por vitórias, saldo, gols e nome. A Copa da Costa tem três fases de jogo único. Empates da copa são resolvidos por sorteio que representa as cobranças. Termine ambas para avançar.
- Assistir em 2D mostra uma representação animada de lances simulados. Jogar por lances exibe a narração em texto. Alterne a qualquer momento. Controle a postura, a pausa e a velocidade. A partida dura cerca de 82 segundos em 1×. O comando Até o fim processa os minutos restantes.
- A IA usa regras de placar, tempo e postura adversária a cada dez minutos. A postura ofensiva abre o jogo para ambos. A expulsão reduz a força e retira o jogador até o apito final. Não há suspensão na próxima rodada.
- A liga paga bilheteria em casa e patrocínio por rodada. A folha custa R$ 3 mil por atleta por rodada. Promessas à imprensa afetam a torcida e o patrocínio. Os títulos da liga e da copa pagam R$ 750 mil e R$ 450 mil. O estádio aumenta as receitas e o CT reduz o desgaste. Promova jovens antes da renovação anual.
- Em Comunidade, dois técnicos disputam um amistoso no mesmo aparelho. No desafio por código cada participante joga separadamente com forças padronizadas e a mesma sequência pseudoaleatória. Compartilhe a lista de clubes, o código e o card de resultado. Não há servidor de partidas, ranking verificado ou sincronização online.

## Contribuições

O código roda em um HTML independente. A função fixture gera o calendário, ranking classifica, tick resolve os lances e draw renderiza o campo. Altere as regras em tick para preservar o mesmo comportamento nos dois modos. Testes com Python e Playwright, executados na raiz. O GitHub Actions roda o mesmo teste a cada push e pull request, e ele reprova em erro de JavaScript, overflow no celular ou save quebrado. O save fica em `localStorage.onzeCasa1` com o campo `version`. Ao mudar a estrutura do estado, incremente `SAVE_VERSION` e adicione o passo em `migrate()`. Um save ilegível é copiado para `onzeCasa1.bak` antes de recomeçar.

```sh
python -m pip install playwright
python -m playwright install chromium
python test.py
```
