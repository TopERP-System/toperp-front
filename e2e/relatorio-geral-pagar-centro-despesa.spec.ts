import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Relatório geral de Contas a Pagar com o filtro de centro de despesa e com os
 * mesmos filtros da tela (task 027): a cliente confere pelo relatório o card
 * "Total a Pagar" que a tela mostra com os Filtros Avançados.
 * API simulada: não precisa de backend nem de credenciais.
 */

type Json = Record<string, unknown> | unknown[];

function tokenFalso(): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${b64({ alg: "none" })}.${b64({ sub: "u1", email: "teste@e2e.com", role: "ADMIN", schema_name: "t_e2e", exp })}.x`;
}

const ROCAS = [
  { id: 1, nome: "PDVERDE SOLUÇOES PROMOCIONAIS LTDA", ativo: true },
  { id: 2, nome: "MIB PRODUTOS GRAFICOS LTDA", ativo: true },
];
const TIPOS_DESPESA = [
  { id: 13, nome: "FACTURES" },
  { id: 14, nome: "ALUGUEL" },
];

interface ApiSimulada {
  /** Query strings das pré-visualizações do relatório geral (GET /contas-financeiras com limit=1). */
  previews: URLSearchParams[];
  /** URLs dos PDFs pedidos ao backend (baixar e imprimir). */
  pdfs: URL[];
}

async function simularApi(
  page: Page,
  sessionStorageInicial?: Record<string, unknown>,
): Promise<ApiSimulada> {
  const api: ApiSimulada = { previews: [], pdfs: [] };
  await page.addInitScript(
    ({ token, sessao }) => {
      localStorage.setItem("access_token", token);
      localStorage.setItem(
        "user",
        JSON.stringify({ id: "u1", email: "teste@e2e.com", nome: "Teste", role: "ADMIN", ativo: true }),
      );
      for (const [k, v] of Object.entries(sessao ?? {})) {
        sessionStorage.setItem(k, JSON.stringify(v));
      }
    },
    { token: tokenFalso(), sessao: sessionStorageInicial },
  );

  await page.route(/\/api\/v1\//, async (route: Route) => {
    const url = new URL(route.request().url());
    const caminho = url.pathname.replace(/^.*\/api\/v1/, "");
    const json = (body: Json, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

    if (caminho.startsWith("/relatorios/") && /\/(pdf|imprimir)$/.test(caminho)) {
      api.pdfs.push(url);
      return route.fulfill({ status: 200, contentType: "application/pdf", body: "%PDF-1.4 e2e" });
    }
    if (caminho === "/configuracoes") return json({ rotulo_roca: "Empresa" });
    if (caminho.endsWith("/rocas")) return json(ROCAS);
    if (caminho.endsWith("/tipos/opcoes")) return json(TIPOS_DESPESA);
    if (caminho === "/contas-bancarias") return json({ contas: [], total: 0 });
    if (caminho.startsWith("/fornecedor")) return json({ data: [], total: 0 });
    if (caminho === "/contas-financeiras" || caminho === "/contas-financeiras/agrupado") {
      if (url.searchParams.get("limit") === "1") api.previews.push(url.searchParams);
      return json({ data: [], total: 3 });
    }
    return json([]);
  });
  return api;
}

async function abrirRelatorioGeral(page: Page) {
  await page.getByRole("button", { name: "Relatórios" }).click();
  await page.getByRole("menuitem", { name: "Relatório geral" }).click();
  const dialog = page.getByRole("dialog", { name: "Relatório geral" });
  await expect(dialog).toBeVisible();
  return dialog;
}

const comboCentro = (dialog: ReturnType<Page["getByRole"]>) =>
  dialog.getByRole("combobox", { name: "Centro de despesa do relatório geral" });

/** Filtros Avançados como no print da cliente: empresa, centro, período por vencimento e status. */
const FILTROS_DA_TELA = {
  cpagar_filtros_v2: {
    rocaFilterId: 1,
    tipoDespesaFilterId: 13,
    campoDataFilter: "vencimento",
    dataInicialFilter: "2026-12-01",
    dataFinalFilter: "2026-12-31",
    statusFilter: "ABERTO",
  },
};

test.describe("relatório geral de contas a pagar — centro de despesa (task 027)", () => {
  test("abre com os mesmos filtros da tela e manda todos para a pré-visualização e o PDF", async ({ page }) => {
    const api = await simularApi(page, FILTROS_DA_TELA);
    await page.goto("/contas-a-pagar");
    const dialog = await abrirRelatorioGeral(page);

    await expect(comboCentro(dialog)).toHaveText("FACTURES");
    await expect(
      dialog.getByRole("combobox").filter({ hasText: "PDVERDE SOLUÇOES PROMOCIONAIS LTDA" }),
    ).toBeVisible();
    await expect(dialog.getByRole("radio", { name: "Data de vencimento" })).toBeChecked();
    // "Pendente" da tela (ABERTO) vira "Pendente" do relatório (PENDENTE)
    await expect(dialog.getByRole("radio", { name: "Pendente" })).toBeChecked();

    await expect
      .poll(() =>
        api.previews.some(
          (q) =>
            q.get("tipo_despesa_id") === "13" &&
            q.get("roca_id") === "1" &&
            q.get("status") === "PENDENTE" &&
            q.get("data_inicial") === "2026-12-01" &&
            q.get("data_final") === "2026-12-31",
        ),
      )
      .toBe(true);

    await dialog.getByRole("button", { name: "Baixar PDF" }).click();
    await expect.poll(() => api.pdfs.length).toBe(1);
    const pdf = api.pdfs[0];
    expect(pdf.pathname).toMatch(/\/relatorios\/contas-pagar\/geral\/pdf$/);
    expect(Object.fromEntries(pdf.searchParams)).toEqual({
      tipo_despesa_id: "13",
      roca_id: "1",
      campo_data: "vencimento",
      data_inicial: "2026-12-01",
      data_final: "2026-12-31",
      status: "PENDENTE",
    });
  });

  test("escolher o centro no dialog vai para o PDF e para a impressão", async ({ page }) => {
    const api = await simularApi(page);
    await page.goto("/contas-a-pagar");
    const dialog = await abrirRelatorioGeral(page);

    await expect(comboCentro(dialog)).toHaveText("Todos os centros de despesa");
    await comboCentro(dialog).click();
    await page.getByRole("option", { name: "ALUGUEL" }).click();

    await expect.poll(() => api.previews.some((q) => q.get("tipo_despesa_id") === "14")).toBe(true);

    await dialog.getByRole("button", { name: "Baixar PDF" }).click();
    await expect.poll(() => api.pdfs.length).toBe(1);
    expect(api.pdfs[0].searchParams.get("tipo_despesa_id")).toBe("14");

    const popup = page.waitForEvent("popup").catch(() => null);
    await dialog.getByRole("button", { name: "Abrir para imprimir" }).click();
    await expect.poll(() => api.pdfs.length).toBe(2);
    expect(api.pdfs[1].pathname).toMatch(/\/relatorios\/contas-pagar\/geral\/imprimir$/);
    expect(api.pdfs[1].searchParams.get("tipo_despesa_id")).toBe("14");
    await popup;
  });

  test("sem centro na tela nem no dialog não envia tipo_despesa_id", async ({ page }) => {
    const api = await simularApi(page);
    await page.goto("/contas-a-pagar");
    const dialog = await abrirRelatorioGeral(page);

    await dialog.getByRole("button", { name: "Baixar PDF" }).click();
    await expect.poll(() => api.pdfs.length).toBe(1);
    expect(api.pdfs[0].searchParams.has("tipo_despesa_id")).toBe(false);
    expect(api.previews.every((q) => !q.has("tipo_despesa_id"))).toBe(true);
  });

  test("período por pagamento e status Vencido da tela passam para o relatório", async ({ page }) => {
    const api = await simularApi(page, {
      cpagar_filtros_v2: {
        tipoDespesaFilterId: 13,
        campoDataFilter: "pagamento",
        statusFilter: "VENCIDO",
      },
    });
    await page.goto("/contas-a-pagar");
    const dialog = await abrirRelatorioGeral(page);

    await expect(dialog.getByRole("radio", { name: "Data de pagamento" })).toBeChecked();
    await expect(dialog.getByRole("radio", { name: "Vencido" })).toBeChecked();
    // Na listagem "Vencido" é pela data de vencimento, não pelo status gravado
    await expect
      .poll(() =>
        api.previews.some(
          (q) =>
            q.get("proximidade_vencimento") === "VENCIDA" &&
            !q.has("status") &&
            q.get("campo_data") === "pagamento",
        ),
      )
      .toBe(true);

    await dialog.getByRole("button", { name: "Baixar PDF" }).click();
    await expect.poll(() => api.pdfs.length).toBe(1);
    expect(api.pdfs[0].searchParams.get("status")).toBe("VENCIDO");
    expect(api.pdfs[0].searchParams.get("campo_data")).toBe("pagamento");
    expect(api.pdfs[0].searchParams.get("tipo_despesa_id")).toBe("13");
  });
});
