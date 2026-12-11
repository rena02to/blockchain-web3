"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent } from "react";
import { Alert, Button, Chip, TextField } from "@mui/material";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import { api, eth, hardhatOnly, listingStates, MARKET_REFRESH_INTERVAL, useChain, useMutation, useResource, walletAction, type Activity, type LiveListing, type LiveUser, type PageData, type Session } from "./live-api";
import { EventList, MutationResult, Stats, TxHash } from "./live-activity";
import { accountUrl, EmptyState, Loading, PageHeading, SignInPrompt } from "./ui";

export function LiveAuth({ mode, destination }: { mode: "login" | "register"; destination: string }) {
  const { setUser, setDemo } = useChain();
  const router = useRouter();
  const mutation = useMutation();
  const creating = mode === "register";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void mutation.run(async () => {
      if (creating && fields.get("password") !== fields.get("confirmation")) throw new Error("As senhas não coincidem.");
      const { user } = await api<Session>(creating ? "auth/register" : "auth/login", {
        method: "POST", data: { name: fields.get("name"), email: fields.get("email"), password: fields.get("password") },
      });
      setUser(user);
      router.replace(destination);
    });
  }

  return <section className="container interior narrow">
    <PageHeading title={creating ? "Criar conta" : "Entrar"} description={creating
      ? "Ao criar a conta, você recebe uma carteira Ethereum da rede local Hardhat com saldo inicial de 0 ETH."
      : "Acesse a carteira, os anúncios e os pedidos da sua conta."} />
    <div className="surface account-surface">
      <form className="form-stack" onSubmit={submit}>
        {creating && <TextField label="Nome completo" name="name" autoComplete="name" required />}
        <TextField label={creating ? "E-mail" : "Usuário ou e-mail"} name="email"
          type={creating ? "email" : "text"} autoComplete={creating ? "email" : "username"} required />
        <TextField label="Senha" name="password" type="password" required
          autoComplete={creating ? "new-password" : "current-password"} slotProps={{ htmlInput: { minLength: creating ? 8 : undefined, maxLength: 128 } }} />
        {creating && <TextField label="Confirmar senha" name="confirmation" type="password" autoComplete="new-password" required />}
        {mutation.error && <Alert severity="error">{mutation.error}</Alert>}
        <Button type="submit" variant="contained" disabled={mutation.busy}>{creating ? "Criar conta" : "Entrar"}</Button>
      </form>
      <div className="action-row chain-auth-links">
        <Button component={Link} href={accountUrl(creating ? "/entrar" : "/cadastro", destination)}>
          {creating ? "Já tenho conta" : "Criar conta"}
        </Button>
        {!hardhatOnly && <Button onClick={() => setDemo(true)}>Usar demonstração simulada</Button>}
      </div>
    </div>
  </section>;
}

export function LiveAccount() {
  const { user, setUser, refresh } = useChain();
  const router = useRouter();
  const activity = useResource<Activity>(user?.wallet_address ? "wallet/activity" : null);
  const listings = useResource<PageData<LiveListing>>(user?.wallet_address ? "listings?mine=1" : null, MARKET_REFRESH_INTERVAL);
  const mutation = useMutation();
  if (!user) return <SignInPrompt title="Minha conta" description="Entre para consultar sua carteira e as transações." next="/conta" />;

  function createWallet() {
    if (!user) return;
    void mutation.run(async () => {
      const wallet = await api<Pick<LiveUser, "wallet_address" | "managed_wallet">>("wallet/create", { method: "POST" });
      setUser({ ...user, ...wallet });
    });
  }

  return <section className="container interior chain-section">
    <PageHeading title="Minha conta" description={user.name + " · " + user.email} />
    <section className="surface chain-panel chain-section" aria-labelledby="account-wallets">
      <div className="section-line"><h2 id="account-wallets">Minhas carteiras</h2>
        <Button size="small" onClick={() => void mutation.run(async () => {
          await api("auth/logout", { method: "POST" }); setUser(null); router.replace("/entrar");
        })}>Sair da conta</Button>
      </div>
      {user.wallet_address ? <ul className="account-wallets">
        <li className="account-wallet">
          <div className="account-wallet-title">
            <AccountBalanceWalletOutlined aria-hidden="true" />
            <h3>Minha carteira</h3>
            <Chip size="small" variant="outlined" label={user.managed_wallet ? "Carteira Hardhat" : "Carteira vinculada"} />
          </div>
          <TxHash value={user.wallet_address} />
          {activity.data && <p className="chain-muted">Rede {activity.data.chain_id} · Bloco {activity.data.block_number}</p>}
        </li>
      </ul> : <Button variant="contained" disabled={mutation.busy} onClick={createWallet}>Criar carteira local</Button>}
      {user.wallet_address && <div className="action-row">
        {user.managed_wallet && <Button variant="contained" disabled={mutation.busy || !activity.data}
          onClick={() => void mutation.run(() => walletAction(user, "fund"))}>Adicionar 0,5 ETH de teste</Button>}
        {user.managed_wallet && <Button variant="outlined" disabled={mutation.busy || !activity.data || activity.data.claimable_wei === "0"}
          onClick={() => void mutation.run(() => walletAction(user, "withdraw"))}>Sacar crédito disponível</Button>}
        {activity.data && <Button component={Link} href="#historico-carteira">Ver histórico da carteira</Button>}
        <Button onClick={refresh}>Atualizar carteira</Button>
        <Button component={Link} href="/logs">Ver logs da blockchain</Button>
      </div>}
      <MutationResult {...mutation} />
    </section>
    {activity.loading && <Loading />}
    {activity.error && <Alert severity="error">{activity.error}</Alert>}
    {activity.data && <>
      <Stats items={[
        { label: "Saldo livre na carteira", value: activity.data.balance_wei },
        { label: "Compras em custódia", value: activity.data.custody_purchases_wei },
        { label: "Vendas em custódia", value: activity.data.custody_sales_wei },
        { label: "Crédito a sacar", value: activity.data.claimable_wei },
      ]} />
      <p className="chain-muted">As taxas da rede saem do saldo livre.</p>
    </>}
    {user.wallet_address && <section id="historico-carteira" className="chain-section" aria-labelledby="wallet-history-heading">
      <div>
        <h2 id="wallet-history-heading">Movimentações da carteira</h2>
        <p className="chain-muted">Até 40 registros recentes, do mais novo ao mais antigo.</p>
      </div>
      <EventList events={activity.data?.events ?? []} wallet={user.wallet_address} loading={activity.loading} unavailable={Boolean(activity.error)} />
    </section>}
    <div className="surface chain-panel chain-section">
      <div className="section-line"><h2>Meus anúncios</h2><Button component={Link} href="/anunciar">Novo anúncio</Button></div>
      {listings.error && <Alert severity="error">{listings.error}</Alert>}
      {listings.data?.items.length ? <ul className="listing-list">
        {listings.data.items.map((item) => <li key={item.id}>
          <div><strong>{item.title}</strong><p>{eth(item.price_wei)} · {listingStates[item.status] ?? item.status}
            {item.listing_id && " · Anúncio #" + item.listing_id}</p></div>
          {item.listing_id ? <div className="action-row">
            <Button component={Link} href={"/produtos/" + item.id}>Ver anúncio</Button>
            {item.status === "available" && <Button component={Link} href={"/anunciar/" + item.id}>Editar</Button>}
          </div>
            : <Button disabled={mutation.busy} onClick={() => void mutation.run(() => walletAction(user, "publish", { draft_id: item.id }))}>Publicar</Button>}
        </li>)}
      </ul> : <EmptyState title="Nenhum anúncio" text="Publique um item para começar a vender." />}
    </div>
  </section>;
}
