import { Suspense } from "react";
import { CatalogRoute } from "./marketplace/live-routes";
import { Loading } from "./marketplace/ui";

type Props = { searchParams: Promise<{ q?: string | string[] }> };

async function CatalogResults({ searchParams }: Props) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q : "";
  return <CatalogRoute key={query} query={query} />;
}

export default function HomePage(props: Props) {
  return <Suspense fallback={<Loading />}><CatalogResults {...props} /></Suspense>;
}
