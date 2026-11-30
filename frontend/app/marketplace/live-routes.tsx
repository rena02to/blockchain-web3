"use client";

import { AccountForm, AccountProfile } from "./account";
import { Cart } from "./cart";
import { Catalog } from "./catalog";
import { ListingForm } from "./listing";
import { LiveAccount, LiveAuth } from "./live-account";
import { useChain } from "./live-api";
import { LiveCart, LiveCatalog, LiveListingEdit, LiveListingForm, LiveOrders, LiveProduct } from "./live-market";
import { Orders } from "./orders";
import { ProductDetail } from "./product";
import { Loading } from "./ui";

export function AccountRoute(props: { mode: "login" | "register"; destination: string }) {
  const { ready, live } = useChain();
  if (!ready) return <Loading />;
  return live ? <LiveAuth {...props} /> : <AccountForm {...props} />;
}

export function ProfileRoute() {
  const { ready, live } = useChain();
  if (!ready) return <Loading />;
  return live ? <LiveAccount /> : <AccountProfile />;
}

export function CatalogRoute({ query }: { query: string }) {
  const { ready, live } = useChain();
  if (!ready) return <Loading />;
  return live ? <LiveCatalog query={query} /> : <Catalog query={query} />;
}

export function ProductRoute({ id }: { id: string }) {
  const { ready, live } = useChain();
  if (!ready) return <Loading />;
  return live ? <LiveProduct id={id} /> : <ProductDetail id={id} />;
}

export function PublishRoute({ id }: { id?: string }) {
  const { ready, live } = useChain();
  if (!ready) return <Loading />;
  return live ? (id ? <LiveListingEdit id={id} /> : <LiveListingForm />) : <ListingForm id={id} />;
}

export function OrdersRoute() {
  const { ready, live } = useChain();
  if (!ready) return <Loading />;
  return live ? <LiveOrders /> : <Orders />;
}

export function CartRoute() {
  const { ready, live } = useChain();
  if (!ready) return <Loading />;
  return live ? <LiveCart /> : <Cart />;
}
