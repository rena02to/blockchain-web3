# Backend do Block Trade

O Django guarda contas, vínculos de carteira, metadados do catálogo e evidências privadas. O indexador lê os eventos do contrato e atualiza os estados exibidos pela API. Compra, confirmação, reembolso, arbitragem e saque são assinados na carteira de quem executa a ação.

## Iniciar com Docker

Na raiz do repositório, execute:

```sh
docker compose up --build -d
docker compose ps
```

O Django aplica as migrações no PostgreSQL antes de iniciar. A interface de demonstração fica em [localhost:3000](http://localhost:3000), a saúde da API em [localhost:8000/api/v1/health/](http://localhost:8000/api/v1/health/) e o MailHog em [localhost:8025](http://localhost:8025). O Next.js encaminha `/api/v1/` e `/media/` para o Django.

## Consumir a API

A API usa o prefixo `/api/v1/`. Envie JSON nas escritas, exceto no upload de foto. Os IDs on-chain e os preços em wei viajam como strings decimais. Para ler listas maiores, envie `?page=2` e use o campo `next_page` da resposta.

| Método e rota | Função |
| --- | --- |
| `GET /health/` e `GET /chain/` | Verificam o banco e mostram a configuração e o progresso da sincronização. |
| `GET /auth/session/` | Inicia o fluxo CSRF e devolve a conta da sessão, se houver. |
| `POST /auth/register/`, `/auth/login/` e `/auth/logout/` | Criam ou encerram a sessão. O cadastro recebe `name`, `email` e `password`. O login recebe `email` e `password`. |
| `POST /wallet/challenge/` e `/wallet/verify/` | Recebem, respectivamente, `address` e `signature`. Use a mensagem retornada no desafio para assinar com a carteira. |
| `GET /wallet/balance/` | Retorna `claimable_wei` e o último saque confirmado da carteira vinculada. |
| `GET /wallet/activity/` | Retorna saldo livre, compras e vendas em custódia, créditos e as últimas 40 movimentações da carteira autenticada. |
| `POST /wallet/create/` | Gera uma carteira local para contas antigas sem carteira. O cadastro no modo Hardhat já gera o endereço. |
| `POST /wallet/actions/` | Executa operações de carteiras gerenciadas e devolve o hash e o bloco confirmado. A repetição do mesmo `request_id` consulta a transação existente. |
| `GET /chain/logs/` | Retorna o contrato, a rede, o bloco, os valores em custódia e a sacar, e os últimos 40 eventos. |
| `GET /listings/` e `GET /listings/<uuid>/` | Listam anúncios disponíveis e consultam os detalhes. Use `?mine=1` para listar os anúncios da própria conta, inclusive rascunhos. |
| `POST /listings/` e `PATCH /listings/<uuid>/` | Criam e editam os metadados do anúncio. Use `title`, `description`, `category`, `condition`, `city` e `price_wei`. |
| `POST /listings/<uuid>/photo/` | Recebe `photo` em um formulário multipart. Aceita JPEG, PNG ou WebP de até 5 MB e 16 megapixels. |
| `POST /listings/<uuid>/publication/` | Recebe `tx_hash` da chamada `createListing`. A API publica quando o evento confirmado corresponde à carteira e ao preço inicial do rascunho. |
| `GET /orders/` e `GET /orders/<id>/` | Consultam pedidos da carteira vinculada. Cada item comprado gera um pedido próprio. |
| `POST /orders/<id>/evidence/` | Um participante envia `content` enquanto o pedido está em custódia. A resposta inclui `evidence_hash` para a chamada `openDispute`. |
| `GET /orders/<id>/evidence/` | Mostra ao comprador, vendedor ou árbitro a evidência associada ao evento confirmado. `record` fica vazio se o hash tiver sido enviado diretamente ao contrato sem registro correspondente. |
| `GET /arbitration/disputes/` | A carteira que possui o contrato pode consultar os pedidos em disputa. O direito de arbitrar muda quando a nova carteira aceita a titularidade no contrato. |

### Sessão e carteira

Faça `GET /auth/session/` para receber o cookie `csrftoken`. Nas requisições de escrita, envie o cookie de sessão e o valor de `csrftoken` no cabeçalho `X-CSRFToken`. Login e cadastro trocam o token. Em seguida leia o valor atualizado do cookie. Pelo Next.js, use rotas relativas sem a barra final, como `/api/v1/auth/session`. O proxy acrescenta a barra ao encaminhar para o Django.

Cada conta vincula uma carteira Ethereum capaz de assinar a mensagem de verificação. O desafio vale cinco minutos, é associado à sessão e só pode ser utilizado uma vez com sucesso. O cadastro da aplicação e a titularidade da carteira são verificados em etapas distintas.

### Compra e arbitragem

1. O vendedor cria o rascunho, chama `createListing` com o preço em wei e informa à API a transação de publicação.
2. O comprador envia `buy` ou `buyBatch` com o preço esperado e o valor exato. Após a sincronização, os pedidos aparecem em `custody`. O comprador pode chamar `confirmReceipt` e o vendedor pode chamar `refund`.
3. Em uma disputa, comprador ou vendedor registra a evidência no Django e chama `openDispute(orderId, evidenceHash)`. O contrato recebe o hash e a evidência completa fica no backend.
4. O árbitro consulta a fila e assina `resolveDispute(orderId, refundBuyer)`. `true` credita o comprador e reabre o anúncio. `false` credita o vendedor e marca o anúncio como vendido. A disputa aguarda o árbitro sem resolução automática por prazo.
5. O beneficiário chama `withdraw(recipient)` na própria carteira. Depois da sincronização, a API mostra a redução do crédito e o último saque.

## Verificar

Para rodar o Django fora de Docker, use Python 3.12. Na pasta `backend`, instale `requirements.txt` em um ambiente virtual e rode `python manage.py migrate`. Sem `DB_HOST`, o backend usa SQLite. As variáveis do backend são lidas do ambiente do processo. O arquivo `.env` é carregado pelo Compose.

Na raiz, rode a suíte do Django pelo Compose:

```sh
docker compose exec backend python manage.py test marketplace
```

Para rodar também o teste de integração, compile o contrato e mantenha um nó Hardhat local dedicado ao teste em execução. O teste publica um contrato e usa snapshots da rede. No Docker Desktop, execute:

```sh
docker compose exec -e BLOCK_TRADE_RUN_CHAIN_TESTS=1 backend python manage.py test marketplace
```

Com o Django fora de Docker, defina `BLOCK_TRADE_RUN_CHAIN_TESTS=1` no terminal e execute `python manage.py test marketplace` na pasta `backend`. A suíte verifica autenticação e autorização, publicação, compra em lote, disputa, liberação, reembolso, saque, reprocessamento e reorganização da rede.

## Carteiras Hardhat gerenciadas

`BLOCK_TRADE_MANAGED_WALLETS=1` habilita as carteiras de teste com Django em modo de desenvolvimento e chain ID `31337`. O Django cifra as chaves e assina as operações dessas carteiras. Mantenha `BLOCK_TRADE_WALLET_SECRET` estável enquanto usar o mesmo banco. Novas carteiras começam zeradas e recebem 0,5 ETH de teste por solicitação ao faucet, com intervalo mínimo de 15 segundos e saldo livre abaixo de 1 ETH.

O painel em `/conta` separa saldo livre, compras e vendas em custódia e crédito a sacar. Em `/logs`, cada evento mostra o bloco, o hash da transação e os dados registrados.

## Conta de árbitro para a apresentação

O Compose habilita `BLOCK_TRADE_DEMO_ARBITER=1` no ambiente Hardhat local. Entre no site com usuário `admin` e senha `admin` e abra **Pedidos → Disputas para arbitrar**. Essa conta também é superusuária do [painel Django](http://localhost:8000/admin/) e tem uma carteira gerenciada com as permissões de árbitro definidas pelo contrato.

Ao iniciar, o Django cria a conta e sua carteira. Com o contrato local configurado e a primeira carteira do Hardhat como proprietária, o backend indica a carteira do árbitro, envia ETH de teste para as taxas e assina a aceitação. A transferência preserva o endereço do contrato e seu histórico. Se já houver outro árbitro ou uma indicação pendente para outro endereço, o backend mantém a titularidade atual. Para repetir a preparação após configurar o RPC, execute `docker compose exec backend python manage.py seed_demo_arbiter`.

As credenciais de demonstração funcionam com a opção habilitada em desenvolvimento na rede Hardhat `31337`. A inicialização atualiza a conta de demonstração existente, preservando a sua senha e a carteira. Se o nome `admin` já pertencer a outra conta Django, a inicialização preserva essa conta e informa o conflito. Para provisionar outra carteira administradora ao implantar o contrato, use `BLOCK_TRADE_ADMIN` no script de deploy.
