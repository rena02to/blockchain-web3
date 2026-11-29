import type { Metadata } from "next";
import { Cart } from "../marketplace/cart";

export const metadata: Metadata = { title: "Carrinho" };

export default function CartPage() {
  return <Cart />;
}
