"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Avatar, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import LocationOnOutlined from "@mui/icons-material/LocationOnOutlined";
import VerifiedUserOutlined from "@mui/icons-material/VerifiedUserOutlined";
import { CartButton } from "./cart-button";
import { formatEth, isAvailable } from "./data";
import { buyListing, setWallet, useMarket } from "./store";
import { accountUrl, ActionError, EmptyState, errorMessage, Loading, PageHeading, ProductPhoto } from "./ui";

export function ProductDetail({ id }: { id: string }) {
  const { market, person, ready } = useMarket();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const listing = market.listings.find((item) => item.id === id);
  if (!listing && !ready) return <Loading />;
  if (!listing) return <section className="container interior">
    <EmptyState title="Anúncio não encontrado" text="Explore o catálogo para encontrar outros itens.">
      <Button component={Link} href="/" variant="contained">Ir para o catálogo</Button>
    </EmptyState>
  </section>;

  const { title, price } = listing;
  const seller = market.accounts.find((account) => account.id === listing.sellerId);
  const available = isAvailable(id, market.orders);
  const owner = person?.id === listing.sellerId;
  const currentPath = "/produtos/" + id;

  function confirmPurchase() {
    try {
      buyListing(id, price);
      router.push("/pedidos");
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return <section className="container interior">
    <PageHeading title={title} />
    <div className="detail-grid">
      <div className="detail-media"><ProductPhoto listing={listing} /></div>
      <div className="detail-side">
        <div className="surface purchase-panel">
          <div className="detail-tags"><Chip label={listing.condition} size="small" /><span>{listing.category}</span></div>
          <strong className="detail-price">{formatEth(price)}</strong>
          <span className="location"><LocationOnOutlined fontSize="small" /> {listing.city}</span>
          <div className="escrow-note"><VerifiedUserOutlined /><div><strong>Pagamento em custódia</strong>
            <p>O valor simulado fica reservado até o comprador confirmar o recebimento.</p></div></div>
          {!available ? <Alert severity="info">Este item está reservado ou já foi vendido.</Alert>
            : owner ? <Button component={Link} href={"/anunciar/" + id} fullWidth variant="outlined">Editar meu anúncio</Button>
            : !person ? <Button component={Link} href={accountUrl("/entrar", currentPath)} variant="contained" fullWidth>Entrar para comprar</Button>
            : !person.wallet ? <Button variant="contained" fullWidth startIcon={<AccountBalanceWalletOutlined />} onClick={() => setWallet(true)}>Conectar carteira de demonstração</Button>
            : <Button variant="contained" fullWidth onClick={() => { setError(""); setOpen(true); }}>Comprar com escrow</Button>}
          {available && !owner && <CartButton id={id} inCart={market.cart.includes(id)} />}
        </div>
        {seller && <div className="surface seller-panel">
          <Avatar className="person-avatar">{seller.name.charAt(0)}</Avatar>
          <div><span className="product-category">Anunciado por</span><strong>{seller.name}</strong></div>
        </div>}
      </div>
      <div className="surface description-panel"><h2>Sobre o produto</h2><p>{listing.description}</p></div>
    </div>
    <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="xs">
      <DialogTitle>Confirmar compra simulada</DialogTitle>
      <DialogContent className="dialog-content">
        <p>{title}</p><strong className="card-price">{formatEth(price)}</strong>
        <p>O valor fica em custódia até você confirmar o recebimento.</p>
        <ActionError message={error} />
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setOpen(false)}>Voltar</Button>
        <Button variant="contained" onClick={confirmPurchase}>Simular pagamento</Button>
      </DialogActions>
    </Dialog>
  </section>;
}
