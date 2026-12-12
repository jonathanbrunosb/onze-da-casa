# Manda11

[▶ Jogar no navegador](https://manda11.jonathanbezerra.com.br/)

Antes chamado Onze da Casa (onze-da-casa.jonathanbezerra.com.br). O endereço antigo serve a página-ponte de `tools/ponte/`, que leva a carreira salva no navegador para o endereço novo (veja `tools/ponte/LEIAME.md`). As chaves de save (`onzeCasa*`, `onze.*`), o repositório e a função Supabase `onze` mantêm o nome antigo de propósito.

Jogo brasileiro de gestão de futebol sob licença MIT. Abra index.html em um navegador moderno, sem cadastro ou instalação. O progresso fica no navegador, quando permitido. Recarregar no meio do jogo volta ao começo da partida.

## Como se joga

Escolha seu nome de técnico (editável em Clube), assuma o Maré Alta e cumpra a meta da diretoria. O nome aparece nas notícias, na diretoria e no card de compartilhamento. Se a confiança cair abaixo de 10%, você é demitido e escolhe entre os clubes que aceitam sua reputação. Também dá para pedir demissão no Clube.

- **Escalação:** toque em um titular e depois em quem entra. A força considera energia, moral e uma penalidade de 12 pontos fora da posição. "Escalar melhores" monta o onze ideal. Formações 4-3-3, 4-4-2, 3-5-2, 4-5-1 e 5-3-2.
- **Painel tático:** estilo de jogo em cinco níveis (Retranca a Ataque total), marcação leve/normal/pesada (mais bolas roubadas, faltas, cartões e desgaste), concentrar ataques pelo meio, pelas laterais ou misto (laterais rendem mais com pé certo nas pontas), cobrador de faltas e pênaltis, capitão (+1,5 de força em campo e moral protegida na derrota), uniforme titular ou reserva e seleção automática (manual, melhores ou rodízio de cansados) aplicada antes de cada jogo.
- **Tática ao vivo:** durante a partida, o botão *Tática e substituições* pausa o jogo para mudar formação, estilo, marcação e foco, e fazer até 5 substituições. Vale do minuto atual em diante; o cansaço é contado por minuto em campo e pesa na força do time.
- **Gravar jogo:** a carreira grava sozinha neste navegador e, ao reabrir, aparece *Continuar carreira* com o resumo. Em Clube há *Salvar jogo*, *Copiar código*, *Baixar arquivo* e *Carregar jogo* para levar a carreira a outro aparelho, navegador ou endereço (cada endereço, inclusive http e https, tem armazenamento próprio).
- **Atletas:** cada um tem idade, potencial, quatro atributos, traços (Matador, Maestro, Xerife, Paredão, Joia…), salário, contrato e moral. Jovens evoluem durante a temporada; veteranos perdem força e se aposentam. Contratos que chegam a zero saem de graça na virada do ano.
- **Lesões e suspensões:** faltas podem lesionar (1 a 4 rodadas fora; CT nível 2+ acelera a volta). Vermelho suspende por 1 jogo (2 se direto) e cada 3 amarelos na temporada geram 1 jogo de suspensão. O assistente do banco substitui quem se lesiona durante o jogo e, antes de cada partida, troca titulares indisponíveis pelo melhor reserva.
- **Estatísticas e histórico:** artilharia do clube com jogos, gols e amarelos, ordenação do elenco por gols e galeria com o histórico de cada temporada (clube, posição, copa e artilheiro).
- **Mercado:** propostas a clubes da liga nas janelas (rodadas 1 a 3, 16 e 17 e entre temporadas), com três faixas de oferta e chance de recusa. Agentes livres a qualquer momento. Coloque atletas à venda e responda às propostas que chegam depois das partidas.
- **Competições:** duas ligas nacionais de 16 clubes fictícios, em turno e returno (30 rodadas): Liga do Sol (Série A) e Liga da Brisa (Série B). Na virada de temporada os quatro últimos da Série A caem e os quatro primeiros da Série B sobem; a outra divisão é simulada pela força dos clubes. Na Série B as receitas valem 70%, a meta costuma ser o acesso e subir rende prêmio, diretoria e torcida. A Copa da Costa reúne os 16 clubes da sua divisão em mata-mata desde as oitavas, com pênaltis no empate; eliminado, simule o resto com um toque. Desempate por vitórias, saldo, gols e nome. Saves com ligas de 8 clubes são ampliados e a temporada da liga recomeça, com elenco, caixa e histórico preservados.
- **Clubes fictícios embutidos:** 32 clubes inventados com nome inspirado em cidades e regiões brasileiras, cores e escudos originais (listras, faixas, estrela) e elencos com nomes brasileiros plausíveis, sem ligação com clubes ou atletas reais. Nomes e escudos reais só por pacote local do próprio jogador.
- **Partida:** Assistir em 2D ou Jogar por lances, com postura, pausa e velocidade. A IA muda de postura a cada dez minutos. Gol tem comemoração e o fim mostra Vitória, Empate ou Derrota.
- **Clube:** bilheteria, patrocínio e folha salarial real por rodada. Estádio, CT, categorias de base e imprensa.
- **Social:** duelo de técnicos no mesmo aparelho e desafio por código com link `?desafio=CÓDIGO`. Não há servidor nem ranking online.
- **Pacote local de dados (Social):** todos os clubes e atletas do jogo são fictícios. Quem quiser outros nomes, cores, siglas, escudos e nomes de elenco baixa o modelo JSON, preenche e carrega no próprio aparelho. O pacote fica em `localStorage.onzeCasaPack`, fora do save e do código de exportação, e nunca é enviado. Nomes e escudos de clubes reais são marcas, e nomes de atletas são direito de imagem: o repositório não distribui nenhum e não aceita contribuições com esse material.

## Base mundial (opcional)

Em Clube → *Modos de jogo* → **Nova carreira mundial**: escolha temporada, país, competição e clube, veja o elenco, os uniformes e o regulamento, e jogue a temporada em 2D ou por lances com o mesmo motor. Cada edição mostra a situação: *Jogável com dados reais*, *Jogável com complementos* (o jogo gera o que falta e pede aceite), *Somente consulta* ou *Bloqueada*, sempre com o motivo. A carreira mundial é salva em chave própria (`onzeCasaMundo1`); a clássica continua em *Modo clássico*.

- **Demonstração pública:** `public/world/demo-pack.js`, 100% fictícia (ligas de 20, 19 com folgas e 18 clubes).
- **Base completa com dados reais:** o site publica, em `public/world/base`, a base gerada a partir de fontes abertas (OpenFootballBase, openfootball), sob CC BY-SA 4.0 e com atribuição na tela Dados e créditos. Em Nova carreira mundial, escolha Usar base completa. Escudos e uniformes são gerados pelo jogo. Para usar outra versão, gere com `python -m tools.world build` e importe a pasta `dist/world/<versão>` (fica só no IndexedDB do navegador).
- Comandos, atualização, reversão, fórmula de força 1–99 e modelo de dados: [docs/base-mundial.md](docs/base-mundial.md). Cobertura e conferência do Brasil: [reports/world/](reports/world/).

## Contribuições

O código roda em um HTML independente. A função fixture gera o calendário, ranking classifica, tick resolve os lances e draw renderiza o campo. O design system fica no topo do `<style>`: tokens por função (`--surface`, `--accent`, tons `--top/--good/--fair/--low` para valores avaliados, sempre ao lado do número), alvos de toque de 44 px e layout mobile-first com navegação inferior. Altere as regras em tick para preservar o mesmo comportamento nos dois modos. Testes com Python e Playwright, executados na raiz. O GitHub Actions roda o mesmo teste a cada push e pull request, e ele reprova em erro de JavaScript, overflow no celular ou save quebrado. O save clássico fica em `localStorage.onzeCasa2` com o campo `version` (a `onzeCasa1` de versões antigas é copiada, conferida e mantida intacta como reserva); a carreira mundial fica em `onzeCasaMundo1` e o modo ativo em `onzeCasaModo`. Ao mudar a estrutura do estado, incremente `SAVE_VERSION` e adicione o passo em `migrate()`. Um save ilegível é copiado para `<chave>.bak` antes de recomeçar.

```sh
python -m pip install playwright -r requirements-world.txt
python -m playwright install chromium
python test.py                                # modo clássico
node tests/world/test_engine.mjs && node tests/world/test_kits.mjs
python -m unittest tests/world/test_pipeline.py
python tests/world/test_world_e2e.py          # modo mundial (base fictícia; WORLD_DIST=... usa a sua base local)
```
