/**
 * Status do dialog "Relatório geral" de Contas a Pagar a partir do status dos
 * Filtros Avançados (ou da aba) da tela — task 027.
 *
 * A tela e o relatório usam códigos diferentes para a mesma coisa:
 * - "Pendente" da tela é ABERTO; no relatório, PENDENTE (os dois incluem PENDENTE/ABERTO);
 * - "Aberto" da tela é PARCIAL; no relatório, PAGO_PARCIAL;
 * - QUITADO → PAGO_TOTAL; VENCIDO → VENCIDO (vencimento antes de hoje, em aberto).
 * "Vence hoje" não tem opção no relatório: fica "Todos".
 */
const STATUS_TELA_PARA_RELATORIO: Record<string, string> = {
  ABERTO: "PENDENTE",
  PENDENTE: "PENDENTE",
  PARCIAL: "PAGO_PARCIAL",
  PAGO_PARCIAL: "PAGO_PARCIAL",
  QUITADO: "PAGO_TOTAL",
  PAGO_TOTAL: "PAGO_TOTAL",
  VENCIDO: "VENCIDO",
  CANCELADO: "CANCELADO",
};

export function statusRelatorioGeralDaTela(
  statusFilter: string | null | undefined,
  activeTab: string | null | undefined,
): string {
  const daTela = statusFilter || (activeTab && activeTab !== "Todos" ? activeTab : "");
  return STATUS_TELA_PARA_RELATORIO[String(daTela).toUpperCase()] ?? "Todos";
}

/**
 * Parâmetros de status da pré-visualização (GET /contas-financeiras) para o status
 * escolhido no relatório. "Vencido" na listagem é pela data, não pelo status gravado.
 */
export function statusPreviewRelatorioGeral(status: string): {
  status?: string;
  proximidade_vencimento?: "VENCIDA";
} {
  if (!status || status === "Todos") return {};
  if (status === "VENCIDO") return { proximidade_vencimento: "VENCIDA" };
  return { status };
}
