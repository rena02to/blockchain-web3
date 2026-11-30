import type { Metadata } from "next";
import { CartRoute } from "../marketplace/live-routes";

export const metadata: Metadata = { title: "Carrinho" };

export default function CartPage() {
  return <CartRoute />;
}
