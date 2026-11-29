"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Tab, Tabs } from "@mui/material";
import LockOutlined from "@mui/icons-material/LockOutlined";
import { formatEth, orderLabels, type Order } from "./data";
import { finishOrder, useMarket } from "./store";
import { ActionError, EmptyState, errorMessage, Loading, PageHeading, SignInPrompt } from "./ui";

type Resolution = { order: Order; status: "released" | "refunded" };

export function Orders() {
  const { market, person, ready } = useMarket();
  const [tab, setTab] = useState<"buys" | "sales">("buys");
  const [resolution, setResolution] = useState<Resolution | null>(null);
  const [error, setError] = useState("");

  if (!ready) return <Loading />;
  if (!person) return <SignInPrompt title="Pedidos" description="Entre para acompanhar compras e vendas com pagamento em custódia." next="/pedidos" />;

  const buying = tab === "buys";
  const orders = market.orders.filter((order) => (buying ? order.buyerId : order.sellerId) === person.id);
  const releasing = resolution?.status === "released";

  function resolve() {
    if (!resolution) return;
    try {
      finishOrder(resolution.order.id, resolution.status);
      setResolution(null);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return <section className="container interior orders-page">
    <PageHeading title="Pedidos" description="Acompanhe o pagamento em custódia, repasses e reembolsos da sua conta." />
    <Tabs value={tab} onChange={(_, value) => setTab(value)} aria-label="Tipo de pedido" className="order-tabs">
      <Tab label="Compras" value="buys" id="orders-buys" aria-controls="orders-panel" />
      <Tab label="Vendas" value="sales" id="orders-sales" aria-controls="orders-panel" />
    </Tabs>
    <div id="orders-panel" role="tabpanel" aria-labelledby={"orders-" + tab} className="orders-list">
      {orders.length ? orders.map((order) => {
        const otherId = buying ? order.sellerId : order.buyerId;
        const other = market.accounts.find((account) => account.id === otherId);
        const statusColor = order.status === "custody" ? "primary" : order.status === "released" ? "success" : "default";
        return <article key={order.id} className="surface order-card">
          <div className="order-top">
            <div><span className="order-date">{new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(order.createdAt))}</span>
              <h2><Link href={"/produtos/" + order.listingId}>{order.title}</Link></h2>
              {other && <p>{buying ? "Vendido por " : "Comprado por "}{other.name}</p>}</div>
            <div className="order-value"><Chip label={orderLabels[order.status]} color={statusColor} variant="outlined" size="small" />
              <strong>{formatEth(order.price)}</strong></div>
          </div>
          {order.status === "custody" && <div className="order-action">
            <span><LockOutlined fontSize="small" /> {buying ? "Confirme depois de receber o item." : "O valor será liberado após a confirmação da entrega."}</span>
            <Button variant={buying ? "contained" : "outlined"} onClick={() => { setError(""); setResolution({ order, status: buying ? "released" : "refunded" }); }}>
              {buying ? "Confirmar recebimento" : "Reembolsar comprador"}
            </Button>
          </div>}
        </article>;
      }) : <EmptyState title={buying ? "Nenhuma compra ainda" : "Nenhuma venda ainda"} text={buying
        ? "Quando você comprar um item, acompanhe o pedido por aqui."
        : "Seus pedidos aparecem aqui depois que alguém compra um item seu."}>
        <Button component={Link} href={buying ? "/" : "/anunciar"} variant="contained">{buying ? "Explorar anúncios" : "Anunciar um item"}</Button>
      </EmptyState>}
    </div>
    <Dialog open={!!resolution} onClose={() => setResolution(null)} maxWidth="xs" fullWidth>
      <DialogTitle>{releasing ? "Confirmar recebimento?" : "Reembolsar esta compra?"}</DialogTitle>
      <DialogContent className="dialog-content">
        <p>{releasing ? "A confirmação libera o valor simulado ao vendedor e encerra o pedido."
          : "O valor simulado volta ao comprador e o anúncio fica disponível novamente."}</p>
        <ActionError message={error} />
      </DialogContent>
      <DialogActions><Button onClick={() => setResolution(null)}>Voltar</Button>
        <Button variant="contained" onClick={resolve}>{releasing ? "Liberar pagamento" : "Confirmar reembolso"}</Button></DialogActions>
    </Dialog>
  </section>;
}
