import { Suspense } from "react";
import { Catalog } from "./marketplace/catalog";
import { Loading } from "./marketplace/ui";

type Props = { searchParams: Promise<{ q?: string | string[] }> };

async function CatalogResults({ searchParams }: Props) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q : "";
  return <Catalog key={query} query={query} />;
}

export default function HomePage(props: Props) {
  return <Suspense fallback={<Loading />}><CatalogResults {...props} /></Suspense>;
}
