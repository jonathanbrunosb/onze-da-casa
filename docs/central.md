# Central do técnico

Na aba Time, **Desafio do dia** abre uma partida com forças iguais, código diário de Brasília e placar pessoal no aparelho. O critério é saldo, depois gols marcados. A partida não vale pontos na carreira. O convite abre a aba Social do amigo com o código preenchido. A entrada só aceita de um a oito dígitos. A comparação é informal, sem ranking ou verificação de servidor.

**Vestiário** lê apenas os titulares. Revise lesões e suspensões antes do desgaste e dos improvisos. O alerta de 70% é uma sugestão. O treinador decide as trocas.

**Mundo** permite experimentar a demonstração ou instalar de uma só vez os arquivos locais de uma versão. Em um computador com Python 3.12, na raiz do projeto, siga os comandos abaixo.

~~~sh
python -m pip install -r requirements-world.txt
python -m tools.world sync
python -m tools.world build --offline
python -m tools.world verify --rebuild
python -m tools.world mobile
~~~

Transfira dist/world/Onze-Mundial.odc.json ao aparelho. Abra Time → Mundo → Instalar arquivo. Confira a procedência antes de confirmar. Os hashes detectam corrupção, sem autenticar o remetente. Use o mesmo navegador para retornar. A instalação substitui a base local. Mantenha cópia do arquivo anterior para poder reinstalar. Para pacotes acima de 48 MB use a importação por pasta em Clube.

## Dados complementares

Para material próprio ou autorizado, o editor clássico em Social aceita dist/world/Social-local.json. Cada comando abaixo gera esse arquivo e substitui o anterior. Os caminhos são exemplos.

~~~sh
python -m tools.world.classic_import toml data/time1 data/time2 --elenco 1 --escudos data/arte
python -m tools.world.classic_import api data/resposta1.json data/resposta2.json
~~~

Use pastas com club.toml e squad.csv ou respostas locais de players/squads da API-Football. Entre 1 e 32 clubes, seguindo a ordem do modelo de Social. PNGs opcionais 1.png, 2.png etc. até 224 KB cada, 3 MB no total. O editor limita nomes a 20 caracteres e aplica até 40 nomes de um elenco por ordem, sem trocar as habilidades. Revise a ordem antes de aplicar. Este conversor não cria ligas mundiais nem consulta a API.

## Avaliação de produto

O começo da carreira concentrava configuração e escalação antes do acesso a algumas ações. O atalho diário dá uma partida sem cadastro e o diagnóstico ajuda a corrigir problemas antes do apito. Avalie com usuários o tempo até a primeira partida, quantos concluem e quantos voltam em outro dia. Sem telemetria adicionada.

A coleta local de referência reuniu 132 competições e 2.146 edições. Há 47 edições classificadas com dados reais, 883 com complementos e 1.216 só para consulta. As 930 primeiras cobrem 67 competições. A classificação vem do importador. O teste real no navegador cobriu três rodadas no Brasil e na Inglaterra. Permanecem 4.194 conflitos de correspondência registrados. As Séries C e D brasileiras e os estaduais ainda precisam de fontes e regras por edição. Não extrapole participantes de uma temporada para outra.

OpenFootballBase e openfootball alimentam a base local. O conteúdo comercial, avaliações de mercado, marcas, escudos e camisas de terceiros não são incorporados automaticamente. Os uniformes mundiais continuam procedurais. Consulte docs/base-mundial.md e config/world/sources.json.

Prioridades para uma revisão com autorização do responsável pelo jogo

1. Avaliar se novos jogadores encontram os filtros Brasil e Elencos reais no catálogo.
2. Dar ao convite uma tela com o placar a superar e revanche direta. Medir adesão antes de investir em ranking online.
3. Encurtrar o cadastro inicial e retomar partidas interrompidas com relógio, escalações e estado da simulação preservados.
4. Ampliar a cobertura nacional com regras eliminatórias e controle de datas. Validar acessos, descensos e clubes que disputam mais de uma competição.

## Regressão

~~~sh
python -m unittest tests/world/test_classic_import.py
python tests/test_central.py
ODC_MOBILE=dist/world/Onze-Mundial.odc.json python tests/test_central.py
~~~

O último comando é opcional e confere a instalação privada completa. Arquivos de data/ e dist/ ficam fora do Git.
