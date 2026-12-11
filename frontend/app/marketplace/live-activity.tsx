"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, Button, Chip, TextField } from "@mui/material";
import { eth, MARKET_REFRESH_INTERVAL, useChain, useResource, type ChainEntry, type ChainLog, type Receipt } from "./live-api";
import { EmptyState, Loading, PageHeading } from "./ui";

const eventNames: Record<string, string> = {
  FaucetFunded: "Fundos de teste", ListingCreated: "Anúncio publicado", ListingUpdated: "Preço atualizado",
  ListingCancelled: "Anúncio cancelado", OrderCreated: "Pagamento em custódia", DisputeOpened: "Disputa aberta",
  OrderSettled: "Valor liberado", DisputeResolved: "Disputa resolvida", Withdrawn: "Saque",
  OwnershipTransferred: "Árbitro definido",
};

const amountLabels: Record<string, string> = {
  FaucetFunded: "Valor enviado à carteira",
  ListingCreated: "Preço anunciado",
  ListingUpdated: "Novo preço",
  OrderCreated: "Valor depositado no contrato",
  OrderSettled: "Crédito disponível para saque",
  Withdrawn: "Valor transferido à carteira",
};

const walletCategories = {
  all: "Tudo", funds: "Fundos", purchases: "Compras", sales: "Vendas",
  credits: "Créditos", withdrawals: "Saques", other: "Outros",
};
type WalletCategory = keyof typeof walletCategories;

function walletCategory(entry: ChainEntry, wallet: string): WalletCategory {
  switch (entry.kind) {
    case "FaucetFunded": return "funds";
    case "OrderCreated": return entry.data.buyer === wallet ? "purchases" : "sales";
    case "OrderSettled": return entry.data.beneficiary === wallet ? "credits" : "other";
    case "Withdrawn": return "withdrawals";
    default: return "other";
  }
}

const walletEffects: Partial<Record<WalletCategory, string>> = {
  funds: "Entrada no saldo livre", purchases: "Saída para custódia", sales: "Pagamento em custódia",
  credits: "Crédito disponível para saque", withdrawals: "Saque do crédito",
};

const payloadLabels: Record<string, string> = {
  buyer: "Comprador", seller: "Vendedor", sender: "Origem", recipient: "Destino", beneficiary: "Beneficiário",
  listingId: "Anúncio", orderId: "Pedido", amount: "Valor em wei", price: "Preço em wei", status: "Estado on-chain",
  participant: "Participante", evidenceHash: "Hash da evidência", administrator: "Árbitro",
};

export function eventTitle(entry: ChainEntry, wallet?: string) {
  if (entry.kind === "OrderCreated" && wallet) {
    return entry.data.buyer === wallet ? "Compra em custódia" : "Venda em custódia";
  }
  if (entry.kind === "OrderSettled") return entry.data.status === "4" ? "Reembolso liberado" : "Crédito do vendedor liberado";
  return eventNames[entry.kind] ?? entry.kind;
}

export function TxHash({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return <span className="tx-hash">
    <code>{value}</code>
    <Button size="small" onClick={() => { void navigator.clipboard.writeText(value).then(() => setCopied(true)).catch(() => setCopied(false)); }}>
      {copied ? "Copiado" : "Copiar"}
    </Button>
  </span>;
}

export function MutationResult({ busy, error, receipt }: { busy: boolean; error: string; receipt?: Receipt }) {
  if (busy) return <p role="status">Aguardando confirmação da blockchain…</p>;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (receipt) return <Alert severity="success">Confirmada no bloco {receipt.block_number}<TxHash value={receipt.tx_hash} /></Alert>;
  return null;
}

export function Stats({ items }: { items: { label: string; value: string }[] }) {
  return <dl className="chain-stats">
    {items.map(({ label, value }) => <div className="surface chain-stat" key={label}>
      <dt>{label}</dt><dd title={eth(value)}>{eth(value, 8)}</dd>
    </div>)}
  </dl>;
}

export function EventList({ events, wallet, loading, unavailable }: {
  events: ChainEntry[]; wallet?: string; loading?: boolean; unavailable?: boolean;
}) {
  const [filter, setFilter] = useState("");
  const [category, setCategory] = useState<WalletCategory>("all");
  const normalized = filter.trim().toLowerCase();
  const filtered = events.filter((entry) => {
    if (wallet && category !== "all" && category !== walletCategory(entry, wallet)) return false;
    return [eventTitle(entry, wallet), entry.tx_hash, String(entry.block_number), ...Object.values(entry.data).map(String)]
      .some((value) => value.toLowerCase().includes(normalized));
  });
  if (loading || unavailable) return null;
  if (!events.length) return <EmptyState title="Nenhuma movimentação registrada" text="As transações confirmadas aparecerão aqui." />;
  return <div className="chain-section">
    {wallet && <div className="action-row" role="group" aria-label="Tipo de movimentação">
      {(Object.keys(walletCategories) as WalletCategory[]).map((option) => <Chip key={option}
        label={walletCategories[option]} onClick={() => setCategory(option)} aria-pressed={category === option}
        color={category === option ? "primary" : "default"} variant={category === option ? "filled" : "outlined"} />)}
    </div>}
    <TextField label="Filtrar por evento, endereço ou hash" value={filter} onChange={(event) => setFilter(event.target.value)} fullWidth />
    {filtered.length ? <ul className="chain-events">
      {filtered.map((entry) => {
        const amount = entry.data.amount ?? entry.data.price;
        const effect = wallet ? walletEffects[walletCategory(entry, wallet)] : undefined;
        return <li className="surface chain-event" key={entry.tx_hash + ":" + entry.log_index}>
          <div className="chain-event-heading">
            <div><strong>{eventTitle(entry, wallet)}</strong>
              <p>Bloco {entry.block_number}{entry.data.orderId ? " · Pedido #" + entry.data.orderId : ""}</p>
              {effect && <p>{effect}</p>}
            </div>
            {typeof amount === "string" && <p className="chain-event-amount">
              {amountLabels[entry.kind] ?? "Valor"} <strong>{eth(amount)}</strong>
            </p>}
          </div>
          <TxHash value={entry.tx_hash} />
          <details>
            <summary>Dados da transação</summary>
            <dl className="chain-payload">{Object.entries(entry.data).map(([field, value]) => <div key={field}>
              <dt>{payloadLabels[field] ?? field}</dt><dd>{String(value)}</dd>
            </div>)}</dl>
          </details>
        </li>;
      })}
    </ul> : <p role="status">Nenhum evento corresponde ao filtro.</p>}
  </div>;
}

export function ChainLogs() {
  const { chain, ready, live, refresh, setDemo } = useChain();
  const simulated = Boolean(chain?.managed_wallets && !live);
  const showChain = Boolean(chain?.contract_address && !simulated);
  const { data, error, loading } = useResource<ChainLog>(showChain ? "chain/logs" : null, MARKET_REFRESH_INTERVAL);
  if (!ready) return <Loading />;
  return <section className="container interior chain-section">
    <PageHeading title="Logs da blockchain" description="Custódia, créditos e transações confirmadas no Block Trade." />
    {simulated ? <Alert severity="info" action={chain?.contract_address &&
      <Button onClick={() => setDemo(false)}>Voltar ao mercado Hardhat</Button>}>
      As compras da demonstração simulada ficam neste navegador. Os logs registram as compras feitas no Hardhat.
    </Alert> : !showChain && <Alert severity="info">Conecte o contrato do Hardhat para consultar as movimentações na blockchain.</Alert>}
    {showChain && <div className="action-row">
      <Button onClick={refresh} variant="outlined">Atualizar logs</Button>
      <Button component={Link} href="/conta">Minha carteira</Button>
    </div>}
    {loading && <Loading />}
    {error && <Alert severity="error">{error}</Alert>}
    {data && <>
      <div className="surface chain-panel">
        <strong>Contrato BlockTradeMarketplace</strong>
        <p>Rede {data.chain_id} · Bloco indexado {data.block_number}</p>
        <TxHash value={data.contract_address} />
      </div>
      <Stats items={[
        { label: "Em custódia", value: data.escrowed_wei }, { label: "Disponível para saque", value: data.claimable_wei },
        { label: "Saldo do contrato", value: data.balance_wei },
      ]} />
      <p>Na compra, o ETH fica em custódia no contrato. A liberação gera crédito, e o saque envia o ETH à carteira.</p>
      <h2>Últimos eventos</h2>
      <EventList events={data.events} />
    </>}
  </section>;
}
