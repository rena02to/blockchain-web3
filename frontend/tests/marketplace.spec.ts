import { expect, test, type Page } from "@playwright/test";

const headphones = "/produtos/fone-bluetooth";

function chooseDemo(page: Page) {
  return page.addInitScript(() => sessionStorage.setItem("block-trade-ui-mode", "demo"));
}

test.beforeEach(({ page }) => chooseDemo(page));

async function enterAs(page: Page, name: "Marina" | "Rafael", destination = "/conta") {
  await page.goto("/entrar?voltar=" + encodeURIComponent(destination));
  await page.getByRole("button", { name: new RegExp("^" + name + " ·") }).click();
  await expect(page).toHaveURL(new RegExp(destination + "$"));
}

async function placeOrder(page: Page) {
  await page.goto(headphones);
  await page.getByRole("link", { name: "Entrar para comprar" }).click();
  await page.getByRole("button", { name: "Marina · compradora" }).click();
  await expect(page).toHaveURL(new RegExp(headphones + "$"));
  await page.getByRole("button", { name: "Conectar carteira de demonstração" }).click();
  await page.getByRole("button", { name: "Comprar com escrow" }).click();
  const confirmation = page.getByRole("dialog", { name: "Confirmar compra simulada" });
  await expect(confirmation).toContainText("0,085 ETH");
  await confirmation.getByRole("button", { name: "Simular pagamento" }).click();
  await expect(page).toHaveURL(/\/pedidos$/);
  await expect(page.getByText("Em custódia", { exact: true })).toBeVisible();
}

test("busca sem acentos, filtra por categoria, ordena e abre o produto", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Bons achados. Novos donos." })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(6);
  await page.getByRole("combobox", { name: "Ordenar por" }).click();
  await page.getByRole("option", { name: "Menor preço" }).click();
  await expect(page.getByRole("article").first()).toContainText("Poltrona em linho cru");

  await page.getByRole("button", { name: "Eletrônicos" }).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("article").first()).toContainText("Fone Bluetooth com ANC");

  await page.getByRole("textbox", { name: "Buscar anúncios" }).fill("camera");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resultados da busca" })).toBeVisible();
  await page.getByRole("link", { name: "Câmera mirrorless retrô" }).click();
  await expect(page.getByRole("heading", { name: "Câmera mirrorless retrô" })).toBeVisible();
  await expect(page.getByText("André Santos")).toBeVisible();
});

test("exibe busca vazia e limpa o termo", async ({ page }) => {
  await page.goto("/?q=item-inexistente");
  await expect(page.getByRole("region", { name: "Vitrine de produtos" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Nenhum anúncio encontrado" })).toBeVisible();
  await page.getByRole("link", { name: "Limpar busca" }).click();
  await expect(page.getByRole("article")).toHaveCount(6);
  await expect(page.getByRole("textbox", { name: "Buscar anúncios" })).toHaveValue("");
});

test("vitrine navega pelos produtos com botões e teclado", async ({ page }) => {
  await page.goto("/");
  const showcase = page.getByRole("region", { name: "Vitrine de produtos" });
  const product = showcase.getByRole("link");
  await expect(product).toHaveAttribute("href", headphones);
  await showcase.getByRole("button", { name: "Próximo produto" }).click();
  await expect(product).toHaveAccessibleName("Bicicleta Gravel aro 700");
  await product.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(product).toBeFocused();
  await expect(product).toHaveAttribute("href", headphones);
  await showcase.getByRole("button", { name: "Produto anterior" }).click();
  await expect(product).toHaveAccessibleName("Console de jogos portátil");
  await product.click();
  await expect(page).toHaveURL(/\/produtos\/console-portatil$/);
});

test("vitrine responde ao gesto horizontal em tela estreita", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await chooseDemo(page);
    await page.goto("/");
    const stage = page.locator("#showcase-stage");
    const product = stage.getByRole("link");
    await expect(product).toHaveAttribute("href", headphones);
    await stage.evaluate((element) => {
      const start = new Touch({ identifier: 1, target: element, clientX: 270, clientY: 660 });
      const end = new Touch({ identifier: 1, target: element, clientX: 100, clientY: 665 });
      element.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [start] }));
      element.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [end] }));
    });
    await expect(product).toHaveAccessibleName("Bicicleta Gravel aro 700");
  } finally {
    await page.close();
  }
});

test("campos de entrada e cadastro mantêm a altura em telas largas e estreitas", async ({ page }) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [route, labels] of [["/entrar", ["E-mail"]], ["/cadastro", ["Nome completo", "E-mail", "Cidade"]]] as const) {
      await page.goto(route);
      for (const label of labels) {
        const field = page.getByRole("textbox", { name: label });
        await expect(field).toBeVisible();
        await expect.poll(async () => (await field.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);
      }
    }
  }
});

test("cadastra, encerra e recupera a conta de demonstração", async ({ page }) => {
  await page.goto("/cadastro");
  await page.getByRole("textbox", { name: "Nome completo" }).fill("Alice Nascimento");
  await page.getByRole("textbox", { name: "E-mail" }).fill("alice@example.test");
  await page.getByRole("textbox", { name: "Cidade" }).fill("Maceió, AL");
  await page.getByLabel(/^Senha/).fill("SenhaTeste123!");
  await page.getByLabel("Confirmar senha").fill("OutraSenha123!");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "As senhas não coincidem." })).toBeVisible();
  await page.getByLabel("Confirmar senha").fill("SenhaTeste123!");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("heading", { name: "Alice Nascimento" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("block-trade-market-v1"))).not.toContain("SenhaTeste123!");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Alice Nascimento" })).toBeVisible();

  await page.getByRole("button", { name: "Sair da conta" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await page.getByRole("textbox", { name: "E-mail" }).fill("ALICE@example.test");
  await page.getByLabel(/^Senha/).fill("SenhaErrada123!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "E-mail ou senha incorretos." })).toBeVisible();
  await page.getByLabel(/^Senha/).fill("SenhaTeste123!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Alice Nascimento" })).toBeVisible();

  await page.goto("/cadastro");
  await page.getByRole("textbox", { name: "Nome completo" }).fill("Outra Pessoa");
  await page.getByLabel(/^Senha/).fill("SenhaTeste123!");
  await page.getByLabel("Confirmar senha").fill("SenhaTeste123!");
  await page.getByRole("textbox", { name: "E-mail" }).fill("alice@example.test");
  await page.getByRole("textbox", { name: "Cidade" }).fill("Maceió, AL");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Este e-mail já está cadastrado." })).toBeVisible();
});

test("conta antiga define senha pelo cadastro e mantém seus anúncios", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const market = {
      accounts: [{ id: "old-account", name: "Conta Antiga", city: "Maceió, AL", email: "antiga@example.test", wallet: false }],
      session: null, orders: [],
      listings: [{ id: "old-item", sellerId: "old-account", title: "Item antigo", description: "Item da conta antiga", category: "Casa", condition: "Usado", price: 1000, city: "Maceió, AL" }],
    };
    localStorage.setItem("block-trade-market-v1", JSON.stringify(market));
  });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("antiga@example.test");
  await page.getByLabel(/^Senha/).fill("SenhaNova123!");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Esta conta foi criada sem senha." })).toBeVisible();
  await page.goto("/cadastro");
  await page.getByLabel("Nome completo").fill("Conta Antiga");
  await page.getByLabel("E-mail").fill("antiga@example.test");
  await page.getByLabel("Cidade").fill("Maceió, AL");
  await page.getByLabel(/^Senha/).fill("SenhaNova123!");
  await page.getByLabel("Confirmar senha").fill("SenhaNova123!");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("heading", { name: "Conta Antiga" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Item antigo" })).toBeVisible();
});

test("valida preço, publica, edita e protege o anúncio de outro perfil", async ({ page }) => {
  await page.goto("/anunciar");
  await expect(page.getByRole("heading", { name: "Entre para continuar" })).toBeVisible();
  await enterAs(page, "Rafael", "/anunciar");

  await page.getByRole("textbox", { name: "Título" }).fill("Teclado mecânico");
  await page.getByRole("textbox", { name: "Descrição" }).fill("Teclado com layout ABNT2 e cabo removível.");
  const price = page.getByRole("textbox", { name: "Preço em ETH" });
  await price.fill("0");
  await page.getByRole("button", { name: "Publicar anúncio" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Informe um valor maior que zero" })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles("public/market/catalogo.webp");
  await expect(page.getByRole("button", { name: "Remover foto" })).toBeVisible();
  await price.fill("0,048");
  await page.getByRole("button", { name: "Publicar anúncio" }).click();
  await expect(page.getByRole("heading", { name: "Teclado mecânico" })).toBeVisible();
  await expect(page.getByText("0,048 ETH", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Foto de Teclado mecânico" })).toBeVisible();

  const id = new URL(page.url()).pathname.split("/").at(-1);
  await page.getByRole("link", { name: "Editar meu anúncio" }).click();
  await page.getByRole("textbox", { name: "Título" }).fill("Teclado mecânico ABNT2");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("heading", { name: "Teclado mecânico ABNT2" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Teclado mecânico ABNT2" })).toBeVisible();
  await enterAs(page, "Marina", "/anunciar/" + id);
  await expect(page.getByRole("heading", { name: "Este anúncio não pode ser editado" })).toBeVisible();
});

test("processa compra, bloqueia nova compra do mesmo item e libera o pagamento", async ({ page }) => {
  await placeOrder(page);
  await page.goto("/");
  const showcase = page.getByRole("region", { name: "Vitrine de produtos" });
  await expect(showcase.getByRole("status")).toContainText("Produto 1 de 5");
  await expect(showcase.getByRole("link")).not.toHaveAttribute("href", headphones);
  await page.goto(headphones);
  await expect(page.getByRole("alert").filter({ hasText: "Este item está reservado ou já foi vendido." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Comprar com escrow" })).toHaveCount(0);
  await page.getByRole("link", { name: "Pedidos" }).click();
  await page.getByRole("button", { name: "Confirmar recebimento" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Liberar pagamento" }).click();
  await expect(page.getByText("Pagamento liberado", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmar recebimento" })).toHaveCount(0);

  await enterAs(page, "Rafael", "/pedidos");
  await page.getByRole("tab", { name: "Vendas" }).click();
  await expect(page.getByText("Pagamento liberado", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reembolsar comprador" })).toHaveCount(0);
});

test("carrinho persiste, atualiza o total e finaliza dois itens juntos", async ({ page }) => {
  await page.goto("/");
  const catalog = page.getByRole("region", { name: "Explore os anúncios" });
  await catalog.getByRole("article").filter({ hasText: "Fone Bluetooth com ANC" })
    .getByRole("button", { name: "Adicionar ao carrinho" }).click();
  await expect(page.getByRole("link", { name: "Carrinho, 1 item" })).toBeVisible();
  await page.goto("/produtos/bike-gravel");
  await page.setViewportSize({ width: 320, height: 844 });
  await page.getByRole("button", { name: "Adicionar ao carrinho" }).click();
  await page.getByRole("button", { name: "Ver carrinho" }).click();
  await expect(page).toHaveURL(/\/carrinho$/);
  await page.reload();
  const summary = page.getByRole("complementary", { name: "Resumo da compra" });
  await expect(summary).toContainText("0,295 ETH");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const items = page.getByRole("list", { name: "Itens do carrinho" });
  await items.getByRole("button", { name: "Remover Bicicleta Gravel aro 700 do carrinho" }).click();
  await expect(summary).toContainText("0,085 ETH");
  await page.goto("/produtos/bike-gravel");
  await page.getByRole("button", { name: "Adicionar ao carrinho" }).click();
  await page.getByRole("link", { name: "Carrinho, 2 itens" }).click();
  await summary.getByRole("link", { name: "Entrar para finalizar" }).click();
  await page.getByRole("button", { name: "Marina · compradora" }).click();
  await summary.getByRole("button", { name: "Conectar carteira de demonstração" }).click();
  await summary.getByRole("button", { name: "Finalizar compra" }).click();
  const confirmation = page.getByRole("dialog", { name: "Confirmar compra simulada" });
  await expect(confirmation).toContainText("0,295 ETH");
  await confirmation.getByRole("button", { name: "Simular pagamento" }).click();
  await expect(page).toHaveURL(/\/pedidos$/);
  await expect(page.getByText("Em custódia", { exact: true })).toHaveCount(2);
  await page.getByRole("link", { name: "Carrinho", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Seu carrinho está vazio" })).toBeVisible();
});

test("carrinho bloqueia a compra de um anúncio da própria conta", async ({ page }) => {
  await page.goto(headphones);
  await page.getByRole("button", { name: "Adicionar ao carrinho" }).click();
  await enterAs(page, "Rafael", "/carrinho");
  await expect(page.getByText("Este anúncio é seu.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Finalizar compra" })).toHaveCount(0);
  await page.getByRole("button", { name: "Remover Fone Bluetooth com ANC do carrinho" }).click();
  await expect(page.getByRole("heading", { name: "Seu carrinho está vazio" })).toBeVisible();
});

test("somente o vendedor reembolsa o pedido, e o item volta ao catálogo", async ({ page }) => {
  await enterAs(page, "Rafael", headphones);
  await expect(page.getByRole("link", { name: "Editar meu anúncio" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Comprar com escrow" })).toHaveCount(0);
  await page.getByRole("link", { name: "Rafael", exact: true }).click();
  await page.getByRole("button", { name: "Sair da conta" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await placeOrder(page);
  await expect(page.getByRole("button", { name: "Reembolsar comprador" })).toHaveCount(0);

  await enterAs(page, "Rafael", "/pedidos");
  await page.getByRole("tab", { name: "Vendas" }).click();
  await expect(page.getByRole("button", { name: "Confirmar recebimento" })).toHaveCount(0);
  await page.getByRole("button", { name: "Reembolsar comprador" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirmar reembolso" }).click();
  await expect(page.getByText("Reembolso concluído", { exact: true })).toBeVisible();

  await enterAs(page, "Marina", "/pedidos");
  await expect(page.getByText("Reembolso concluído", { exact: true })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Explore os anúncios" }).getByRole("link", { name: "Fone Bluetooth com ANC" })).toBeVisible();
});

test("catálogo e navegação funcionam em tela estreita", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Explorar anúncios" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Anunciar", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Games" }).click();
  await expect(page.getByRole("link", { name: "Console de jogos portátil" })).toBeVisible();
});
