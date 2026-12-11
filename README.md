# Block Trade

O Block Trade é um projeto acadêmico da disciplina de Blockchain do IC/UFAL. O marketplace de produtos usados demonstra como um contrato inteligente pode manter um pagamento em ETH sob custódia até a conclusão de uma venda de um bem físico.

Quando há uma disputa sobre a entrega, uma pessoa atua como árbitro. Ela analisa as evidências fora da blockchain e registra a decisão com a carteira administradora. O contrato verifica a autorização, registra o resultado e disponibiliza o valor para saque pelo comprador ou vendedor. A arbitragem humana faz parte da proposta do projeto.

## Como funciona uma compra

1. O vendedor publica um anúncio com preço em ETH.
2. O comprador paga o valor exato. O contrato reserva o anúncio, cria o pedido e mantém o ETH em custódia. Uma compra em lote aceita até 20 anúncios e cria um pedido para cada item.
3. Em custódia, o comprador pode confirmar o recebimento para liberar o valor ao vendedor, ou o vendedor pode autorizar o reembolso. Qualquer uma das partes pode abrir uma disputa.
4. Em disputa, o árbitro escolhe quem recebe o valor integral. O beneficiário chama `withdraw` para sacar seu saldo disponível. Um reembolso coloca o anúncio de volta à venda.

## Estrutura do repositório

| Pasta | O que está disponível |
| --- | --- |
| [`frontend/`](frontend/) | Interface Next.js para catálogo, carteira, anúncios, pedidos e logs. O modo Hardhat usa a API Django e registra os pagamentos na blockchain local. |
| [`contracts/`](contracts/) | Contrato `BlockTradeMarketplace` em Solidity, testes em rede simulada com Hardhat e scripts de deploy local e na Sepolia. |
| [`backend/`](backend/) | API Django para contas, carteiras, catálogo, pedidos e evidências de disputa, com sincronização dos eventos do contrato. |

## Subir o ambiente com Docker

Na raiz do repositório, rode `docker compose up --build -d --wait`. O Compose inicia Next.js, Django, PostgreSQL, MailHog e o nó local do Hardhat. O Django aplica as migrações no PostgreSQL e usa a ABI compilada pelo contêiner do Hardhat.

- Interface em [localhost:3000](http://localhost:3000).
- Saúde da API em [localhost:8000/api/v1/health/](http://localhost:8000/api/v1/health/).
- Caixa de e-mails de teste em [localhost:8025](http://localhost:8025). O Django envia mensagens ao MailHog pelo SMTP na porta `1025`.
- Nó RPC local do Hardhat em `http://127.0.0.1:8545`.

Se ainda não houver um `.env` na raiz, crie-o com `Copy-Item .env.example .env` no PowerShell. Se já houver, preserve os outros valores e ajuste `BLOCK_TRADE_RPC_URL=http://hardhat:8545` para usar o nó do Compose.

Com os contêineres no ar, faça o deploy do contrato e atualize o `.env` da raiz:

1. Rode `docker compose exec hardhat npm run deploy:local`.
2. Preencha `BLOCK_TRADE_CONTRACT_ADDRESS` com o valor de `contract` e `BLOCK_TRADE_DEPLOY_BLOCK` com `deployBlock` no `.env` da raiz (o RPC padrão no Docker é `http://hardhat:8545`).
3. Aplique a configuração com `docker compose up -d --wait backend` e confira a indexação com `docker compose exec backend python manage.py sync_chain`. Se houver erro, consulte `docker compose logs hardhat backend`.

O nó local mantém a blockchain em memória. Se o contêiner do Hardhat for reiniciado, repita o deploy e atualize o `.env` antes de usar o mercado novamente. Mantenha o Hardhat rodando durante a apresentação.

Quando o contrato estiver disponível, abra [Minha conta](http://localhost:3000/conta) para criar uma carteira de teste. Use [Logs da blockchain](http://localhost:3000/logs) para acompanhar bloco, hash, pagamento, crédito e saque.

O Compose abre o mercado Hardhat. O cadastro cria uma carteira Ethereum com 0 ETH, e o botão de fundos em **Minha conta** envia 0,5 ETH de teste do nó local. Para demonstrar uma venda, use duas contas em perfis de navegador diferentes. O vendedor adiciona fundos e publica o anúncio. O comprador adiciona fundos, paga e confirma o recebimento em **Pedidos**. Em seguida, o vendedor saca o crédito em **Minha conta**. Essas operações geram hashes e blocos na rede local.

Para demonstrar a arbitragem, abra uma disputa como comprador ou vendedor. Em outra sessão, entre com `admin` / `admin` e abra **Pedidos → Disputas para arbitrar**. O Docker prepara essa conta no Hardhat local. O árbitro pode consultar a evidência e liberar o crédito para uma das partes. [Configuração da conta de demonstração](backend/README.md#conta-de-árbitro-para-a-apresentação)

## Executar a interface de demonstração

Use Node.js 24, conforme o `.nvmrc`. Execute os comandos a partir da raiz do repositório.

```sh
cd frontend
npm ci
npm run dev
```

Abra [localhost:3000](http://localhost:3000). O rodapé permite alternar entre o mercado Hardhat e a demonstração simulada quando os dois estão disponíveis. Veja o passo a passo no [README do frontend](frontend/README.md).

## Compilar e testar o contrato

Execute os comandos a partir da raiz do repositório.

```sh
cd contracts
npm ci
npm run build
npm test
npm run typecheck
```

Os testes usam uma blockchain simulada e dispensam uma carteira pessoal. Eles cobrem compra, reembolso, disputa, saques, compra em lote e transferência da função de árbitro. Para iniciar um nó e publicar o contrato localmente, veja o [README dos contratos](contracts/README.md).

## Material de estudo

O [guia de estudo do contrato](docs/guia-estudo-contrato.docx) explica os estados de anúncios e pedidos, as permissões de cada carteira e a movimentação do ETH em uma compra de exemplo. O guia inclui um roteiro de apresentação e exercícios de revisão.
