import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Task 026: o cadastro de transportadora não salvava e não dizia nada quando o documento não tinha
 * 14 dígitos (ex.: CPF de motorista autônomo). Agora aceita CPF ou CNPJ e todo erro aparece.
 * API simulada: não precisa de backend nem de credenciais.
 */

type Json = Record<string, unknown> | unknown[];

function tokenFalso(): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${b64({ alg: "none" })}.${b64({ sub: "u1", email: "teste@e2e.com", role: "ADMIN", schema_name: "t_e2e", exp })}.x`;
}

async function simularApi(page: Page) {
  const enviados: Record<string, unknown>[] = [];
  await page.addInitScript((token) => {
    localStorage.setItem("access_token", token);
    localStorage.setItem(
      "user",
      JSON.stringify({ id: "u1", email: "teste@e2e.com", nome: "Teste", role: "ADMIN", ativo: true }),
    );
  }, tokenFalso());

  await page.route(/\/api\/v1\//, async (route: Route) => {
    const req = route.request();
    const caminho = new URL(req.url()).pathname.replace(/^.*\/api\/v1/, "");
    const json = (body: Json, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

    if (caminho === "/transportadoras" && req.method() === "POST") {
      const body = req.postDataJSON() as Record<string, unknown>;
      enviados.push(body);
      return json({ id: 7, ativo: true, created_at: "2026-12-15", updated_at: "2026-12-15", ...body }, 201);
    }
    if (caminho === "/transportadoras") return json({ transportadoras: [], total: 0, page: 1, limit: 15 });
    if (caminho === "/configuracoes") return json({ rotulo_roca: "Empresa" });
    return json([]);
  });
  return { enviados };
}

async function abrirCadastro(page: Page) {
  await page.goto("/transportadoras");
  await page.getByRole("button", { name: "Nova Transportadora" }).first().click();
  return page.getByRole("dialog");
}

async function preencherBasico(page: Page) {
  const dialog = await abrirCadastro(page);
  await dialog.getByPlaceholder("Nome da transportadora").fill("Transportador Autônomo Teste");
  await dialog.getByPlaceholder("Ex.: João Silva").fill("Motorista");
  await dialog.getByPlaceholder("(00) 00000-0000").fill("35999990000");
  await dialog.getByPlaceholder("exemplo@email.com").fill("motorista@teste.com");
  return dialog;
}

test.describe("transportadora: CPF ou CNPJ e erros visíveis (task 026)", () => {
  test("motorista autônomo com CPF salva e manda só os dígitos", async ({ page }) => {
    const api = await simularApi(page);
    const dialog = await preencherBasico(page);

    await dialog.locator("#cnpj").fill("123.456.789-09");
    await expect(dialog.locator("#cnpj")).toHaveValue("123.456.789-09");
    await dialog.getByRole("button", { name: "Criar Transportadora" }).click();

    await expect.poll(() => api.enviados.length).toBe(1);
    expect(api.enviados[0].cnpj).toBe("12345678909");
  });

  test("CNPJ com 14 dígitos continua funcionando", async ({ page }) => {
    const api = await simularApi(page);
    const dialog = await preencherBasico(page);

    await dialog.locator("#cnpj").fill("12345678000190");
    await expect(dialog.locator("#cnpj")).toHaveValue("12.345.678/0001-90");
    await dialog.getByRole("button", { name: "Criar Transportadora" }).click();

    await expect.poll(() => api.enviados.length).toBe(1);
    expect(api.enviados[0].cnpj).toBe("12345678000190");
  });

  test("documento incompleto avisa e mostra o campo, em vez de não fazer nada", async ({ page }) => {
    const api = await simularApi(page);
    const dialog = await preencherBasico(page);

    await dialog.locator("#cnpj").fill("1234567800");
    await dialog.getByRole("button", { name: "Criar Transportadora" }).click();

    const erro = dialog.getByText("CPF/CNPJ incompleto: 10 dígitos. Informe 11 (CPF) ou 14 (CNPJ).");
    await expect(erro).toBeVisible();
    await expect(erro).toBeInViewport();
    await expect(dialog.locator("#cnpj")).toBeFocused();
    expect(api.enviados).toHaveLength(0);
  });

  test("nome curto também avisa", async ({ page }) => {
    const api = await simularApi(page);
    const dialog = await abrirCadastro(page);

    await dialog.getByPlaceholder("Nome da transportadora").fill("AB");
    await dialog.getByRole("button", { name: "Criar Transportadora" }).click();

    await expect(dialog.getByText("O nome deve ter pelo menos 3 caracteres.")).toBeVisible();
    expect(api.enviados).toHaveLength(0);
  });
});
