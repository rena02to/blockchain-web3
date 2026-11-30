# Block Trade

Interface Next.js e Material UI do marketplace de usados para a disciplina de Blockchain do IC/UFAL. Com Django e Hardhat configurados, o catálogo, os pedidos e os pagamentos usam dados da rede local. A demonstração simulada fica disponível no rodapé.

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

Para testar o ambiente Docker já em execução, defina `BLOCK_TRADE_E2E_URL=http://127.0.0.1:3000`. Essa execução inclui um teste no navegador para o proxy da API, o cookie CSRF e a proteção das requisições de escrita.

Em uma implantação Hardhat separada da usada para a demonstração, defina também `BLOCK_TRADE_WALLET_E2E=1` e execute `npm test -- tests/wallet-live.spec.ts`. Os testes cobrem a compra normal e duas decisões do árbitro pela interface, com saque ao final.
