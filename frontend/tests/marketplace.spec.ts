import { expect, test, type Page } from "@playwright/test";

const headphones = "/produtos/fone-bluetooth";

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
  await expect(page.getByRole("heading", { name: "Nenhum anúncio encontrado" })).toBeVisible();
  await page.getByRole("link", { name: "Limpar busca" }).click();
  await expect(page.getByRole("article")).toHaveCount(6);
  await expect(page.getByRole("textbox", { name: "Buscar anúncios" })).toHaveValue("");
});

test("cadastra, guarda favoritos, encerra e recupera a conta de demonstração", async ({ page }) => {
  await page.goto("/cadastro");
  await page.getByRole("textbox", { name: "Nome completo" }).fill("Alice Nascimento");
  await page.getByRole("textbox", { name: "E-mail" }).fill("alice@example.test");
  await page.getByRole("textbox", { name: "Cidade" }).fill("Maceió, AL");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("heading", { name: "Alice Nascimento" })).toBeVisible();

  await page.getByRole("link", { name: "Block Trade, início" }).first().click();
  const item = page.getByRole("article").filter({ hasText: "Fone Bluetooth com ANC" });
  await item.getByRole("button", { name: "Salvar nos favoritos" }).click();
  await page.getByRole("link", { name: "Favoritos" }).click();
  await expect(page.getByRole("heading", { name: "Favoritos", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Fone Bluetooth com ANC" })).toBeVisible();
  await page.getByRole("button", { name: "Remover dos favoritos" }).click();
  await expect(page.getByRole("heading", { name: "Nenhum favorito por enquanto" })).toBeVisible();

  await page.getByRole("link", { name: "Alice", exact: true }).click();
  await page.getByRole("button", { name: "Sair da conta" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await page.getByRole("textbox", { name: "E-mail" }).fill("ALICE@example.test");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Alice Nascimento" })).toBeVisible();

  await page.goto("/cadastro");
  await page.getByRole("textbox", { name: "Nome completo" }).fill("Outra Pessoa");
  await page.getByRole("textbox", { name: "E-mail" }).fill("alice@example.test");
  await page.getByRole("textbox", { name: "Cidade" }).fill("Maceió, AL");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Este e-mail já está cadastrado." })).toBeVisible();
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
  await expect(page.getByRole("link", { name: "Fone Bluetooth com ANC" })).toBeVisible();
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
