"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { formatEth, isAvailable } from "./data";
import { buyCart, removeFromCart, setWallet, useMarket, type PurchaseItem } from "./store";
import { accountUrl, ActionError, EmptyState, errorMessage, Loading, PageHeading, ProductPhoto } from "./ui";

export function Cart() {
  const { market, person, ready } = useMarket();
  const router = useRouter();
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<PurchaseItem[] | null>(null);
  if (!ready) return <Loading />;

  const items = market.cart.map((id) => {
    const listing = market.listings.find((item) => item.id === id);
    const issue = !listing || !isAvailable(id, market.orders) ? "Item indisponível."
      : listing.sellerId === person?.id ? "Este anúncio é seu." : "";
    return { id, listing, issue };
  });
  const purchasable = items.flatMap(({ listing, issue }) => listing && !issue ? [{ id: listing.id, price: listing.price }] : []);
  const total = purchasable.reduce((sum, item) => sum + item.price, 0);

  function perform(action: () => void) {
    setError("");
    try {
      action();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  function confirmPurchase() {
    if (!confirmation) return;
    setConfirmation(null);
    perform(() => {
      buyCart(confirmation);
      router.push("/pedidos");
    });
  }

  return <section className="container interior cart-page">
    <PageHeading title="Carrinho" />
    {items.length === 0 ? <EmptyState title="Seu carrinho está vazio" text="Explore o catálogo e adicione os itens que quer comprar.">
      <Button component={Link} href="/#catalogo" variant="contained">Explorar anúncios</Button>
    </EmptyState> : <div className="cart-layout">
      <ul className="cart-items" aria-label="Itens do carrinho">
        {items.map(({ id, listing, issue }) => <li key={id} className="surface cart-item">
          {listing && <ProductPhoto listing={listing} />}
          <div className="cart-item-copy">
            <h2>{listing ? <Link href={`/produtos/${id}`}>{listing.title}</Link> : "Anúncio indisponível"}</h2>
            {listing && !issue ? <strong className="card-price">{formatEth(listing.price)}</strong> : <p>{issue}</p>}
          </div>
          <Button size="small" aria-label={listing ? `Remover ${listing.title} do carrinho` : "Remover anúncio indisponível"}
            onClick={() => perform(() => removeFromCart(id))}>Remover</Button>
        </li>)}
      </ul>
      <aside className="surface cart-summary" aria-labelledby="cart-summary-title">
        <h2 id="cart-summary-title">Resumo da compra</h2>
        <div className="cart-total"><span>Total ({purchasable.length} {purchasable.length === 1 ? "item" : "itens"})</span><strong>{formatEth(total)}</strong></div>
        {purchasable.length < items.length ? <p>Remova os itens indisponíveis para finalizar a compra.</p>
          : !person ? <Button component={Link} href={accountUrl("/entrar", "/carrinho")} variant="contained">Entrar para finalizar</Button>
          : !person.wallet ? <Button variant="outlined" onClick={() => perform(() => setWallet(true))}>Conectar carteira de demonstração</Button>
          : <Button variant="contained" onClick={() => { setError(""); setConfirmation(purchasable); }}>Finalizar compra</Button>}
        <ActionError message={error} />
      </aside>
    </div>}
    <Dialog open={confirmation !== null} onClose={() => setConfirmation(null)} fullWidth maxWidth="xs">
      <DialogTitle>Confirmar compra simulada</DialogTitle>
      <DialogContent className="dialog-content">
        <strong className="card-price">{formatEth(confirmation?.reduce((sum, item) => sum + item.price, 0) ?? 0)}</strong>
        <p>Cada item gera um pedido. O valor de cada compra fica em custódia até você confirmar o recebimento.</p>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setConfirmation(null)}>Voltar</Button>
        <Button variant="contained" onClick={confirmPurchase}>Simular pagamento</Button>
      </DialogActions>
    </Dialog>
  </section>;
}
