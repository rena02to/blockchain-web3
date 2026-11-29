"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Alert, Button, CircularProgress } from "@mui/material";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import DevicesOutlined from "@mui/icons-material/DevicesOutlined";
import DirectionsBikeOutlined from "@mui/icons-material/DirectionsBikeOutlined";
import PhotoCameraOutlined from "@mui/icons-material/PhotoCameraOutlined";
import ChairOutlined from "@mui/icons-material/ChairOutlined";
import MusicNoteOutlined from "@mui/icons-material/MusicNoteOutlined";
import SportsEsportsOutlined from "@mui/icons-material/SportsEsportsOutlined";
import type { Category, Listing } from "./data";

export const categoryIcons: Record<Category, typeof DevicesOutlined> = {
  "Eletrônicos": DevicesOutlined,
  "Mobilidade": DirectionsBikeOutlined,
  "Fotografia": PhotoCameraOutlined,
  "Casa": ChairOutlined,
  "Música": MusicNoteOutlined,
  "Games": SportsEsportsOutlined,
};

export function ProductPhoto({ listing }: { listing: Listing }) {
  const Icon = categoryIcons[listing.category];
  const className = listing.upload ? "product-photo uploaded-photo"
    : listing.photo === undefined ? "product-photo photo-placeholder"
    : "product-photo catalog-photo photo-" + listing.photo;

  const label = listing.upload || listing.photo !== undefined ? "Foto de " + listing.title : "Anúncio sem foto";

  return <div className={className} role="img" aria-label={label}
    style={listing.upload ? { backgroundImage: "url(" + listing.upload + ")" } : undefined}>
    {!listing.upload && listing.photo === undefined && <Icon aria-hidden="true" />}
  </div>;
}

export function EmptyState({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return <div className="empty-state">
    <Inventory2Outlined className="empty-icon" />
    <h2>{title}</h2>
    <p>{text}</p>
    {children}
  </div>;
}

export function PageHeading({ title, description, back = "/" }: { title: string; description?: string; back?: string }) {
  return <header className="page-heading">
    <Link className="back-link" href={back}><ArrowBackRounded fontSize="small" /> Voltar</Link>
    <h1>{title}</h1>
    {description && <p>{description}</p>}
  </header>;
}

export function SignInPrompt({ title, description, next }: { title: string; description: string; next: string }) {
  return <section className="container interior">
    <PageHeading title={title} />
    <EmptyState title="Entre para continuar" text={description}>
      <Button component={Link} href={accountUrl("/entrar", next)} variant="contained">Entrar</Button>
    </EmptyState>
  </section>;
}

export function accountUrl(path: "/entrar" | "/cadastro", next: string) {
  return path + "?voltar=" + encodeURIComponent(next);
}

export function Loading() {
  return <div className="loading-state"><CircularProgress size={26} aria-label="Carregando" /></div>;
}

export function ActionError({ message }: { message: string }) {
  return message ? <Alert severity="error" role="alert">{message}</Alert> : null;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a ação.";
}
