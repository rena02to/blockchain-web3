"use client";

import { useSyncExternalStore } from "react";
import { initialMarket, isAvailable, type Listing, type Market, type Person, type Order } from "./data";

const storageKey = "block-trade-market-v1";
const listeners = new Set<() => void>();
const serverSnapshot = { market: initialMarket, ready: false };
let snapshot = { market: initialMarket, ready: true };
let rawSnapshot: string | null | undefined;

function readSnapshot() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw === rawSnapshot) return snapshot;
    const saved: Market | null = raw ? JSON.parse(raw) : null;
    snapshot = { market: saved ?? initialMarket, ready: true };
    rawSnapshot = raw;
  } catch {
    // Keep in-memory data when browser storage is unavailable.
  }
  return snapshot;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const sync = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) listener();
  };
  window.addEventListener("storage", sync);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", sync);
  };
}

function commit(update: (market: Market) => Market) {
  const market = update(readSnapshot().market);
  try {
    const raw = JSON.stringify(market);
    localStorage.setItem(storageKey, raw);
    rawSnapshot = raw;
  } catch (error) {
    if (error instanceof DOMException && error.name === "QuotaExceededError") {
      throw new Error("O armazenamento do navegador está cheio. Use uma foto menor.");
    }
  }
  snapshot = { market, ready: true };
  listeners.forEach((listener) => listener());
}

function requirePerson(market: Market) {
  const person = market.accounts.find(({ id }) => id === market.session);
  if (!person) throw new Error("Entre para continuar.");
  return person;
}

export function useMarket() {
  const { market, ready } = useSyncExternalStore(subscribe, readSnapshot, () => serverSnapshot);
  return { market, ready, person: market.accounts.find(({ id }) => id === market.session) };
}

export function signIn(email: string) {
  commit((market) => {
    const person = market.accounts.find((account) => account.email === email.trim().toLowerCase());
    if (!person) throw new Error("Este e-mail ainda não tem uma conta nesta demonstração.");
    return { ...market, session: person.id };
  });
}

export function signOut() {
  commit((market) => ({ ...market, session: null }));
}

export function register(details: Pick<Person, "name" | "email" | "city">) {
  commit((market) => {
    const email = details.email.trim().toLowerCase();
    if (market.accounts.some((account) => account.email === email)) throw new Error("Este e-mail já está cadastrado.");
    const name = details.name.trim();
    const city = details.city.trim();
    if (name.length < 3 || city.length < 3) throw new Error("Digite seu nome e sua cidade.");
    const account = { id: crypto.randomUUID(), name, city, email, wallet: false };
    return { ...market, accounts: [...market.accounts, account], session: account.id };
  });
}

export function setWallet(wallet: boolean) {
  commit((market) => {
    const person = requirePerson(market);
    return { ...market, accounts: market.accounts.map((account) => account.id === person.id ? { ...account, wallet } : account) };
  });
}

export function toggleFavorite(id: string) {
  commit((market) => {
    const person = requirePerson(market);
    const saved = market.favorites[person.id] ?? [];
    const next = saved.includes(id) ? saved.filter((item) => item !== id) : [...saved, id];
    return { ...market, favorites: { ...market.favorites, [person.id]: next } };
  });
}

export function saveListing(details: Omit<Listing, "id" | "sellerId">, id?: string) {
  const listingId = id ?? crypto.randomUUID();
  commit((market) => {
    const person = requirePerson(market);
    if (id) {
      const previous = market.listings.find((listing) => listing.id === id);
      if (!previous || previous.sellerId !== person.id) throw new Error("Você só pode editar seus anúncios.");
      if (!isAvailable(id, market.orders)) throw new Error("Este anúncio já tem uma compra.");
    }
    if (details.title.trim().length < 3 || details.description.trim().length < 10 || details.city.trim().length < 3) {
      throw new Error("Confira o título, a descrição e a cidade do anúncio.");
    }
    if (!Number.isSafeInteger(details.price) || details.price <= 0) throw new Error("Informe um preço válido.");
    const listing = { ...details, id: listingId, sellerId: person.id };
    const listings = id
      ? market.listings.map((previous) => previous.id === id ? listing : previous)
      : [listing, ...market.listings];
    return { ...market, listings };
  });
  return listingId;
}

export function buyListing(id: string, displayedPrice: number) {
  commit((market) => {
    const buyer = requirePerson(market);
    const listing = market.listings.find((item) => item.id === id);
    if (!listing || !isAvailable(id, market.orders)) throw new Error("Este item já foi reservado ou vendido.");
    if (listing.sellerId === buyer.id) throw new Error("Você não pode comprar seu próprio anúncio.");
    if (!buyer.wallet) throw new Error("Conecte sua carteira de demonstração.");
    if (listing.price !== displayedPrice) throw new Error("O preço mudou. Confira o valor e tente novamente.");
    const order: Order = {
      id: crypto.randomUUID(), listingId: id, buyerId: buyer.id, sellerId: listing.sellerId,
      title: listing.title, price: listing.price, status: "custody", createdAt: new Date().toISOString(),
    };
    return { ...market, orders: [order, ...market.orders] };
  });
}

export function finishOrder(id: string, status: "released" | "refunded") {
  commit((market) => {
    const person = requirePerson(market);
    const order = market.orders.find((item) => item.id === id);
    if (!order || order.status !== "custody") throw new Error("Este pedido já foi encerrado ou não existe.");
    const allowed = status === "released" ? order.buyerId : order.sellerId;
    if (allowed !== person.id) throw new Error("Esta conta não pode executar essa ação.");
    return { ...market, orders: market.orders.map((item) => item.id === id ? { ...item, status } : item) };
  });
}
