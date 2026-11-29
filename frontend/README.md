# Block Trade

Protótipo em Next.js e Material UI de um marketplace de usados para a disciplina de Blockchain do IC/UFAL. Inclui catálogo, busca e filtros, detalhes de produtos, cadastro e acesso de demonstração, anúncios e pedidos.

## Executar

Use a versão de Node indicada no arquivo `.nvmrc`. Na pasta `frontend`:

```sh
npm ci
npm run dev
```

Abra [localhost:3000](http://localhost:3000). Os dados são fictícios e ficam no armazenamento local do navegador. O protótipo pode rodar sozinho, sem Django, banco de dados nem conexão com blockchain.

## Demonstrar uma compra

1. Entre como **Marina · compradora**, abra o **Fone Bluetooth com ANC** e conecte a carteira de demonstração.
2. Clique em **Comprar com escrow** e confirme o pagamento simulado. O pedido fica **Em custódia** e o item sai do catálogo.
3. Em **Pedidos → Compras**, confirme o recebimento para liberar o valor ao vendedor.
4. Para demonstrar um reembolso, comece com outro anúncio vendido por Rafael (como o **Violão acústico folk**). Depois do depósito, entre como **Rafael · vendedor**, vá a **Pedidos → Vendas** e selecione **Reembolsar comprador**. O item volta ao catálogo.

As duas contas funcionam no mesmo navegador e na mesma origem. O cadastro solicita e-mail, senha de 8 a 128 caracteres e confirmação. A senha é verificada por PBKDF2 com salt individual e o hash fica no armazenamento local. As contas prontas usam `BlockTrade123!`. Contas locais antigas podem definir a senha pelo cadastro usando o mesmo e-mail. Limpar os dados locais do site restaura o catálogo inicial.

## Testar

```sh
npx playwright install chromium
npm test
npm run lint
npm run build
```

Os testes iniciam o Next.js na porta 3100 e usam contextos isolados. Para testar com o Chrome do sistema, defina `BLOCK_TRADE_BROWSER=chrome` antes de executar `npm test`.
