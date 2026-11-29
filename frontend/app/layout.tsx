import type { Metadata } from "next";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import "@fontsource-variable/manrope";
import { MarketplaceShell } from "./marketplace/shell";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Block Trade | Marketplace de usados", template: "%s | Block Trade" },
  description: "Compre e venda itens usados em uma demonstração de marketplace com pagamento em custódia.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>
        <AppRouterCacheProvider options={{ enableCssLayer: true }}>
          <MarketplaceShell>{children}</MarketplaceShell>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
