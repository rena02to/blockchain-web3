"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Avatar, Button, Chip, TextField } from "@mui/material";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import AddRounded from "@mui/icons-material/AddRounded";
import { demoBuyer, demoSeller, formatEth, initialMarket, isAvailable } from "./data";
import { register, setWallet, signIn, signOut, useMarket } from "./store";
import { accountUrl, ActionError, EmptyState, errorMessage, Loading, PageHeading, SignInPrompt } from "./ui";

const demoAccounts = [demoBuyer, demoSeller].map((id) => initialMarket.accounts.find((account) => account.id === id)!);

export function AccountForm({ mode, destination }: { mode: "login" | "register"; destination: string }) {
  const creating = mode === "register";
  const router = useRouter();
  const [error, setError] = useState("");

  function enter(email: string) {
    setError("");
    try {
      signIn(email);
      router.replace(destination);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email"));
    if (!creating) {
      enter(email);
      return;
    }
    setError("");
    try {
      register({ name: String(fields.get("name")), city: String(fields.get("city")), email });
      router.replace(destination);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return <section className="container interior narrow">
    <PageHeading title={creating ? "Criar conta" : "Entrar"} description={creating
      ? "Crie um perfil para anunciar e acompanhar suas compras."
      : "Acesse uma conta local para comprar, vender e acompanhar seus pedidos."} />
    <div className="surface account-surface">
      <Alert severity="info">Use dados fictícios. Nesta demonstração, o e-mail identifica o perfil e o acesso é feito sem senha.</Alert>
      <form className="form-stack" onSubmit={submit}>
        {creating && <TextField label="Nome completo" name="name" autoComplete="name" required slotProps={{ htmlInput: { minLength: 3, maxLength: 80 } }} />}
        <TextField label="E-mail" name="email" type="email" autoComplete="email" required slotProps={{ htmlInput: { maxLength: 120 } }} />
        {creating && <TextField label="Cidade" name="city" autoComplete="address-level2" placeholder="Maceió, AL" required slotProps={{ htmlInput: { minLength: 3, maxLength: 80 } }} />}
        <ActionError message={error} />
        <Button type="submit" variant="contained" fullWidth>{creating ? "Criar conta" : "Entrar"}</Button>
      </form>
      {!creating && <div className="demo-accounts">
        <h2>Experimentar com uma conta pronta</h2>
        <div className="action-row">
          {demoAccounts.map((person) => <Button key={person.id} variant="outlined" onClick={() => enter(person.email)}>
            {person.id === demoBuyer ? "Marina · compradora" : "Rafael · vendedor"}
          </Button>)}
        </div>
      </div>}
      <p className="form-switch">{creating ? "Já tem uma conta? " : "Primeira vez aqui? "}
        <Link href={accountUrl(creating ? "/entrar" : "/cadastro", destination)}>{creating ? "Entrar" : "Criar conta"}</Link>
      </p>
    </div>
  </section>;
}

export function AccountProfile() {
  const router = useRouter();
  const { market, person, ready } = useMarket();
  if (!ready) return <Loading />;
  if (!person) return <SignInPrompt title="Minha conta" description="Entre para acessar seu perfil e seus anúncios." next="/conta" />;
  const listings = market.listings.filter((item) => item.sellerId === person.id);

  return <section className="container interior">
    <PageHeading title="Minha conta" description="Seus dados e anúncios de demonstração." />
    <div className="profile-grid">
      <div className="surface profile-panel">
        <div className="profile-person">
          <Avatar className="person-avatar">{person.name.charAt(0)}</Avatar>
          <div><h2>{person.name}</h2><p>{person.email}</p><p>{person.city}</p></div>
        </div>
        <div className="wallet-line"><AccountBalanceWalletOutlined /> <strong>Carteira de demonstração</strong></div>
        <Chip label={person.wallet ? "Conectada" : "Desconectada"} color={person.wallet ? "success" : "default"} variant="outlined" />
        <Button variant="outlined" onClick={() => setWallet(!person.wallet)}>{person.wallet ? "Desconectar carteira" : "Conectar carteira"}</Button>
        <Button onClick={() => { signOut(); router.replace("/entrar"); }}>Sair da conta</Button>
      </div>
      <div className="surface profile-listings">
        <div className="section-line"><h2>Meus anúncios</h2>
          <Button component={Link} href="/anunciar" startIcon={<AddRounded />} variant="contained">Novo anúncio</Button>
        </div>
        {listings.length ? <ul className="listing-list">{listings.map((item) => {
          const available = isAvailable(item.id, market.orders);
          return <li key={item.id}>
            <div><Link href={"/produtos/" + item.id}><strong>{item.title}</strong></Link>
              <p>{formatEth(item.price)} · {available ? "Disponível" : "Reservado ou vendido"}</p></div>
            {available && <Button component={Link} href={"/anunciar/" + item.id} size="small">Editar</Button>}
          </li>;
        })}</ul> : <EmptyState title="Nenhum anúncio publicado" text="Seus anúncios vão aparecer aqui." />}
      </div>
    </div>
  </section>;
}
