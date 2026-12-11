import { expect as baseExpect, test, type Page } from "@playwright/test";

const expect = baseExpect.configure({ timeout: 25_000 });

test.skip(process.env.BLOCK_TRADE_WALLET_E2E !== "1", "Requer um ambiente Hardhat isolado com carteiras gerenciadas.");
test.use({ actionTimeout: 20_000, navigationTimeout: 60_000 });

async function register(page: Page, name: string, suffix: string) {
  await page.goto("/cadastro");
  await page.getByLabel("Nome completo").fill(name);
  await page.getByLabel("E-mail").fill(name.toLowerCase() + suffix + "@example.invalid");
  await page.getByLabel(/^Senha/).fill("Local-Pass-8020-wallet");
  await page.getByLabel("Confirmar senha").fill("Local-Pass-8020-wallet");
  await page.getByRole("button", { name: "Criar conta", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Minha carteira" })).toBeVisible({ timeout: 25_000 });
  await expect(page.locator(".chain-stat").filter({ hasText: "Saldo livre na carteira" }).getByText("0 ETH", { exact: true })).toBeVisible();
  return page.locator(".tx-hash code").first().innerText();
}

async function fund(page: Page) {
  await page.getByRole("button", { name: "Adicionar 0,5 ETH de teste" }).click();
  await expect(page.locator(".chain-stat").filter({ hasText: "Saldo livre na carteira" }).getByText("0,5 ETH", { exact: true })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText("Fundos de teste", { exact: true })).toBeVisible();
}

async function publish(page: Page, title: string) {
  await page.goto("/anunciar");
  await page.getByLabel("Título").fill(title);
  await page.getByLabel("Descrição").fill("Produto de teste para validar a custódia.");
  await page.getByLabel("Cidade").fill("Maceió");
  await page.getByLabel("Preço em ETH").fill("0,085");
  await page.getByRole("button", { name: "Publicar na blockchain" }).click();
  await expect(page).toHaveURL(/\/produtos\/[0-9a-f-]+$/);
  return page.url();
}

async function buy(page: Page, product: string) {
  await page.goto(product);
  await page.getByRole("button", { name: "Comprar com custódia" }).click();
  await page.getByRole("button", { name: "Pagar 0,085 ETH" }).click();
  await expect(page.getByRole("article").first().getByText("Em custódia", { exact: true })).toBeVisible();
}

test("duas carteiras movimentam ETH de teste e exibem custódia, venda e saque", async ({ page: seller, browser, baseURL }) => {
  test.setTimeout(180_000);
  const suffix = String(Date.now());
  const sellerAddress = await register(seller, "Vendedor", suffix);
  await fund(seller);
  const title = "Fone da demonstração " + suffix;
  const product = await publish(seller, title);
  const buyer = await browser.newPage({ baseURL });
  const catalog = await browser.newPage({ baseURL });
  try {
    const buyerAddress = await register(buyer, "Comprador", suffix);
    expect(buyerAddress).not.toBe(sellerAddress);
    await fund(buyer);
    await catalog.goto("/");
    await expect(catalog.getByRole("link", { name: new RegExp(title) })).toBeVisible();
    await buy(buyer, product);
    await expect(catalog.getByRole("link", { name: new RegExp(title) })).toHaveCount(0);
    await expect(seller.getByText("Em custódia", { exact: true })).toBeVisible();
    await seller.goto("/logs");
    await expect(seller.locator(".chain-stat").filter({ hasText: "Em custódia" }).getByText("0,085 ETH", { exact: true })).toBeVisible();
    const deposit = seller.locator(".chain-event").filter({ hasText: "Pagamento em custódia" }).first();
    await expect(deposit.getByText("Valor depositado no contrato")).toBeVisible();
    await expect(deposit.getByText("0,085 ETH", { exact: true })).toBeVisible();
    await buyer.getByRole("button", { name: "Confirmar recebimento" }).click();
    await buyer.getByRole("button", { name: "Confirmar transação" }).click();
    await expect(buyer.getByText("Crédito liberado", { exact: true })).toBeVisible({ timeout: 25_000 });
    await seller.goto("/conta");
    await expect(seller.locator(".chain-stat").filter({ hasText: "Crédito a sacar" }).getByText("0,085 ETH", { exact: true })).toBeVisible();
    await seller.getByRole("button", { name: "Sacar crédito disponível" }).click();
    await expect(seller.getByText("Saque", { exact: true })).toBeVisible({ timeout: 25_000 });
    const withdrawal = seller.locator(".chain-event").filter({ hasText: "Valor transferido à carteira" }).first();
    await expect(withdrawal.getByText("0,085 ETH", { exact: true })).toBeVisible();
    await expect(seller.locator(".chain-stat").filter({ hasText: "Crédito a sacar" }).getByText("0 ETH", { exact: true })).toBeVisible();
    await expect(seller.getByRole("region", { name: "Minhas carteiras" }).getByText(sellerAddress)).toBeVisible();
    const history = seller.getByRole("region", { name: "Movimentações da carteira" });
    await history.getByRole("button", { name: "Saques", exact: true }).click();
    await expect(history.getByText("Saque", { exact: true })).toBeVisible();
    await expect(history.getByText("Fundos de teste", { exact: true })).toHaveCount(0);
    await history.getByRole("button", { name: "Créditos", exact: true }).click();
    await expect(history.getByText("Crédito do vendedor liberado", { exact: true })).toBeVisible();
    await history.getByRole("button", { name: "Tudo", exact: true }).click();
    await seller.screenshot({ path: test.info().outputPath("carteira.png"), fullPage: true });
    await seller.setViewportSize({ width: 390, height: 844 });
    const fits = await seller.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(fits).toBe(true);
  } finally {
    await buyer.close();
    await catalog.close();
  }
});

test("admin acadêmico arbitra disputas, libera os créditos e os beneficiários sacam", async ({ page: seller, browser, baseURL }) => {
  test.setTimeout(300_000);
  const suffix = String(Date.now());
  const buyer = await browser.newPage({ baseURL });
  const admin = await browser.newPage({ baseURL });
  try {
    await register(seller, "Vendedor", suffix);
    await fund(seller);
    const product = await publish(seller, "Fone para arbitrar " + suffix);
    await register(buyer, "Comprador", suffix);
    await fund(buyer);
    await buy(buyer, product);
    await admin.goto("/entrar?voltar=%2Fpedidos");
    await admin.getByLabel("Usuário ou e-mail").fill("admin");
    await admin.getByLabel(/^Senha/).fill("admin");
    await admin.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(admin.getByRole("heading", { name: "Disputas para arbitrar" })).toBeVisible();

    for (const refund of [true, false]) {
      const participant = refund ? buyer : seller;
      const beneficiary = refund ? buyer : seller;
      const evidence = (refund ? "Entrega não recebida " : "Comprovante do vendedor ") + suffix;
      if (!refund) {
        await buy(buyer, product);
        await seller.goto("/pedidos");
      }
      const pending = participant.getByRole("article").first();
      const orderHeading = await pending.getByRole("heading", { name: /^Pedido #/ }).innerText();
      await pending.getByRole("button", { name: "Abrir disputa" }).click();
      await participant.getByLabel("Evidência para o árbitro").fill(evidence);
      await participant.getByRole("button", { name: "Confirmar transação" }).click();
      await expect(pending.getByText("Em disputa", { exact: true })).toBeVisible();
      await expect(participant.getByRole("heading", { name: "Disputas para arbitrar" })).toHaveCount(0);

      await admin.reload();
      const disputed = admin.getByRole("article").filter({ has: admin.getByRole("heading", { name: orderHeading, exact: true }) });
      await disputed.getByRole("button", { name: "Ler evidência" }).click();
      await expect(disputed.getByText(evidence, { exact: true })).toBeVisible();
      await disputed.getByRole("button", { name: refund ? "Decidir pelo reembolso" : "Liberar para o vendedor" }).click();
      await admin.getByRole("button", { name: "Confirmar transação" }).click();
      await expect(disputed).toHaveCount(0);

      await beneficiary.goto("/conta");
      const credit = beneficiary.locator(".chain-stat").filter({ hasText: "Crédito a sacar" });
      await expect(credit.getByText("0,085 ETH", { exact: true })).toBeVisible();
      await beneficiary.getByRole("button", { name: "Sacar crédito disponível" }).click();
      await expect(credit.getByText("0 ETH", { exact: true })).toBeVisible();
      await expect(beneficiary.getByText("Saque", { exact: true }).first()).toBeVisible();
    }
    await admin.goto("/logs");
    await expect(admin.getByText("Disputa resolvida", { exact: true }).first()).toBeVisible();
    await expect(admin.getByText("Reembolso liberado", { exact: true }).first()).toBeVisible();
    await expect(admin.getByText("Crédito do vendedor liberado", { exact: true }).first()).toBeVisible();
    await expect(admin.getByText(/Entrega não recebida|Comprovante do vendedor/)).toHaveCount(0);
  } finally {
    await admin.close();
    await buyer.close();
  }
});
