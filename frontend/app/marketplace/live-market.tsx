"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Alert, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from "@mui/material";
import { categories, conditions } from "./data";
import { api, eth, listingStates, MARKET_REFRESH_INTERVAL, toWei, useChain, useMutation, useResource, walletAction, type LiveListing, type LiveOrder, type PageData } from "./live-api";
import { MutationResult, TxHash } from "./live-activity";
import { accountUrl, EmptyState, Loading, PageHeading, SignInPrompt } from "./ui";

const orderStates: Record<string, string> = {
  custody: "Em custódia", disputed: "Em disputa", released: "Crédito liberado", refunded: "Reembolso liberado",
};
function Photo({ item }: { item: LiveListing }) {
  return item.photo_url
    ? <div className="chain-photo" role="img" aria-label={"Foto de " + item.title} style={{ backgroundImage: 'url("' + item.photo_url + '")' }} />
    : <div className="chain-photo chain-photo-empty" role="img" aria-label="Anúncio sem foto"><span>{item.category}</span></div>;
}

export function LiveCatalog({ query = "" }: { query?: string }) {
  const [page, setPage] = useState(1);
  const listings = useResource<PageData<LiveListing>>(
    "listings?page=" + page + "&q=" + encodeURIComponent(query), MARKET_REFRESH_INTERVAL,
  );
  return <section id="catalogo" className="container interior chain-section">
    <div className="chain-market-heading">
      <div><h1>{query ? "Resultados para “" + query + "”" : "Marketplace Block Trade"}</h1>
        <p>Anúncios com pagamento em custódia no Hardhat.</p></div>
      <Button component={Link} href="/anunciar" variant="contained">Publicar anúncio</Button>
    </div>
    {listings.loading && <Loading />}
    {listings.error && <Alert severity="error">{listings.error}</Alert>}
    {listings.data && (listings.data.items.length ? <div className="chain-catalog">
      {listings.data.items.map((item) => <article key={item.id} className="surface chain-catalog-card">
        <Link href={"/produtos/" + item.id}><Photo item={item} />
          <div><p>{item.category} · {item.city}</p><h2>{item.title}</h2><strong>{eth(item.price_wei)}</strong></div>
        </Link>
      </article>)}
    </div> : <EmptyState title="Nenhum anúncio disponível" text="Os anúncios publicados na blockchain aparecem aqui." />)}
    {(page > 1 || listings.data?.next_page) && <div className="action-row">
      <Button disabled={page === 1} onClick={() => setPage(page - 1)}>Página anterior</Button>
      <Button disabled={!listings.data?.next_page} onClick={() => setPage(page + 1)}>Próxima página</Button>
    </div>}
  </section>;
}

export function LiveProduct({ id }: { id: string }) {
  const { user, cart, setCart } = useChain();
  const router = useRouter();
  const result = useResource<LiveListing>("listings/" + id, MARKET_REFRESH_INTERVAL);
  const mutation = useMutation();
  const [confirming, setConfirming] = useState(false);
  const item = result.data;
  if (result.loading) return <Loading />;
  if (!item) return <section className="container interior"><Alert severity="error">{result.error ?? "Anúncio não encontrado."}</Alert></section>;
  const listingId = item.listing_id;
  const inCart = cart.some((entry) => entry.id === id);
  const own = user?.wallet_address === item.seller;
  return <section className="container interior chain-section">
    <PageHeading title={item.title} />
    <div className="detail-grid">
      <Photo item={item} />
      <div className="surface chain-panel chain-section">
        <div className="action-row"><Chip label={listingStates[item.status] ?? item.status} /><span>{item.category} · {item.condition}</span></div>
        <strong className="detail-price">{eth(item.price_wei)}</strong>
        <p>{item.city}</p>
        <p>{item.description}</p>
        <div><strong>Carteira do vendedor</strong><TxHash value={item.seller} /></div>
        {item.status === "available" && listingId && (own ? <Button component={Link} href={"/anunciar/" + id}>Editar anúncio</Button>
          : !user ? <Button component={Link} href={accountUrl("/entrar", "/produtos/" + id)} variant="contained">Entrar para comprar</Button>
            : <div className="action-row">
              <Button variant="contained" onClick={() => setConfirming(true)}>Comprar com custódia</Button>
              <Button variant="outlined" disabled={!inCart && cart.length >= 20} onClick={() => {
                setCart(inCart ? cart.filter((entry) => entry.id !== id)
                  : [...cart, { id, title: item.title, listing_id: listingId, price_wei: item.price_wei }]);
              }}>{inCart ? "Remover do carrinho" : "Adicionar ao carrinho"}</Button>
            </div>)}
      </div>
    </div>
    <Dialog open={confirming} onClose={() => { if (!mutation.busy) setConfirming(false); }} fullWidth maxWidth="sm">
      <DialogTitle>Confirmar pagamento em custódia</DialogTitle>
      <DialogContent className="chain-section"><p>{item.title} · {eth(item.price_wei)} + taxa de rede</p>
        {item.status !== "available" && <Alert severity="warning">Este anúncio ficou indisponível.</Alert>}
        <MutationResult {...mutation} />
      </DialogContent>
      <DialogActions>
        <Button disabled={mutation.busy} onClick={() => setConfirming(false)}>Voltar</Button>
        <Button disabled={mutation.busy || item.status !== "available"} variant="contained" onClick={() => {
          if (user && listingId) void mutation.run(async () => {
            const receipt = await walletAction(user, "buy", { items: [{ listing_id: listingId, price_wei: item.price_wei }] });
            setCart(cart.filter((entry) => entry.id !== id)); router.push("/pedidos"); return receipt;
          });
        }}>Pagar {eth(item.price_wei)}</Button>
      </DialogActions>
    </Dialog>
  </section>;
}

export function LiveCart() {
  const { user, cart, setCart } = useChain();
  const mutation = useMutation();
  const router = useRouter();
  if (!user) return <SignInPrompt title="Carrinho" description="Entre para acompanhar o carrinho da sua conta." next="/carrinho" />;
  const total = cart.reduce((sum, item) => sum + BigInt(item.price_wei), BigInt(0));
  return <section className="container interior chain-section">
    <PageHeading title="Carrinho" description="Cada item gera um pedido e um registro individual na blockchain." />
    {cart.length ? <div className="surface chain-panel chain-section">
      <ul className="listing-list">{cart.map((item) => <li key={item.id}>
        <Link href={"/produtos/" + item.id}><strong>{item.title}</strong><p>{eth(item.price_wei)}</p></Link>
        <Button disabled={mutation.busy} onClick={() => setCart(cart.filter((entry) => entry.id !== item.id))}>Remover</Button>
      </li>)}</ul>
      <strong>Total {eth(total.toString())} + taxa de rede</strong>
      <MutationResult {...mutation} />
      <div><Button disabled={mutation.busy} variant="contained" onClick={() => void mutation.run(async () => {
        const receipt = await walletAction(user, "buy", { items: cart.map(({ listing_id, price_wei }) => ({ listing_id, price_wei })) });
        setCart([]); router.push("/pedidos"); return receipt;
      })}>Pagar carrinho</Button></div>
    </div> : <EmptyState title="Carrinho vazio" text="Explore os anúncios disponíveis para escolher um item." />}
  </section>;
}

export function LiveListingForm() {
  const { user } = useChain();
  const router = useRouter();
  const mutation = useMutation();
  const [draftId, setDraftId] = useState<string>();
  if (!user) return <SignInPrompt title="Novo anúncio" description="Entre para publicar com sua carteira." next="/anunciar" />;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const fields = new FormData(event.currentTarget);
    void mutation.run(async () => {
      const draft = draftId ?? (await api<LiveListing>("listings", { method: "POST", data: {
        title: fields.get("title"), description: fields.get("description"), category: fields.get("category"),
        condition: fields.get("condition"), city: fields.get("city"), price_wei: toWei(String(fields.get("price"))),
      } })).id;
      setDraftId(draft);
      const file = fields.get("photo");
      if (file instanceof File && file.size) {
        const photo = new FormData(); photo.append("photo", file);
        await api("listings/" + draft + "/photo", { method: "POST", data: photo });
      }
      const receipt = await walletAction(user, "publish", { draft_id: draft });
      router.replace("/produtos/" + draft);
      return receipt;
    });
  }
  return <section className="container interior narrow">
    <PageHeading title="Publicar anúncio" description="A publicação registra o preço e a carteira do vendedor no contrato." />
    <form className="surface listing-form form-stack" onSubmit={submit}>
      <TextField name="title" label="Título" required disabled={Boolean(draftId)} />
      <TextField name="description" label="Descrição" multiline minRows={3} required disabled={Boolean(draftId)} />
      <TextField name="category" label="Categoria" select defaultValue="Eletrônicos" disabled={Boolean(draftId)}>
        {categories.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
      </TextField>
      <TextField name="condition" label="Condição" select defaultValue="Usado" disabled={Boolean(draftId)}>
        {conditions.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
      </TextField>
      <TextField name="city" label="Cidade" required disabled={Boolean(draftId)} />
      <TextField name="price" label="Preço em ETH" placeholder="0,085" required disabled={Boolean(draftId)}
        slotProps={{ htmlInput: { inputMode: "decimal" } }} />
      <label>Foto do produto <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" /></label>
      <MutationResult {...mutation} />
      <Button type="submit" variant="contained" disabled={mutation.busy}>{draftId ? "Tentar publicação novamente" : "Publicar na blockchain"}</Button>
      {draftId && <Button component={Link} href="/conta">Consultar carteira e rascunho</Button>}
    </form>
  </section>;
}

export function LiveListingEdit({ id }: { id: string }) {
  const { user } = useChain();
  const router = useRouter();
  const result = useResource<LiveListing>(user ? "listings/" + id : null);
  const mutation = useMutation();
  if (!user) return <SignInPrompt title="Editar anúncio" description="Entre com a conta do vendedor." next={"/anunciar/" + id} />;
  if (result.loading) return <Loading />;
  const item = result.data;
  if (!item || item.seller !== user.wallet_address || item.status !== "available") {
    return <section className="container interior"><Alert severity="error">{result.error ?? "Anúncio indisponível para edição."}</Alert></section>;
  }
  return <section className="container interior narrow">
    <PageHeading title="Editar anúncio" back={"/produtos/" + id} />
    <form className="surface listing-form form-stack" onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      void mutation.run(async () => {
        await api("listings/" + id, { method: "PATCH", data: {
          title: fields.get("title"), description: fields.get("description"), city: fields.get("city"),
        } });
      });
    }}>
      <TextField name="title" label="Título" required defaultValue={item.title} />
      <TextField name="description" label="Descrição" multiline required defaultValue={item.description} />
      <TextField name="city" label="Cidade" required defaultValue={item.city} />
      <Button type="submit" disabled={mutation.busy}>Salvar dados</Button>
    </form>
    <form className="surface listing-form form-stack" onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      void mutation.run(() => walletAction(user, "update", { draft_id: id, price_wei: toWei(String(fields.get("price"))) }));
    }}>
      <TextField name="price" label="Preço em ETH" required defaultValue={eth(item.price_wei).replace(" ETH", "")} />
      <Button type="submit" variant="contained" disabled={mutation.busy}>Atualizar preço na blockchain</Button>
      <Button color="error" disabled={mutation.busy} onClick={() => {
        if (window.confirm("Cancelar este anúncio na blockchain?")) void mutation.run(async () => {
          const receipt = await walletAction(user, "cancel", { draft_id: id }); router.replace("/conta"); return receipt;
        });
      }}>Cancelar anúncio</Button>
      <MutationResult {...mutation} />
    </form>
  </section>;
}

function OrderCard({ order, children }: { order: LiveOrder; children?: ReactNode }) {
  return <article className="surface chain-panel chain-section">
    <div className="section-line"><h2>Pedido #{order.id}</h2><Chip label={orderStates[order.status] ?? order.status} /></div>
    <p>Anúncio #{order.listing_id} · <strong>{eth(order.price_wei)}</strong></p>
    <div><p>Depósito</p><TxHash value={order.creation_tx} /></div>
    {order.settlement_tx && <div><p>Liberação do saldo</p><TxHash value={order.settlement_tx} /></div>}
    {children}
  </article>;
}

export function LiveOrders() {
  const { user, chain } = useChain();
  const mutation = useMutation();
  const [selected, setSelected] = useState<{ order: LiveOrder; kind: "confirm" | "refund" | "dispute" | "resolve"; refund?: boolean }>();
  const [content, setContent] = useState("");
  const [record, setRecord] = useState<{ order: string; detail: string }>();
  const [prepared, setPrepared] = useState<{ order: string; content: string; id: string }>();
  const orders = useResource<PageData<LiveOrder>>(user?.wallet_address ? "orders" : null);
  const arbiter = Boolean(user?.wallet_address && user.wallet_address === chain?.indexed_arbiter);
  const disputes = useResource<PageData<LiveOrder>>(arbiter ? "arbitration/disputes" : null);
  if (!user) return <SignInPrompt title="Pedidos" description="Entre para acompanhar compras e vendas da sua carteira." next="/pedidos" />;
  const actionLabels = { confirm: "Confirmar recebimento", refund: "Reembolsar comprador", dispute: "Abrir disputa", resolve: "Resolver disputa" };
  const rows = orders.data?.items ?? [];
  return <section className="container interior chain-section">
    <PageHeading title="Pedidos" description="Acompanhe pagamentos em custódia, liberações e reembolsos." />
    <Button component={Link} href="/conta">Ver carteira e saques</Button>
    {orders.loading && <Loading />}
    {orders.error && <Alert severity="error">{orders.error}</Alert>}
    {orders.data && !rows.length && <EmptyState title="Nenhum pedido" text="Seus pedidos aparecem após a confirmação da compra na blockchain." />}
    {rows.map((item) => <OrderCard key={item.id} order={item}>
      <p>{item.buyer === user.wallet_address ? "Compra da sua carteira" : "Venda da sua carteira"}</p>
      {item.status === "custody" && <div className="action-row">
        {item.buyer === user.wallet_address && <Button variant="contained" onClick={() => setSelected({ order: item, kind: "confirm" })}>Confirmar recebimento</Button>}
        {item.seller === user.wallet_address && <Button onClick={() => setSelected({ order: item, kind: "refund" })}>Reembolsar comprador</Button>}
        <Button onClick={() => { setContent(""); setSelected({ order: item, kind: "dispute" }); }}>Abrir disputa</Button>
      </div>}
    </OrderCard>)}
    {arbiter && <section className="chain-section">
      <h2>Disputas para arbitrar</h2>
      {disputes.error && <Alert severity="error">{disputes.error}</Alert>}
      {disputes.data?.items.map((item) => <OrderCard key={item.id} order={item}>
        <div className="action-row">
          <Button onClick={() => void mutation.run(async () => {
            const evidence = await api<{ record: { content: string } | null }>("orders/" + item.id + "/evidence");
            setRecord({ order: item.id, detail: evidence.record?.content ?? "Sem evidência correspondente ao hash." });
          })}>Ler evidência</Button>
          <Button onClick={() => setSelected({ order: item, kind: "resolve", refund: true })}>Decidir pelo reembolso</Button>
          <Button onClick={() => setSelected({ order: item, kind: "resolve", refund: false })}>Liberar para o vendedor</Button>
        </div>
        {record?.order === item.id && <p>{record.detail}</p>}
      </OrderCard>)}
    </section>}
    {!selected && <MutationResult {...mutation} />}
    <Dialog open={Boolean(selected)} onClose={() => { if (!mutation.busy) setSelected(undefined); }} fullWidth maxWidth="sm">
      {selected && <>
        <DialogTitle>{actionLabels[selected.kind]}</DialogTitle>
        <DialogContent className="chain-section">
          <p>Pedido #{selected.order.id} · {eth(selected.order.price_wei)}</p>
          {selected.kind === "resolve" && <p>{selected.refund ? "O comprador recebe o crédito." : "O vendedor recebe o crédito."}</p>}
          {selected.kind === "dispute" && <TextField label="Evidência para o árbitro" multiline minRows={4} fullWidth
            value={content} onChange={(event) => setContent(event.target.value)} />}
          <MutationResult {...mutation} />
        </DialogContent>
        <DialogActions>
          <Button disabled={mutation.busy} onClick={() => setSelected(undefined)}>Voltar</Button>
          <Button variant="contained" disabled={mutation.busy || (selected.kind === "dispute" && !content.trim())} onClick={() => {
            void mutation.run(async () => {
              const order = selected.order.id;
              const args: { order_id: string; evidence_id?: string; refund?: boolean } = { order_id: order };
              if (selected.kind === "resolve") args.refund = selected.refund;
              if (selected.kind === "dispute") {
                const existing = prepared?.order === order && prepared.content === content ? prepared.id : undefined;
                const id = existing ?? (await api<{ id: string }>("orders/" + order + "/evidence", { method: "POST", data: { content } })).id;
                setPrepared({ order, content, id }); args.evidence_id = id;
              }
              const receipt = await walletAction(user, selected.kind, args);
              setSelected(undefined); return receipt;
            });
          }}>Confirmar transação</Button>
        </DialogActions>
      </>}
    </Dialog>
  </section>;
}
