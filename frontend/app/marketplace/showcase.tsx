"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { IconButton } from "@mui/material";
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import ArrowOutwardRounded from "@mui/icons-material/ArrowOutwardRounded";
import { formatEth, type Listing } from "./data";
import { ProductPhoto } from "./ui";

export function ProductShowcase({ listings }: { listings: Listing[] }) {
  const [selectedId, setSelectedId] = useState<string>();
  const touchStart = useRef<{ x: number; y: number }>(null);
  const lastSwipe = useRef(0);
  const count = listings.length;
  if (!count) return null;

  const current = Math.max(0, listings.findIndex((listing) => listing.id === selectedId));
  const active = listings[current];
  const previous = listings[(current - 1 + count) % count];
  const next = listings[(current + 1) % count];

  function move(direction: -1 | 1) {
    setSelectedId((direction === -1 ? previous : next).id);
  }

  return <section className="showcase" aria-labelledby="showcase-title" aria-roledescription="carrossel"
    onKeyDown={(event) => {
      if (count < 2) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }
    }}>
    <div className="section-line showcase-header">
      <h2 id="showcase-title">Vitrine de produtos</h2>
      {count > 1 && <div className="showcase-controls">
        <IconButton aria-label="Produto anterior" aria-controls="showcase-stage" onClick={() => move(-1)}><ArrowBackRounded fontSize="small" /></IconButton>
        <span aria-hidden="true">{current + 1} / {count}</span>
        <IconButton aria-label="Próximo produto" aria-controls="showcase-stage" onClick={() => move(1)}><ArrowForwardRounded fontSize="small" /></IconButton>
      </div>}
    </div>
    <p className="sr-only" role="status" aria-atomic="true">Produto {current + 1} de {count}. {active.title}.</p>
    <div id="showcase-stage" className="showcase-stage"
      onTouchStart={(event) => {
        const touch = event.touches[0];
        touchStart.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
        lastSwipe.current = 0;
      }}
      onTouchCancel={() => { touchStart.current = null; }}
      onTouchEnd={(event) => {
        const start = touchStart.current;
        touchStart.current = null;
        if (!start || count < 2) return;
        const touch = event.changedTouches[0];
        const x = touch.clientX - start.x;
        const y = touch.clientY - start.y;
        if (Math.abs(x) >= 45 && Math.abs(x) > Math.abs(y)) {
          lastSwipe.current = Date.now();
          move(x < 0 ? 1 : -1);
        }
      }}
      onClickCapture={(event) => {
        if (Date.now() - lastSwipe.current < 400) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}>
      {count > 2 && <button type="button" className="showcase-preview showcase-previous" aria-label={`Mostrar ${previous.title}`} onClick={() => move(-1)}>
        <ProductPhoto listing={previous} />
      </button>}
      <Link href={`/produtos/${active.id}`} className="showcase-feature" aria-labelledby="showcase-product-title" aria-describedby="showcase-product-price">
        <div key={active.id} className="showcase-media"><ProductPhoto listing={active} /></div>
        <div className="showcase-product">
          <div><span className="product-category">{active.category}</span><h3 id="showcase-product-title">{active.title}</h3></div>
          <strong id="showcase-product-price">{formatEth(active.price)}</strong>
          <ArrowOutwardRounded aria-hidden="true" fontSize="small" />
        </div>
      </Link>
      {count > 1 && <button type="button" className="showcase-preview showcase-next" aria-label={`Mostrar ${next.title}`} onClick={() => move(1)}>
        <ProductPhoto listing={next} />
      </button>}
    </div>
  </section>;
}
