import { expect, test, type Page, type Route } from "@playwright/test";

/**
 * Frete padrão no cliente e modalidade do frete no pedido — task 004 (etapa 1).
 * API simulada: não precisa de backend nem de credenciais.
 */

type Json = Record<string, unknown> | unknown[];

function tokenFalso(): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return `${b64({ alg: "none" })}.${b64({ sub: "u1", email: "teste@e2e.com", role: "ADMIN", schema_name: "t_e2e", exp })}.x`;
}

const TRANSPORTADORAS = [
  {
    id: 3,
    nome: "Rápido Transportes LTDA",
    nome_fantasia: "Rápido Transportes",
    ativo: true,
    veiculo_placa: "TSW6H88",
    veiculo_uf: "RN",
    rntrc: "012345678",
  },
  { id: 4, nome: "Lenta Cargas", nome_fantasia: null, ativo: true },
];
const CLIENTES = [
  { id: 1, nome: "Cliente Com Frete", statusCliente: "ATIVO", tipoPessoa: "PESSOA_FISICA", cpf_cnpj: "" },
  { id: 2, nome: "Cliente Sem Frete", statusCliente: "ATIVO", tipoPessoa: "PESSOA_FISICA", cpf_cnpj: "" },
];
/** Pedido já salvo com placa própria, diferente do veículo padrão da transportadora 3. */
const PEDIDO_SALVO = {
  id: 10,
  numero_pedido: "PV-10",
  tipo: "VENDA",
  status: "ABERTO",
  cliente_id: 1,
  cliente: { id: 1, nome: "Cliente Com Frete" },
  transportadora_id: 3,
  modalidade_frete: 0,
  veiculo_placa: "ABC1D23",
  veiculo_uf: "MG",
  forma_pagamento: "PIX",
  data_pedido: "2026-12-10",
  subtotal: 0,
  desconto_valor: 0,
  desconto_percentual: 0,
  frete: 0,
  outras_taxas: 0,
  valor_total: 0,
  itens: [],
};
const CONDICAO_PIX = { id: 9, descricao: "À vista", forma_pagamento: "PIX", parcelado: false, padrao: true };

async function simularApi(page: Page) {
  const criados: Record<string, unknown>[] = [];
  await page.addInitScript((token) => {
    localStorage.setItem("access_token", token);
    localStorage.setItem(
      "user",
      JSON.stringify({ id: "u1", email: "teste@e2e.com", nome: "Teste", role: "ADMIN", ativo: true }),
    );
  }, tokenFalso());

  await page.route(/\/api\/v1\//, async (route: Route) => {
    const req = route.request();
    const url = new URL(req.url());
    const caminho = url.pathname.replace(/^.*\/api\/v1/, "");
    const json = (body: Json, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

    if (caminho === "/transportadoras") {
      return json({ transportadoras: TRANSPORTADORAS, total: TRANSPORTADORAS.length, page: 1, limit: 100 });
    }
    if (caminho === "/clientes" && req.method() === "POST") {
      const body = req.postDataJSON() as Record<string, unknown>;
      criados.push(body);
      return json({ id: 50, ...body }, 201);
    }
    if (caminho === "/clientes") return json({ data: CLIENTES, total: CLIENTES.length });
    const dados = /^\/clientes\/(\d+)\/dados-pedido$/.exec(caminho);
    if (dados) {
      const id = Number(dados[1]);
      return json({
        cliente: { id, nome: CLIENTES.find((c) => c.id === id)?.nome, cpf_cnpj: "", limite_credito: null },
        condicao_pagamento_padrao: CONDICAO_PIX,
        condicoes_pagamento: [CONDICAO_PIX],
        transportadora_padrao: id === 1 ? { id: 3, nome: "Rápido Transportes" } : null,
        modalidade_frete_padrao: id === 1 ? 0 : null,
      });
    }
    if (/^\/clientes\/\d+\/limite-credito$/.test(caminho)) {
      return json({ limite_total: null, valor_utilizado: 0, valor_disponivel: null, ultrapassou_limite: false });
    }
    if (caminho === "/pedidos/10") return json(PEDIDO_SALVO);
    if (caminho === "/configuracoes") return json({ rotulo_roca: "Empresa" });
    return json([]);
  });
  return { criados };
}

/** Cliente do pedido: campo de busca (ParceiroCombobox), não mais um select. */
async function escolherCliente(page: Page, nome: string) {
  const campo = page.locator('input[role="combobox"]').first();
  await campo.click();
  await campo.fill(nome);
  await page.getByRole("option", { name: nome }).click();
}

test.describe("frete padrão do cliente", () => {
  test("novo cliente: envia modalidade e transportadora padrão", async ({ page }) => {
    const api = await simularApi(page);
    await page.goto("/clientes/novo");

    await page.getByPlaceholder("Nome do cliente").fill("Cliente E2E Frete");
    await page.getByRole("combobox", { name: "Modalidade do frete padrão" }).click();
    await page.getByRole("option", { name: "Por conta do destinatário (FOB)" }).click();
    await page.getByRole("combobox", { name: "Transportadora padrão" }).click();
    await page.getByRole("option", { name: "Rápido Transportes" }).click();

    await page.getByRole("button", { name: "Criar Cliente" }).first().click();
    await expect.poll(() => api.criados.length).toBe(1);
    expect(api.criados[0]).toMatchObject({ transportadora_padrao_id: 3, modalidade_frete_padrao: 1 });
  });

  test("sem transporte limpa e desabilita a transportadora no cadastro", async ({ page }) => {
    await simularApi(page);
    await page.goto("/clientes/novo");

    const transportadora = page.getByRole("combobox", { name: "Transportadora padrão" });
    await transportadora.click();
    await page.getByRole("option", { name: "Lenta Cargas" }).click();
    await page.getByRole("combobox", { name: "Modalidade do frete padrão" }).click();
    await page.getByRole("option", { name: "Sem transporte" }).click();

    await expect(transportadora).toHaveText(/Nenhuma/);
    await expect(transportadora).toBeDisabled();
  });
});

test.describe("pedido novo puxa o frete do cliente", () => {
  test("preenche pelo cliente, acompanha a troca de cliente e respeita 'sem transporte'", async ({ page }) => {
    await simularApi(page);
    await page.goto("/pedidos/novo");

    await escolherCliente(page, "Cliente Com Frete");

    const modalidade = page.getByRole("combobox", { name: "Modalidade do frete do pedido" });
    const transportadora = page.getByRole("combobox", { name: "Transportadora do pedido" });
    await expect(modalidade).toHaveText(/Por conta do remetente \(CIF\)/);
    await expect(transportadora).toHaveText(/Rápido Transportes/);

    // Cliente sem padrão: campos que o usuário não mexeu acompanham (ficam vazios)
    await escolherCliente(page, "Cliente Sem Frete");
    await expect(modalidade).toHaveText(/Não definida/);
    await expect(transportadora).toHaveText(/Selecione uma transportadora/);

    // Exceção feita pelo usuário + sem transporte: transportadora sai e fica desabilitada
    await transportadora.click();
    await page.getByRole("option", { name: "Lenta Cargas" }).click();
    await modalidade.click();
    await page.getByRole("option", { name: "Sem transporte" }).click();
    await expect(transportadora).toBeDisabled();
    await expect(transportadora).toHaveText(/Sem transporte/);
  });

  test("valor alterado pelo usuário não é sobrescrito ao trocar de cliente", async ({ page }) => {
    await simularApi(page);
    await page.goto("/pedidos/novo");

    await escolherCliente(page, "Cliente Sem Frete");
    const transportadora = page.getByRole("combobox", { name: "Transportadora do pedido" });
    await transportadora.click();
    await page.getByRole("option", { name: "Lenta Cargas" }).click();

    await escolherCliente(page, "Cliente Com Frete");

    // Transportadora escolhida pelo usuário fica; a modalidade (não mexida) vem do cliente
    await expect(transportadora).toHaveText(/Lenta Cargas/);
    await expect(page.getByRole("combobox", { name: "Modalidade do frete do pedido" })).toHaveText(
      /Por conta do remetente \(CIF\)/,
    );
  });
});

test.describe("pedido: placa do veículo (task 025)", () => {
  test("vem do veículo padrão da transportadora, troca junto e some em 'sem transporte'", async ({ page }) => {
    await simularApi(page);
    await page.goto("/pedidos/novo");

    await escolherCliente(page, "Cliente Com Frete");

    const placa = page.getByLabel("Placa do veículo");
    const uf = page.getByLabel("UF da placa");
    // Transportadora padrão do cliente traz o veículo padrão dela
    await expect(placa).toHaveValue("TSW6H88");
    await expect(uf).toHaveValue("RN");

    // Placa trocada só neste pedido: digitada com hífen e minúscula, fica normalizada
    await placa.fill("abc-1d23");
    await expect(placa).toHaveValue("ABC1D23");

    // Outra transportadora (sem veículo padrão): a placa acompanha
    const transportadora = page.getByRole("combobox", { name: "Transportadora do pedido" });
    await transportadora.click();
    await page.getByRole("option", { name: "Lenta Cargas" }).click();
    await expect(placa).toHaveValue("");
    await expect(uf).toHaveValue("");

    // Sem transporte: não há veículo
    await page.getByRole("combobox", { name: "Modalidade do frete do pedido" }).click();
    await page.getByRole("option", { name: "Sem transporte" }).click();
    await expect(placa).toBeHidden();
  });

  test("pedido salvo mantém a própria placa; trocar a transportadora traz a do cadastro", async ({ page }) => {
    await simularApi(page);
    await page.goto("/pedidos/10/editar");

    const placa = page.getByLabel("Placa do veículo");
    await expect(placa).toHaveValue("ABC1D23");
    await expect(page.getByLabel("UF da placa")).toHaveValue("MG");

    const transportadora = page.getByRole("combobox", { name: "Transportadora do pedido" });
    await transportadora.click();
    await page.getByRole("option", { name: "Lenta Cargas" }).click();
    await expect(placa).toHaveValue("");
    await transportadora.click();
    await page.getByRole("option", { name: "Rápido Transportes LTDA" }).click();
    await expect(placa).toHaveValue("TSW6H88");
  });
});
