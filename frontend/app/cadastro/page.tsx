import { Suspense } from "react";
import { AccountRoute as AccountForm } from "../marketplace/live-routes";
import { accountDestination } from "../marketplace/data";
import { Loading } from "../marketplace/ui";

type Props = { searchParams: Promise<{ voltar?: string | string[] }> };

async function AccountRoute({ searchParams }: Props) {
  const { voltar } = await searchParams;
  return <AccountForm mode="register" destination={accountDestination(voltar)} />;
}

export default function Page(props: Props) {
  return <Suspense fallback={<Loading />}><AccountRoute {...props} /></Suspense>;
}
