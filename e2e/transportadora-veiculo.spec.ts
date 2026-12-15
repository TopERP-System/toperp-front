import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Cadastro da transportadora: veículo padrão e código ANTT — task 025.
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

async function preencherBasico(page: Page) {
  await page.goto("/transportadoras");
  await page.getByRole("button", { name: "Nova Transportadora" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("Nome da transportadora").fill("Celso Silas Alvino da Silva");
  await dialog.getByPlaceholder("Ex.: João Silva").fill("Celso");
  await dialog.getByPlaceholder("(00) 00000-0000").fill("35999990000");
  await dialog.getByPlaceholder("exemplo@email.com").fill("celso@teste.com");
  return dialog;
}

test.describe("transportadora: veículo e código ANTT (task 025)", () => {
  test("envia placa normalizada, UF da placa, ANTT e os dados extras", async ({ page }) => {
    const api = await simularApi(page);
    const dialog = await preencherBasico(page);

    await dialog.getByLabel("Placa do veículo").fill("tsw-6h88");
    await expect(dialog.getByLabel("Placa do veículo")).toHaveValue("TSW6H88");
    await dialog.getByLabel("UF da placa").fill("rn");
    await dialog.getByLabel("Código ANTT (RNTRC)").fill("012345678");
    await dialog.getByLabel("Tipo do veículo").fill("Truck");
    await dialog.getByLabel("Tipo de carroceria").fill("Fechada/Baú");
    await dialog.getByLabel("RENAVAM").fill("01483656648");
    await dialog.getByLabel("Capacidade de carga (kg)").fill("21000");

    await dialog.getByRole("button", { name: "Criar Transportadora" }).click();
    await expect.poll(() => api.enviados.length).toBe(1);
    expect(api.enviados[0]).toMatchObject({
      veiculo_placa: "TSW6H88",
      veiculo_uf: "RN",
      rntrc: "012345678",
      veiculo_tipo: "Truck",
      veiculo_carroceria: "Fechada/Baú",
      veiculo_renavam: "01483656648",
      veiculo_capacidade_kg: 21000,
    });
  });

  test("placa sem UF não salva", async ({ page }) => {
    const api = await simularApi(page);
    const dialog = await preencherBasico(page);

    await dialog.getByLabel("Placa do veículo").fill("ABC1234");
    await dialog.getByRole("button", { name: "Criar Transportadora" }).click();

    await expect(dialog.getByText("Informe a UF da placa.")).toBeVisible();
    expect(api.enviados).toHaveLength(0);
  });

  test("sem veículo: salva normalmente, com os campos vazios", async ({ page }) => {
    const api = await simularApi(page);
    const dialog = await preencherBasico(page);

    await dialog.getByRole("button", { name: "Criar Transportadora" }).click();
    await expect.poll(() => api.enviados.length).toBe(1);
    expect(api.enviados[0]).toMatchObject({ veiculo_placa: null, veiculo_uf: null, rntrc: null });
  });
});
