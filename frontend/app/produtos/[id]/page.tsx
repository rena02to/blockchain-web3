import { Suspense } from "react";
import { ProductDetail } from "../../marketplace/product";
import { Loading } from "../../marketplace/ui";

type Props = { params: Promise<{ id: string }> };

async function ItemRoute({ params }: Props) {
  const { id } = await params;
  return <ProductDetail id={id} />;
}

export default function Page(props: Props) {
  return <Suspense fallback={<Loading />}><ItemRoute {...props} /></Suspense>;
}
