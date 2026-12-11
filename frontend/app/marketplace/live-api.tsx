"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type LiveUser = { id: number; name: string; email: string; wallet_address: string | null; managed_wallet: boolean };
export type Session = { user: LiveUser | null };
export type ChainInfo = { managed_wallets: boolean; contract_address: string | null; indexed_arbiter: string | null };
export type PageData<T> = { items: T[]; next_page: number | null };
export type LiveListing = {
  id: string; listing_id: string | null; seller: string; title: string; description: string; category: string;
  condition: string; city: string; photo_url: string | null; price_wei: string; status: string;
};
export const MARKET_REFRESH_INTERVAL = 5_000;
export const hardhatOnly = process.env.NEXT_PUBLIC_BLOCK_TRADE_HARDHAT_ONLY === "1";
export const listingStates: Record<string, string> = {
  available: "Disponível", reserved: "Em custódia", sold: "Vendido", cancelled: "Cancelado",
  pending: "Publicação pendente", draft: "Rascunho",
};
export type LiveOrder = {
  id: string; listing_id: string; buyer: string; seller: string; price_wei: string; status: string;
  creation_tx: string; settlement_tx: string | null; evidence_hash: string | null;
};
export type ChainEntry = { kind: string; tx_hash: string; block_number: number; log_index: number; data: Record<string, string | boolean> };
export type Activity = {
  address: string; chain_id: number; block_number: number; balance_wei: string; claimable_wei: string;
  custody_purchases_wei: string; custody_sales_wei: string; events: ChainEntry[];
};
export type ChainLog = {
  contract_address: string; chain_id: number; block_number: number; balance_wei: string; escrowed_wei: string;
  claimable_wei: string; events: ChainEntry[];
};
export type Receipt = { tx_hash: string; block_number: number };
type Item = { id: string; title: string; listing_id: string; price_wei: string };

export class ApiFailure extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function csrfToken() {
  return document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1];
}

export async function api<T>(path: string, options: { method?: string; data?: object; signal?: AbortSignal } = {}): Promise<T> {
  const { method = "GET", data, signal } = options;
  if (method !== "GET" && !csrfToken()) await api<Session>("auth/session");
  const headers: Record<string, string> = {};
  const token = csrfToken();
  if (method !== "GET" && token) headers["X-CSRFToken"] = token;
  if (data && !(data instanceof FormData)) headers["Content-Type"] = "application/json";
  const response = await fetch("/api/v1/" + path, {
    method, headers, body: data instanceof FormData ? data : data ? JSON.stringify(data) : undefined,
    cache: "no-store", signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new ApiFailure(response.status, result?.error || "Não foi possível consultar o servidor.");
  return result as T;
}

const MODE_KEY = "block-trade-ui-mode";
const CART_KEY = "block-trade-chain-cart";

type ChainContextValue = {
  chain: ChainInfo | null; ready: boolean; live: boolean; user: LiveUser | null;
  setUser: (user: LiveUser | null) => void; setDemo: (demo: boolean) => void;
  revision: number; refresh: () => void; cart: Item[]; setCart: (items: Item[]) => void;
};
const ChainContext = createContext<ChainContextValue | null>(null);

export function ChainProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<{ chain: ChainInfo | null }>();
  const [user, setUser] = useState<LiveUser | null>(null);
  const [demo, setDemoState] = useState(false);
  const [revision, setRevision] = useState(0);
  const [carts, setCarts] = useState<Record<number, Item[]>>({});
  useEffect(() => {
    const controller = new AbortController();
    const opts = { signal: controller.signal };
    void Promise.allSettled([api<ChainInfo>("chain", opts), api<Session>("auth/session", opts)]).then(([chain, session]) => {
      if (controller.signal.aborted) return;
      setDemoState(!hardhatOnly && sessionStorage.getItem(MODE_KEY) === "demo");
      try { setCarts(JSON.parse(sessionStorage.getItem(CART_KEY) ?? "{}")); } catch { setCarts({}); }
      setConnection({ chain: chain.status === "fulfilled" ? chain.value : null });
      if (session.status === "fulfilled") setUser(session.value.user);
    });
    return () => controller.abort();
  }, []);
  return <ChainContext.Provider value={{
    chain: connection?.chain ?? null, ready: Boolean(connection), live: Boolean(connection?.chain?.managed_wallets && !demo),
    user, setUser, setDemo(value) {
      sessionStorage.setItem(MODE_KEY, value ? "demo" : "live");
      setDemoState(value);
    },
    revision, refresh: () => setRevision((previous) => previous + 1),
    cart: user ? carts[user.id] ?? [] : [],
    setCart: (items) => {
      if (!user) return;
      const next = { ...carts, [user.id]: items };
      sessionStorage.setItem(CART_KEY, JSON.stringify(next));
      setCarts(next);
    },
  }}>{children}</ChainContext.Provider>;
}

export function useChain() {
  const value = useContext(ChainContext);
  if (!value) throw new Error("ChainProvider ausente.");
  return value;
}

export function useResource<T>(path: string | null, refreshInterval?: number) {
  const { revision } = useChain();
  const key = path ? path + "|" + revision : "";
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let timer: number | undefined;
    const load = async () => {
      try {
        const data = await api<T>(path, { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ key, data });
      } catch (error) {
        if (!controller.signal.aborted) {
          const message = error instanceof Error ? error.message : "Não foi possível consultar o servidor.";
          setResult({ key, error: message });
        }
      }
      if (refreshInterval && !controller.signal.aborted) timer = window.setTimeout(load, refreshInterval);
    };
    void load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [path, key, refreshInterval]);
  return { data: result?.key === key ? result.data : undefined, error: result?.key === key ? result.error : undefined,
    loading: Boolean(path && result?.key !== key) };
}

export function useMutation() {
  const { refresh } = useChain();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt>();
  async function run(work: () => Promise<Receipt | void>) {
    setBusy(true);
    setError("");
    setReceipt(undefined);
    try {
      const result = await work();
      if (result) setReceipt(result);
      refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível concluir a operação.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, receipt, run };
}

export async function walletAction(user: LiveUser, kind: string, args: object = {}) {
  const key = ["block-trade-action", user.id, kind, JSON.stringify(args)].join(":");
  const id = sessionStorage.getItem(key) ?? crypto.randomUUID();
  sessionStorage.setItem(key, id);
  try {
    const result = await api<Receipt>("wallet/actions", {
      method: "POST", data: { request_id: id, kind, arguments: args },
    });
    sessionStorage.removeItem(key);
    return result;
  } catch (error) {
    if (error instanceof ApiFailure && error.status < 500) sessionStorage.removeItem(key);
    throw error;
  }
}

export function eth(wei: string, precision = 18) {
  const digits = wei.padStart(19, "0");
  const fraction = digits.slice(-18).replace(/0+$/, "");
  const display = fraction.length > precision ? fraction.slice(0, precision) + "…" : fraction;
  return digits.slice(0, -18) + (display ? "," + display : "") + " ETH";
}

export function toWei(input: string) {
  const value = input.trim().replace(",", ".");
  if (!/^\d{1,12}(?:\.\d{1,18})?$/.test(value)) throw new Error("Informe um preço em ETH com até 18 casas decimais.");
  const [whole, fraction = ""] = value.split(".");
  const valueWei = BigInt(whole + fraction.padEnd(18, "0"));
  if (valueWei === BigInt(0)) throw new Error("O preço deve ser maior que zero.");
  return valueWei.toString();
}
