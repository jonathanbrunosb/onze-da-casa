# Ranking online e duelos verificados

Backend: projeto Supabase gratuito `onze-da-casa` (sa-east-1), Edge Function `onze`
(`supabase/functions/onze`) e tabelas da migração `supabase/migrations/20261212160000_ranking.sql`.

## Como o placar é verificado

1. O jogador entra com um apelido (`register`). O servidor devolve uma chave aleatória; só o
   hash dela fica no banco. Sem e-mail, sem senha.
2. Para jogar, o aparelho pede `start` com o código do desafio (`D` + data de Brasília, ou
   duelo `A` + 6 dígitos). O servidor grava a tentativa e devolve a semente, derivada por
   HMAC de um segredo que só existe no banco. A partida não é conhecida antes de começar.
3. Durante o jogo o aparelho guarda as posturas do técnico por minuto.
4. No fim envia `submit` com as posturas. O servidor refaz a partida com `sim.js` (cópia
   idêntica de `src/sim.js`) e grava o placar dele. O placar do aparelho não é enviado.
5. Uma tentativa por jogador e por código, com prazo de 40 minutos entre começar e enviar.

As tabelas têm RLS sem políticas e permissões revogadas para `anon`/`authenticated`:
o navegador só fala com a função.

## Limites conhecidos

- Quem extrair o motor do jogo pode, depois de receber a semente, testar posturas fora do
  navegador dentro dos 40 minutos. O servidor garante que o placar é possível com as
  posturas enviadas, não que elas foram escolhidas ao vivo.
- O projeto gratuito pausa após 7 dias sem uso; reative no painel do Supabase.
- Mudar a partida do modo desafio (`tick` em `index.html`) exige mudar `src/sim.js` junto.
  `tests/test_sim.py` compara os dois em 300 códigos e com mudança de postura.

## Implantar mudanças

Atualize `supabase/functions/onze/sim.js` copiando `src/sim.js` e publique a função
`onze` (sem verificação de JWT, a função autentica pela chave do jogador).
