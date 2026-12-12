# Página-ponte do endereço antigo

O jogo mudou de `onze-da-casa.jonathanbezerra.com.br` para `manda11.jonathanbezerra.com.br`.
O save fica no armazenamento do navegador, que é separado por endereço. Esta página fica no
endereço antigo, lê as chaves `onze*` do navegador e abre o endereço novo com `#levar=<dados>`;
`src/ponte.js` grava a carreira lá antes de o jogo abrir. Links antigos com `?desafio=`, `?duelo=`
e `?conectar=` seguem junto.

## Publicar (GitHub Pages, repositório separado)

1. Repositório público só com `index.html`, `404.html` e `CNAME` desta pasta.
2. Settings → Pages → Deploy from a branch → `main` / raiz. Custom domain: `onze-da-casa.jonathanbezerra.com.br`.
3. O DNS do subdomínio antigo continua como CNAME para `jonathanbrunosb.github.io`.
4. Faça isso logo depois que o jogo principal passar a usar `manda11.jonathanbezerra.com.br`
   (o GitHub não deixa dois repositórios com o mesmo domínio ao mesmo tempo).

Teste automático: `tests/test_ponte.py`.
