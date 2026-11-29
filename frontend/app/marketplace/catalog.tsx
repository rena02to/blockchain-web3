"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, Chip, IconButton, MenuItem, TextField } from "@mui/material";
import FavoriteBorderRounded from "@mui/icons-material/FavoriteBorderRounded";
import FavoriteRounded from "@mui/icons-material/FavoriteRounded";
import LocationOnOutlined from "@mui/icons-material/LocationOnOutlined";
import VerifiedUserOutlined from "@mui/icons-material/VerifiedUserOutlined";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import ArrowDownwardRounded from "@mui/icons-material/ArrowDownwardRounded";
import ArrowOutwardRounded from "@mui/icons-material/ArrowOutwardRounded";
import AppsRounded from "@mui/icons-material/AppsRounded";
import { categories, filterListings, formatEth, type Category, type Listing } from "./data";
import { toggleFavorite, useMarket } from "./store";
import { accountUrl, categoryIcons, EmptyState, Loading, PageHeading, ProductPhoto, SignInPrompt } from "./ui";

export function FavoriteButton({ productId, origin }: { productId: string; origin: string }) {
  const { market, person } = useMarket();
  const router = useRouter();
  const saved = !!person && !!market.favorites[person.id]?.includes(productId);
  function toggle() {
    if (!person) {
      router.push(accountUrl("/entrar", origin));
      return;
    }
    toggleFavorite(productId);
  }
  return <IconButton className="favorite-button" aria-label={saved ? "Remover dos favoritos" : "Salvar nos favoritos"}
    aria-pressed={saved} color={saved ? "primary" : "default"} onClick={toggle}>
    {saved ? <FavoriteRounded /> : <FavoriteBorderRounded />}
  </IconButton>;
}

function ProductCard({ listing, origin }: { listing: Listing; origin: string }) {
  const href = "/produtos/" + listing.id;
  return <Card component="article" className="product-card">
    <div className="card-image">
      <Link href={href} tabIndex={-1} aria-hidden="true"><ProductPhoto listing={listing} /></Link>
      <span className="condition-tag">{listing.condition}</span>
      <FavoriteButton productId={listing.id} origin={origin} />
    </div>
    <div className="card-copy">
      <span className="product-category">{listing.category}</span>
      <h3><Link href={href}>{listing.title}</Link></h3>
      <strong className="card-price">{formatEth(listing.price)}</strong>
      <span className="location"><LocationOnOutlined fontSize="small" /> {listing.city}</span>
    </div>
  </Card>;
}

export function Catalog({ query }: { query: string }) {
  const { market } = useMarket();
  const [category, setCategory] = useState<Category | "">("");
  const [sort, setSort] = useState("recent");
  const results = filterListings(market, query, category, sort);
  const origin = query ? "/?q=" + encodeURIComponent(query) + "#catalogo" : "/";

  return <div className="container home">
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-copy">
        <div className="hero-kicker"><span /> MARKETPLACE DE USADOS</div>
        <h1 id="hero-title">Bons achados.<br /><span>Novos donos.</span></h1>
        <p>Compre e venda itens usados com pagamento protegido em uma demonstração de marketplace em blockchain.</p>
        <div className="hero-actions">
          <Button href="#catalogo" variant="contained" className="hero-primary" endIcon={<ArrowDownwardRounded />}>Explorar anúncios</Button>
          <Button component={Link} href="/anunciar" className="hero-secondary" endIcon={<ArrowOutwardRounded />}>Quero vender</Button>
        </div>
      </div>
    </section>
    <aside className="trust-strip" aria-label="Sobre as compras de demonstração">
      <div className="trust-icon"><VerifiedUserOutlined /></div>
      <div><strong>Pagamento em custódia</strong><p>O valor fica reservado até a confirmação da entrega.</p></div>
      <div className="trust-network"><AccountBalanceWalletOutlined fontSize="small" /> ETH de demonstração</div>
    </aside>

    <section id="catalogo" className="catalog" aria-labelledby="catalog-title">
      <div className="section-line">
        <div><h2 id="catalog-title">{query ? "Resultados da busca" : "Explore os anúncios"}</h2>
          <p aria-live="polite">{results.length} {results.length === 1 ? "anúncio" : "anúncios"} {query ? "para “" + query + "”" : "disponíveis"}</p>
        </div>
        <TextField label="Ordenar por" select value={sort} onChange={(event) => setSort(event.target.value)} className="sort-select">
          <MenuItem value="recent">Mais recentes</MenuItem>
          <MenuItem value="lowest">Menor preço</MenuItem>
          <MenuItem value="highest">Maior preço</MenuItem>
        </TextField>
      </div>
      <div className="category-list" aria-label="Filtrar por categoria">
        <Chip clickable icon={<AppsRounded />} label="Todos" aria-pressed={!category} onClick={() => setCategory("")}
          className={!category ? "category-chip selected-chip" : "category-chip"} />
        {categories.map((item) => {
          const Icon = categoryIcons[item];
          return <Chip key={item} clickable icon={<Icon />} label={item} aria-pressed={category === item}
            className={category === item ? "category-chip selected-chip" : "category-chip"} onClick={() => setCategory(item)} />;
        })}
        {query && <Button component={Link} href="/#catalogo" size="small">Limpar busca</Button>}
      </div>
      {results.length ? <div className="product-grid">
        {results.map((listing) => <ProductCard key={listing.id} listing={listing} origin={origin} />)}
      </div> : <EmptyState title="Nenhum anúncio encontrado" text="Tente outro termo ou selecione uma categoria diferente.">
        <Button onClick={() => setCategory("")} component={Link} href="/#catalogo" variant="outlined">Ver todos os anúncios</Button>
      </EmptyState>}
    </section>
  </div>;
}

export function Favorites() {
  const { market, person, ready } = useMarket();
  if (!ready) return <Loading />;
  if (!person) return <SignInPrompt title="Favoritos" next="/favoritos" description="Entre para guardar os itens que você quer encontrar depois." />;
  const saved = market.favorites[person.id] ?? [];
  const listings = market.listings.filter((listing) => saved.includes(listing.id));
  return <section className="container interior">
    <PageHeading title="Favoritos" description="Os anúncios que você guardou para ver depois." />
    {listings.length ? <div className="product-grid">{listings.map((listing) => <ProductCard key={listing.id} listing={listing} origin="/favoritos" />)}</div>
      : <EmptyState title="Nenhum favorito por enquanto" text="Toque no coração de um anúncio para guardá-lo aqui.">
        <Button component={Link} href="/" variant="contained">Explorar anúncios</Button>
      </EmptyState>}
  </section>;
}
