# Contratos do Block Trade

Contrato Solidity para anúncios e pagamentos em ETH com custódia e uma carteira administradora responsável pelas disputas. Projeto independente do frontend e do Django, com Hardhat 3, viem e OpenZeppelin.

## Instalação e testes

Use Node 24, conforme `.nvmrc`. Na pasta `contracts`:

```sh
npm ci
npm run build
npm test
npm run typecheck
```

O compilador Solidity 0.8.30 está fixado no lockfile e é carregado do pacote local `solc`. Os testes usam uma rede simulada, sem RPC externo.

## Administração

O construtor recebe `administrator`, endereço Ethereum diferente de zero. Essa carteira é a única que pode executar `resolveDispute`. A resolução exige que o pedido esteja em disputa e escolhe o comprador ou vendedor previamente registrados.

O admin pode ser transferido com `transferOwnership(newAdmin)` e `acceptOwnership()`. O admin atual continua responsável até a aceitação. A renúncia foi desativada para manter uma carteira responsável pelas disputas.

A decisão humana sobre entrega física caracteriza arbitragem centralizada. A carteira admin assina a decisão. O contrato aplica as permissões e mantém o histórico dos eventos.

## Estados e permissões

Cada anúncio recebe um ID numérico crescente. O backend deve associar o ID do banco ao ID on-chain recebido em `ListingCreated`.

| Operação | Autor | Resultado |
| --- | --- | --- |
| `createListing(price)` | Vendedor | Cria anúncio disponível |
| `updateListing(id, price)` | Vendedor do anúncio | Atualiza preço de anúncio disponível |
| `cancelListing(id)` | Vendedor do anúncio | Cancela anúncio disponível |
| `buy(id, expectedPrice)` | Comprador | Reserva anúncio e cria pedido em custódia |
| `buyBatch(ids, expectedPrices)` | Comprador | Reserva até 20 anúncios e cria pedidos individuais |
| `confirmReceipt(orderId)` | Comprador do pedido | Encerra custódia e credita vendedor |
| `refund(orderId)` | Vendedor do pedido | Encerra custódia, credita comprador e reabre anúncio |
| `openDispute(orderId, evidenceHash)` | Comprador ou vendedor do pedido | Passa de custódia para disputa |
| `resolveDispute(orderId, refundBuyer)` | Admin atual | Encerra disputa e credita comprador ou vendedor |
| `withdraw(recipient)` | Titular de saldo disponível | Saca todo o próprio saldo para o destinatário escolhido |

`OrderStatus` usa os valores Missing=0, Custody=1, Disputed=2, Released=3 e Refunded=4. `ListingStatus` usa Missing=0, Available=1, Reserved=2, Sold=3 e Cancelled=4.

Durante uma disputa, confirmação e reembolso voluntário ficam bloqueados. Um pedido encerrado mantém seu histórico mesmo se o anúncio for comprado novamente.

As regras desta versão usam decisão sobre o valor integral. Uma disputa fica aguardando o admin até que ele envie a transação. O fluxo depende dessa atuação e não tem encerramento automático por prazo.

## Valores e carrinho

Todos os preços e pagamentos usam wei (`uint256`). O comprador envia o valor exato e o preço esperado. Preço alterado, anúncio indisponível, compra própria, ID repetido ou pagamento incorreto fazem toda a compra em lote reverter.

Cada item gera um pedido independente, inclusive para vendedores diferentes. Depois da compra, cada pedido pode ser liberado, reembolsado ou disputado separadamente.

No mock atual, `85000` representa `0,085 ETH`. Na integração, esse valor corresponde a `85000000000000000` wei. Usar `bigint` no cliente e strings decimais na API. A taxa de gas é paga pela carteira além do valor enviado.

## Saques e contabilidade

O dinheiro fica no contrato durante a custódia. A liberação ou o reembolso transforma o valor em saldo disponível para o beneficiário. O beneficiário chama `withdraw` para recebê-lo, podendo escolher outro endereço caso sua carteira seja um contrato que rejeite ETH.

O saque atualiza os saldos antes da transferência e usa `ReentrancyGuard`. Se o destinatário rejeitar o ETH, o saque reverte e o saldo continua disponível.

`escrowed` acompanha os valores de pedidos abertos, e `totalClaimable` acompanha saldos liberados ainda sem saque. O saldo do contrato deve cobrir a soma dessas obrigações. Transferências forçadas de ETH podem deixar um excedente.

## Deploy local

Em um terminal dentro de `contracts`:

```sh
npm run node
```

Em outro terminal:

```sh
npm run deploy:local
```

A rede local usa o primeiro endereço de teste como admin por padrão. É possível definir `BLOCK_TRADE_ADMIN` explicitamente. O script imprime rede, chain ID, endereço do contrato, administrador, hash da transação e bloco de deploy.

## Preparar deploy na Sepolia

Defina no ambiente `SEPOLIA_RPC_URL`, `SEPOLIA_PRIVATE_KEY` e `BLOCK_TRADE_ADMIN`. O script exige admin explícito em redes públicas. A chave usada para deploy precisa de ETH de teste para gas. O Hardhat lê as variáveis de ambiente, e arquivos `.env` não são carregados automaticamente por este projeto.

```sh
npm run deploy:sepolia
```

O chain ID da Sepolia está fixado em 11155111. Guarde o endereço retornado e configure o mesmo contrato e a mesma rede no frontend e no indexador Django.

## Integração com o Django

O Django guarda descrições, fotos, contas e evidências. O indexador usa a rede e o endereço do contrato, o hash da transação e o índice do log para registrar os eventos. Para configurar o deploy local, rodar o indexador e consultar a API, veja o [guia do backend](../backend/README.md).

A abertura guarda no evento um `bytes32` não nulo que referencia o hash do registro da disputa. O backend aceita o registro privado antes da transação e expõe a fila de disputas à carteira administradora. O frontend atual opera com dados simulados. A integração da interface envolve conectar a carteira, consultar a API e assinar chamadas como `openDispute` e `resolveDispute`.

Fontes de referência usadas na implementação:

- [Hardhat 3](https://hardhat.org/docs/getting-started)
- [Controle de acesso OpenZeppelin](https://docs.openzeppelin.com/contracts/5.x/access-control)
- [Segurança em Solidity](https://docs.soliditylang.org/en/latest/security-considerations.html)
