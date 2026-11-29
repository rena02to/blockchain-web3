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
    const saved: (Omit<Market, "cart"> & Partial<Pick<Market, "cart">>) | null = raw ? JSON.parse(raw) : null;
    snapshot = { market: saved ? { ...saved, cart: saved.cart ?? [] } : initialMarket, ready: true };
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

export const demoPassword = "BlockTrade123!";

async function passwordHash(value: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(value), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 210_000, hash: "SHA-256" }, key, 256);
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function signIn(email: string, password: string) {
  const person = readSnapshot().market.accounts.find((account) => account.email === email.trim().toLowerCase());
  if (!person) throw new Error("E-mail ou senha incorretos.");
  const demo = initialMarket.accounts.some((account) => account.id === person.id && account.email === person.email);
  if (!person.password && !demo) throw new Error("Esta conta foi criada sem senha. Cadastre-a novamente com o mesmo e-mail para definir uma senha.");
  const credentials = person.password;
  const valid = credentials ? await passwordHash(password, credentials.salt) === credentials.hash : password === demoPassword;
  if (!valid) throw new Error("E-mail ou senha incorretos.");
  commit((market) => {
    const current = market.accounts.find((account) => account.id === person.id);
    if (!current || current.password?.hash !== credentials?.hash || current.password?.salt !== credentials?.salt) {
      throw new Error("A conta mudou. Tente entrar novamente.");
    }
    return { ...market, session: person.id };
  });
}

export function signOut() {
  commit((market) => ({ ...market, session: null }));
}

export async function register(details: Pick<Person, "name" | "email" | "city"> & { password: string; confirmation: string }) {
  if (details.password.length < 8 || details.password.length > 128) throw new Error("Use uma senha de 8 a 128 caracteres.");
  if (details.password !== details.confirmation) throw new Error("As senhas não coincidem.");
  const salt = crypto.randomUUID();
  const password = { salt, hash: await passwordHash(details.password, salt) };
  commit((market) => {
    const email = details.email.trim().toLowerCase();
    const existing = market.accounts.find((account) => account.email === email);
    if (existing?.password || initialMarket.accounts.some((account) => account.email === email)) throw new Error("Este e-mail já está cadastrado.");
    const name = details.name.trim();
    const city = details.city.trim();
    if (name.length < 3 || city.length < 3) throw new Error("Digite seu nome e sua cidade.");
    const account = { id: crypto.randomUUID(), wallet: false, ...existing, name, city, email, password };
    const accounts = existing ? market.accounts.map((item) => item.id === existing.id ? account : item) : [...market.accounts, account];
    return { ...market, accounts, session: account.id };
  });
}

export function setWallet(wallet: boolean) {
  commit((market) => {
    const person = requirePerson(market);
    return { ...market, accounts: market.accounts.map((account) => account.id === person.id ? { ...account, wallet } : account) };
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

export function addToCart(id: string) {
  commit((market) => {
    const listing = market.listings.find((item) => item.id === id);
    if (!listing || !isAvailable(id, market.orders)) throw new Error("Este item já foi reservado ou vendido.");
    if (listing.sellerId === market.session) throw new Error("Você não pode comprar seu próprio anúncio.");
    return market.cart.includes(id) ? market : { ...market, cart: [...market.cart, id] };
  });
}

export function removeFromCart(id: string) {
  commit((market) => ({ ...market, cart: market.cart.filter((item) => item !== id) }));
}

export type PurchaseItem = Pick<Listing, "id" | "price">;

function createOrder(market: Market, buyer: Person, { id, price }: PurchaseItem): Order {
  const listing = market.listings.find((item) => item.id === id);
  if (!listing || !isAvailable(id, market.orders)) throw new Error("Este item já foi reservado ou vendido.");
  if (listing.sellerId === buyer.id) throw new Error("Você não pode comprar seu próprio anúncio.");
  if (!buyer.wallet) throw new Error("Conecte sua carteira de demonstração.");
  if (listing.price !== price) throw new Error("O preço mudou. Confira o valor e tente novamente.");
  return {
    id: crypto.randomUUID(), listingId: id, buyerId: buyer.id, sellerId: listing.sellerId,
    title: listing.title, price: listing.price, status: "custody", createdAt: new Date().toISOString(),
  };
}

export function buyListing(id: string, displayedPrice: number) {
  commit((market) => {
    const order = createOrder(market, requirePerson(market), { id, price: displayedPrice });
    return { ...market, orders: [order, ...market.orders], cart: market.cart.filter((item) => item !== id) };
  });
}

export function buyCart(items: PurchaseItem[]) {
  commit((market) => {
    const buyer = requirePerson(market);
    if (!market.cart.length) throw new Error("Seu carrinho está vazio.");
    const confirmedIds = new Set(items.map(({ id }) => id));
    if (items.length !== market.cart.length || market.cart.some((id) => !confirmedIds.has(id))) {
      throw new Error("O carrinho mudou. Confira os itens e tente novamente.");
    }
    const orders = items.map((item) => createOrder(market, buyer, item));
    return { ...market, orders: [...orders, ...market.orders], cart: [] };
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
