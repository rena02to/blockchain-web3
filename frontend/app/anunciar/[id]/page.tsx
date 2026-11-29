import { Suspense } from "react";
import { ListingForm } from "../../marketplace/listing";
import { Loading } from "../../marketplace/ui";

type Props = { params: Promise<{ id: string }> };

async function ItemRoute({ params }: Props) {
  const { id } = await params;
  return <ListingForm id={id} />;
}

export default function Page(props: Props) {
  return <Suspense fallback={<Loading />}><ItemRoute {...props} /></Suspense>;
}
