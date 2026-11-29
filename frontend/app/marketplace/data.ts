export const categories = ["Eletrônicos", "Mobilidade", "Fotografia", "Casa", "Música", "Games"] as const;
export type Category = (typeof categories)[number];

export const conditions = ["Seminovo", "Usado", "Novo"] as const;
export type Condition = (typeof conditions)[number];

export type Person = {
  id: string; name: string; email: string; city: string; wallet: boolean;
  password?: { salt: string; hash: string };
};
export type Listing = {
  id: string;
  sellerId: string;
  title: string;
  description: string;
  category: Category;
  condition: Condition;
  price: number;
  city: string;
  photo?: number;
  upload?: string;
};
export type Order = {
  id: string;
  listingId: string;
  buyerId: string;
  sellerId: string;
  title: string;
  price: number;
  status: "custody" | "released" | "refunded";
  createdAt: string;
};
export type Market = {
  accounts: Person[];
  listings: Listing[];
  orders: Order[];
  cart: string[];
  session: string | null;
};

export const demoBuyer = "demo-buyer";
export const demoSeller = "demo-seller";

export const initialMarket: Market = {
  session: null,
  orders: [],
  cart: [],
  accounts: [
    { id: demoBuyer, name: "Marina Lima", email: "marina@blocktrade.demo", city: "Maceió, AL", wallet: false },
    { id: demoSeller, name: "Rafael Costa", email: "rafael@blocktrade.demo", city: "Maceió, AL", wallet: false },
    { id: "luiza", name: "Luiza Ferreira", email: "luiza@blocktrade.demo", city: "Maceió, AL", wallet: false },
    { id: "andre", name: "André Santos", email: "andre@blocktrade.demo", city: "Rio Largo, AL", wallet: false },
  ],
  listings: [
    { id: "fone-bluetooth", sellerId: demoSeller, title: "Fone Bluetooth com ANC", price: 85000, category: "Eletrônicos", condition: "Seminovo", city: "Maceió, AL", photo: 0, description: "Fone sem fio com cancelamento ativo de ruído. Pouco usado, com estojo de transporte e cabo USB-C. Podemos combinar a retirada na Ponta Verde." },
    { id: "bike-gravel", sellerId: "luiza", title: "Bicicleta Gravel aro 700", price: 210000, category: "Mobilidade", condition: "Usado", city: "Maceió, AL", photo: 1, description: "Quadro de alumínio e pneus em bom estado. Revisada recentemente. Disponível para testar na orla de Maceió." },
    { id: "camera-mirrorless", sellerId: "andre", title: "Câmera mirrorless retrô", price: 175000, category: "Fotografia", condition: "Seminovo", city: "Rio Largo, AL", photo: 2, description: "Câmera compacta com lente fixa, bateria e carregador. Ideal para fotografia de rua e viagens." },
    { id: "poltrona-linho", sellerId: "luiza", title: "Poltrona em linho cru", price: 65000, category: "Casa", condition: "Usado", city: "Maceió, AL", photo: 3, description: "Poltrona de linho com pés de madeira. Tecido bem conservado. Retirada por conta de quem comprar." },
    { id: "violao-acustico", sellerId: demoSeller, title: "Violão acústico folk", price: 92000, category: "Música", condition: "Usado", city: "Maceió, AL", photo: 4, description: "Violão folk com cordas de aço e acabamento em madeira. Vai com capa acolchoada." },
    { id: "console-portatil", sellerId: "andre", title: "Console de jogos portátil", price: 115000, category: "Games", condition: "Seminovo", city: "Rio Largo, AL", photo: 5, description: "Console portátil com tela colorida, carregador e caixa original. Botões e bateria em bom estado." },
  ],
};

export function formatEth(price: number) {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 6 }).format(price / 1_000_000) + " ETH";
}

export function parseEth(value: string) {
  if (!/^\d{1,5}(?:[.,]\d{1,6})?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().replace(",", ".").split(".");
  const price = Number(whole) * 1_000_000 + Number(fraction.padEnd(6, "0"));
  return price > 0 ? price : null;
}

export function isAvailable(listingId: string, orders: Order[]) {
  return !orders.some((order) => order.listingId === listingId && order.status !== "refunded");
}

export function filterListings(market: Market, query: string, category: Category | "", sort: string) {
  const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const search = normalize(query.trim());
  const results = market.listings.filter((listing) =>
    isAvailable(listing.id, market.orders) &&
    (!category || listing.category === category) &&
    normalize([listing.title, listing.category, listing.city].join(" ")).includes(search),
  );
  if (sort === "lowest") results.sort((first, second) => first.price - second.price);
  if (sort === "highest") results.sort((first, second) => second.price - first.price);
  return results;
}

export const orderLabels = {
  custody: "Em custódia",
  released: "Pagamento liberado",
  refunded: "Reembolso concluído",
} as const;

export function accountDestination(value: string | string[] | undefined) {
  return typeof value === "string" && /^\/(?![\/\\])/.test(value) && !/[\u0000-\u001f\\]/.test(value)
    ? value
    : "/conta";
}
