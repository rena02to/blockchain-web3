"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert, Avatar, Button, Chip, TextField } from "@mui/material";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import AddRounded from "@mui/icons-material/AddRounded";
import { demoBuyer, demoSeller, formatEth, initialMarket, isAvailable } from "./data";
import { demoPassword, register, setWallet, signIn, signOut, useMarket } from "./store";
import { accountUrl, ActionError, EmptyState, errorMessage, Loading, PageHeading, SignInPrompt } from "./ui";

const demoAccounts = [demoBuyer, demoSeller].map((id) => initialMarket.accounts.find((account) => account.id === id)!);

export function AccountForm({ mode, destination }: { mode: "login" | "register"; destination: string }) {
  const creating = mode === "register";
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function enter(email: string, password: string) {
    setBusy(true);
    setError("");
    try {
      await signIn(email, password);
      router.replace(destination);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email"));
    const password = String(fields.get("password"));
    if (!creating) {
      await enter(email, password);
      return;
    }
    setError("");
    setBusy(true);
    try {
      await register({ name: String(fields.get("name")), city: String(fields.get("city")), email, password, confirmation: String(fields.get("confirmation")) });
      router.replace(destination);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return <section className="container interior narrow">
    <PageHeading title={creating ? "Criar conta" : "Entrar"} description={creating
      ? "Crie um perfil para anunciar e acompanhar suas compras."
      : "Acesse uma conta local para comprar, vender e acompanhar seus pedidos."} />
    <div className="surface account-surface">
      <Alert severity="info">Use dados fictícios e uma senha exclusiva para este projeto. As contas ficam salvas neste navegador.</Alert>
      <form className="form-stack" onSubmit={submit}>
        {creating && <TextField label="Nome completo" name="name" autoComplete="name" required slotProps={{ htmlInput: { minLength: 3, maxLength: 80 } }} />}
        <TextField label="E-mail" name="email" type="email" autoComplete="email" required slotProps={{ htmlInput: { maxLength: 120 } }} />
        {creating && <TextField label="Cidade" name="city" autoComplete="address-level2" placeholder="Maceió, AL" required slotProps={{ htmlInput: { minLength: 3, maxLength: 80 } }} />}
        <TextField label="Senha" name="password" type="password" autoComplete={creating ? "new-password" : "current-password"} required
          helperText={creating ? "Use de 8 a 128 caracteres." : undefined} slotProps={{ htmlInput: { minLength: creating ? 8 : undefined, maxLength: 128 } }} />
        {creating && <TextField label="Confirmar senha" name="confirmation" type="password" autoComplete="new-password" required slotProps={{ htmlInput: { minLength: 8, maxLength: 128 } }} />}
        <ActionError message={error} />
        <Button type="submit" variant="contained" fullWidth disabled={busy}>{busy ? "Aguarde…" : creating ? "Criar conta" : "Entrar"}</Button>
      </form>
      {!creating && <div className="demo-accounts">
        <h2>Experimentar com uma conta pronta</h2>
        <div className="action-row">
          {demoAccounts.map((person) => <Button key={person.id} variant="outlined" disabled={busy} onClick={() => enter(person.email, demoPassword)}>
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
