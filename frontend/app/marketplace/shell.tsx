"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, type FormEvent, type ReactNode } from "react";
import { Badge, Button, IconButton, InputAdornment, TextField } from "@mui/material";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import AddRounded from "@mui/icons-material/AddRounded";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import PersonOutlineRounded from "@mui/icons-material/PersonOutlineRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import ShoppingCartOutlined from "@mui/icons-material/ShoppingCartOutlined";
import { useMarket } from "./store";

const theme = createTheme({
  palette: { primary: { main: "#5932d2", dark: "#4525b1", contrastText: "#fff" }, text: { primary: "#201735", secondary: "#665e75" } },
  typography: { fontFamily: '"Manrope Variable", Arial, sans-serif', button: { textTransform: "none", fontWeight: 750 } },
  shape: { borderRadius: 10 },
  components: {
    MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { minHeight: 42 } } },
    MuiTextField: { defaultProps: { size: "small" } },
    MuiCard: { defaultProps: { elevation: 0 } },
  },
});

function Brand() {
  return <Link className="brand" href="/" aria-label="Block Trade, início">
    <Image src="/market/block-trade-brasao.png" alt="" width={44} height={44} unoptimized className="brand-icon" />
    <span className="brand-name">Block<span className="brand-accent">Trade</span></span>
  </Link>;
}

function SearchForm({ query = "" }: { query?: string }) {
  const router = useRouter();
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    router.push(query ? "/?q=" + encodeURIComponent(query) + "#catalogo" : "/#catalogo");
  }

  return <form className="header-search" role="search" onSubmit={search}>
    <TextField name="q" defaultValue={query} placeholder="O que você está procurando?" fullWidth
      slotProps={{
        htmlInput: { "aria-label": "Buscar anúncios" },
        input: { startAdornment: <InputAdornment position="start">
          <IconButton aria-label="Buscar" type="submit" size="small"><SearchRounded fontSize="small" /></IconButton>
        </InputAdornment> },
      }} />
  </form>;
}

function Search() {
  const query = useSearchParams().get("q") ?? "";
  return <SearchForm key={query} query={query} />;
}

function Header() {
  const { market, person } = useMarket();
  const cartSize = market.cart.length;
  return <header className="site-header">
    <div className="container header-row">
      <Brand />
      <Suspense fallback={<SearchForm />}><Search /></Suspense>
      <nav className="header-nav" aria-label="Principal">
        <IconButton component={Link} href="/carrinho" aria-label={cartSize ? `Carrinho, ${cartSize} ${cartSize === 1 ? "item" : "itens"}` : "Carrinho"}>
          <Badge badgeContent={cartSize} color="primary" aria-hidden="true"><ShoppingCartOutlined fontSize="small" /></Badge>
        </IconButton>
        <IconButton component={Link} href="/pedidos" aria-label="Pedidos"><Inventory2Outlined fontSize="small" /></IconButton>
        <Button component={Link} href={person ? "/conta" : "/entrar"} startIcon={<PersonOutlineRounded />} className="account-nav">
          <span>{person ? person.name.split(" ")[0] : "Entrar"}</span>
        </Button>
        <Button component={Link} href="/anunciar" variant="contained" startIcon={<AddRounded />}>Anunciar</Button>
      </nav>
    </div>
  </header>;
}

export function MarketplaceShell({ children }: { children: ReactNode }) {
  return <ThemeProvider theme={theme}>
    <a className="skip-link" href="#conteudo">Ir para o conteúdo</a>
    <Header />
    <main id="conteudo" className="site-main" tabIndex={-1}>{children}</main>
    <footer className="site-footer">
      <div className="container footer-row">
        <Brand />
      </div>
    </footer>
  </ThemeProvider>;
}
