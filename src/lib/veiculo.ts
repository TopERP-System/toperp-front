/**
 * Veículo do transporte (task 025): placa, UF da placa e código ANTT (RNTRC).
 * Mesmas regras do backend (`common/utils/veiculo.util.ts`).
 */
import { isValidBrazilUf } from "./brazil-uf";

/** Placa antiga (ABC1234) ou Mercosul (ABC1D23), já normalizada. */
const PLACA_REGEX = /^[A-Z]{3}\d[A-Z0-9]\d{2}$/;

/** Maiúsculas, sem hífen nem espaço, no máximo 7 caracteres (para digitação). */
export function normalizarPlaca(valor: string | null | undefined): string {
  return String(valor ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 7);
}

export function placaValida(placa: string | null | undefined): boolean {
  return PLACA_REGEX.test(normalizarPlaca(placa));
}

/** Mensagem de erro da placa + UF, ou null quando está tudo certo (vazio é válido). */
export function erroPlacaEUf(placa: string | null | undefined, uf: string | null | undefined): string | null {
  const p = normalizarPlaca(placa);
  if (!p) return uf?.trim() ? "Informe a placa ou limpe a UF da placa." : null;
  if (!PLACA_REGEX.test(p)) return "Placa inválida: use ABC1234 ou ABC1D23.";
  if (!isValidBrazilUf(uf)) return "Informe a UF da placa.";
  return null;
}

/** Sugestões para o tipo do veículo e da carroceria (o campo aceita outro texto). */
export const TIPOS_VEICULO = ["Truck", "Toco", "Carreta", "Bitrem", "VUC", "3/4", "Van", "Utilitário"] as const;
export const TIPOS_CARROCERIA = ["Fechada/Baú", "Aberta", "Graneleira", "Sider", "Refrigerada", "Tanque"] as const;
