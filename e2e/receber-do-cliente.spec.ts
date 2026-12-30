import { expect, test, type Page } from "@playwright/test";

/**
 * Receber do cliente (task 030): um valor só, abatido do vencimento mais antigo ao mais novo.
 * API simulada: não precisa de backend nem de credenciais.
 */

const CONTAS = [
  { conta_id: 1, pedido_id: 68, numero: "VEND-2026-00068", data_vencimento: "2026-11-26", em_aberto: 2754 },
  { conta_id: 2, pedido_id: 69, numero: "VEND-2026-00069", data_vencimento: "2026-11-27", em_aberto: 5700 },
  { conta_id: 3, pedido_id: 67, numero: "VEND-2026-00067", data_vencimento: "2026-11-30", em_aberto: 7614 },
];

function dividir(valor: number, contas = CONTAS) {
  let resto = valor;
  const linhas = contas.map((c) => {
    const abate = Math.min(resto, c.em_aberto);
    resto -= abate;
    return { ...c, valor: abate, fica_devendo: c.em_aberto - abate };
  });
  const total = contas.reduce((s, c) => s + c.em_aberto, 0);
  return { total_em_aberto: total, valor, fica_devendo: Math.max(0, total - valor), excedente: resto, linhas };
}

function tokenFalso(): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${b64({ alg: "none" })}.${b64({ sub: "u1", email: "teste@e2e.com", role: "ADMIN", schema_name: "t_e2e", exp })}.x`;
}

async function simularApi(page: Page, opcoes: { conflito?: boolean } = {}) {
  const recebimentos: any[] = [];
  await page.addInitScript((token) => {
    localStorage.setItem("access_token", token);
    localStorage.setItem(
      "user",
      JSON.stringify({ id: "u1", email: "teste@e2e.com", nome: "Teste", role: "ADMIN", ativo: true }),
    );
  }, tokenFalso());
  await page.route(/\/api\/v1\//, (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const caminho = url.pathname.replace(/^.*\/api\/v1/, "");
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (caminho === "/contas-financeiras/receber/cliente/7/previa") {
      return json(dividir(Number(url.searchParams.get("valor"))));
    }
    if (caminho === "/contas-financeiras/receber/cliente/8/previa") return json(dividir(0, []));
    if (caminho === "/contas-financeiras/receber/cliente/7/pagamentos") {
      recebimentos.push(req.postDataJSON());
      return opcoes.conflito
        ? json({ message: "As contas deste cliente mudaram depois da prévia." }, 409)
        : json(dividir(req.postDataJSON().valor), 201);
    }
    if (caminho === "/clientes") {
      return json({ clientes: [{ id: 7, nome: "Agromais" }, { id: 8, nome: "Renan" }], total: 2 });
    }
    if (caminho.startsWith("/contas-bancarias")) {
      return json({ contas: [{ id: 4, nome: "Sicoob", ativo: true }, { id: 5, nome: "Antigo", ativo: false }], total: 2 });
    }
    if (caminho === "/configuracoes") return json({});
    if (caminho.startsWith("/contas-financeiras")) return json({ data: [], total: 0 });
    return json([]);
  });
  await page.goto("/contas-a-receber");
  await page.getByRole("button", { name: "Receber do cliente" }).click();
  const dialog = page.getByRole("dialog", { name: "Receber do cliente" });
  await expect(dialog).toBeVisible();
  return { recebimentos, dialog, confirmar: dialog.getByRole("button", { name: "Confirmar recebimento" }) };
}

async function escolher(page: Page, campo: string, opcao: string) {
  await page.getByRole("combobox", { name: campo }).click();
  await page.getByRole("option", { name: opcao, exact: true }).click();
}

test("mostra a divisão e grava exatamente o que foi mostrado", async ({ page }) => {
  const { dialog, confirmar, recebimentos } = await simularApi(page);
  await escolher(page, "Cliente", "Agromais");
  await expect(dialog.getByText("Deve hoje R$ 16.068,00")).toBeVisible();
  await expect(confirmar).toBeDisabled();

  await dialog.getByLabel("Valor recebido").fill("10000");
  const linha = (n: string) => dialog.getByRole("row", { name: new RegExp(n) });
  await expect(linha("00068")).toContainText("Quitada");
  await expect(linha("00069")).toContainText("Quitada");
  await expect(linha("00067")).toContainText(/R\$\s1\.546,00.*R\$\s6\.068,00/);
  await expect(confirmar).toBeDisabled();

  await escolher(page, "Forma de pagamento", "Pix");
  await page.getByRole("combobox", { name: "Conta bancária (opcional)" }).click();
  await expect(page.getByRole("option", { name: "Antigo" })).toHaveCount(0);
  await page.getByRole("option", { name: "Sicoob" }).click();
  await dialog.getByLabel("Data do pagamento").fill("2026-12-28");
  await page.screenshot({ path: test.info().outputPath("receber.png") });
  await confirmar.click();
  await expect(page.getByText(/ainda deve R\$\s6\.068,00/)).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(recebimentos).toEqual([
    {
      valor: 10000,
      data_pagamento: "2026-12-28",
      forma_pagamento: "PIX",
      conta_bancaria_id: 4,
      divisao: [
        { conta_id: 1, valor: 2754 },
        { conta_id: 2, valor: 5700 },
        { conta_id: 3, valor: 1546 },
      ],
    },
  ]);
});

test("bloqueia valor maior que a dívida e não oferece cheque", async ({ page }) => {
  const { dialog, confirmar } = await simularApi(page);
  await escolher(page, "Cliente", "Agromais");
  await page.getByRole("combobox", { name: "Forma de pagamento" }).click();
  await expect(page.getByRole("option", { name: "Cheque" })).toHaveCount(0);
  await page.getByRole("option", { name: "Pix" }).click();
  await dialog.getByLabel("Valor recebido").fill("16068.01");
  await expect(dialog.getByRole("alert")).toContainText(/passa em R\$\s0,01/);
  await expect(confirmar).toBeDisabled();
  await dialog.getByLabel("Valor recebido").fill("16068");
  await expect(confirmar).toBeEnabled();
});

test("cliente sem contas em aberto", async ({ page }) => {
  const { dialog, confirmar } = await simularApi(page);
  await escolher(page, "Cliente", "Renan");
  await expect(dialog.getByText("Este cliente não tem contas em aberto.")).toBeVisible();
  await expect(confirmar).toBeDisabled();
});

test("se as contas mudaram, avisa e mantém a janela aberta", async ({ page }) => {
  const { dialog, confirmar } = await simularApi(page, { conflito: true });
  await escolher(page, "Cliente", "Agromais");
  await escolher(page, "Forma de pagamento", "Pix");
  await dialog.getByLabel("Valor recebido").fill("100");
  await confirmar.click();
  await expect(page.getByText(/mudaram depois da prévia/)).toBeVisible();
  await expect(dialog).toBeVisible();
});

test("cabe na tela do celular", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const { dialog } = await simularApi(page);
  await escolher(page, "Cliente", "Agromais");
  await dialog.getByLabel("Valor recebido").fill("3000");
  await expect(dialog.getByText("Quitada")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("celular.png") });
  expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
});
