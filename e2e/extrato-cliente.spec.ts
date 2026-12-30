import { expect, test, type Page } from "@playwright/test";

/**
 * Extrato do cliente em conta corrente (task 029), pelo menu Relatórios.
 * API simulada: não precisa de backend nem de credenciais.
 */

function tokenFalso(): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${b64({ alg: "none" })}.${b64({ sub: "u1", email: "teste@e2e.com", role: "ADMIN", schema_name: "t_e2e", exp })}.x`;
}

async function simularApi(page: Page, statusPdf = 200) {
  const pdfs: URL[] = [];
  await page.addInitScript((token) => {
    localStorage.setItem("access_token", token);
    localStorage.setItem(
      "user",
      JSON.stringify({ id: "u1", email: "teste@e2e.com", nome: "Teste", role: "ADMIN", ativo: true }),
    );
  }, tokenFalso());
  await page.route(/\/api\/v1\//, (route) => {
    const url = new URL(route.request().url());
    const caminho = url.pathname.replace(/^.*\/api\/v1/, "");
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (caminho === "/pedidos/relatorio/extrato-cliente/pdf") {
      pdfs.push(url);
      return statusPdf === 200
        ? route.fulfill({ status: 200, contentType: "application/pdf", body: "%PDF-1.4 e2e" })
        : json({ message: "Cliente não encontrado" }, statusPdf);
    }
    if (caminho === "/clientes") {
      return json({ clientes: [{ id: 7, nome: "Senador" }, { id: 8, nome: "Renan" }], total: 2 });
    }
    if (caminho === "/configuracoes") return json({});
    if (caminho.startsWith("/contas-financeiras")) return json({ data: [], total: 0 });
    return json([]);
  });
  return pdfs;
}

async function abrirExtrato(page: Page) {
  await page.getByRole("button", { name: "Relatórios" }).click();
  await page.getByRole("menuitem", { name: "Extrato do cliente" }).click();
  const dialog = page.getByRole("dialog", { name: "Extrato do cliente" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function escolherCliente(page: Page, nome: string) {
  await page.getByRole("combobox", { name: "Cliente", exact: true }).click();
  await page.getByRole("option", { name: nome }).click();
}

for (const rota of ["/contas-a-receber", "/financeiro"]) {
  test(`baixa o extrato de todo o histórico em ${rota}`, async ({ page }) => {
    const pdfs = await simularApi(page);
    await page.goto(rota);
    const dialog = await abrirExtrato(page);
    const baixar = dialog.getByRole("button", { name: "Baixar PDF" });
    await expect(baixar).toBeDisabled();

    await escolherCliente(page, "Senador");
    const download = page.waitForEvent("download");
    await baixar.click();
    expect((await download).suggestedFilename()).toBe("extrato-cliente-7.pdf");
    expect(Object.fromEntries(pdfs[0].searchParams)).toEqual({ cliente_id: "7" });
  });
}

test("manda o período e bloqueia data inicial maior que a final", async ({ page }) => {
  const pdfs = await simularApi(page);
  await page.goto("/contas-a-receber");
  const dialog = await abrirExtrato(page);
  await escolherCliente(page, "Renan");
  const datas = dialog.locator('input[type="date"]');
  const baixar = dialog.getByRole("button", { name: "Baixar PDF" });

  await datas.nth(0).fill("2026-12-31");
  await datas.nth(1).fill("2026-12-01");
  await expect(dialog.getByRole("alert")).toHaveText(/data inicial não pode ser maior/i);
  await expect(baixar).toBeDisabled();

  await datas.nth(0).fill("2026-11-01");
  await expect(dialog.getByText(/entra como saldo anterior/)).toBeVisible();
  await baixar.click();
  await expect.poll(() => pdfs.length).toBe(1);
  expect(Object.fromEntries(pdfs[0].searchParams)).toEqual({
    cliente_id: "8",
    data_inicial: "2026-11-01",
    data_final: "2026-12-01",
  });
});

test("mostra o erro do servidor", async ({ page }) => {
  await simularApi(page, 404);
  await page.goto("/contas-a-receber");
  const dialog = await abrirExtrato(page);
  await escolherCliente(page, "Senador");
  await dialog.getByRole("button", { name: "Baixar PDF" }).click();
  await expect(page.getByText("Cliente não encontrado")).toBeVisible();
});
