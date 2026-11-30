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
| [`frontend/`](frontend/) | Protótipo com Next.js e Material UI. Inclui catálogo, anúncios, carrinho e pedidos. As contas, a carteira e os pagamentos são simulados no navegador. |
| [`contracts/`](contracts/) | Contrato `BlockTradeMarketplace` em Solidity, testes em rede simulada com Hardhat e scripts de deploy local e na Sepolia. |
| [`backend/`](backend/) | API Django para contas, carteiras, catálogo, pedidos e evidências de disputa, com sincronização dos eventos do contrato. |

## Subir o ambiente com Docker

Na raiz do repositório, rode `docker compose up --build -d`. O Compose inicia Next.js, Django, PostgreSQL e MailHog com valores padrão de desenvolvimento. O Django aplica as migrações no PostgreSQL na inicialização.

- Interface em [localhost:3000](http://localhost:3000).
- Saúde da API em [localhost:8000/api/v1/health/](http://localhost:8000/api/v1/health/).
- Caixa de e-mails de teste em [localhost:8025](http://localhost:8025). O Django envia mensagens ao MailHog pelo SMTP na porta `1025`.

Use o [guia do backend](backend/README.md) para configurar a rede Hardhat, executar o indexador e consultar as rotas da API. Copie o [arquivo de configuração de exemplo](.env.example) para `.env` ao adicionar os dados do contrato. A interface atual mantém os fluxos de demonstração no navegador, e a API já pode ser testada diretamente com o contrato local.

## Executar a interface de demonstração

Use Node.js 24, conforme o `.nvmrc`. Execute os comandos a partir da raiz do repositório.

```sh
cd frontend
npm ci
npm run dev
```

Abra [localhost:3000](http://localhost:3000). Use as contas de demonstração para simular a compra, a confirmação e o reembolso. Veja o passo a passo no [README do frontend](frontend/README.md).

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
