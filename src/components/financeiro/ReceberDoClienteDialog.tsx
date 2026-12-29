import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toYMD } from "@/lib/contas-financeiras-listagem";
import { formatCurrency } from "@/lib/utils";
import type { Cliente } from "@/services/clientes.service";
import { financeiroService, type ReceberClienteDto } from "@/services/financeiro.service";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DollarSign, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientes: Cliente[];
  contasBancarias: { id: number; nome: string }[];
  defaultClienteId?: number | null;
};

/** Sem cheque: dividido em várias contas, viraria vários cheques. */
const FORMAS: { value: ReceberClienteDto["forma_pagamento"]; label: string }[] = [
  { value: "PIX", label: "Pix" },
  { value: "DINHEIRO", label: "Dinheiro" },
  { value: "TRANSFERENCIA", label: "Transferência" },
  { value: "BOLETO", label: "Boleto" },
  { value: "CARTAO_CREDITO", label: "Cartão de crédito" },
  { value: "CARTAO_DEBITO", label: "Cartão de débito" },
];
const SEM_BANCO = "nenhuma";

const dataBR = (ymd: string | null) => (ymd ? ymd.split("-").reverse().join("/") : "—");

/** Um valor só, abatido do vencimento mais antigo para o mais novo (task 030). */
export function ReceberDoClienteDialog({
  open,
  onOpenChange,
  clientes,
  contasBancarias,
  defaultClienteId,
}: Props) {
  const queryClient = useQueryClient();
  const [clienteId, setClienteId] = useState("");
  const [data, setData] = useState("");
  const [valorTexto, setValorTexto] = useState("");
  const [forma, setForma] = useState("");
  const [bancoId, setBancoId] = useState(SEM_BANCO);

  // Só ao abrir, para não apagar o que o usuário mudar no diálogo
  useEffect(() => {
    if (!open) return;
    setClienteId(defaultClienteId ? String(defaultClienteId) : "");
    setData(toYMD(new Date()));
    setValorTexto("");
    setForma("");
    setBancoId(SEM_BANCO);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const valor = Math.round((Number(valorTexto) || 0) * 100) / 100;
  const [valorPrevia, setValorPrevia] = useState(0);
  useEffect(() => {
    const espera = setTimeout(() => setValorPrevia(Math.max(0, valor)), 300);
    return () => clearTimeout(espera);
  }, [valor]);

  const chavePrevia = ["contas-financeiras", "receber-cliente", clienteId];
  const {
    data: previa,
    isFetching,
    error: erroPrevia,
  } = useQuery({
    queryKey: [...chavePrevia, valorPrevia],
    queryFn: () => financeiroService.previaReceberCliente(Number(clienteId), valorPrevia),
    enabled: open && !!clienteId,
    // Mantém a tabela ao digitar o valor, mas nunca mostra as contas de outro cliente
    placeholderData: (anterior, consulta) =>
      consulta?.queryKey[2] === clienteId ? keepPreviousData(anterior) : undefined,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  const previaEmDia = !!previa && !isFetching && valorPrevia === valor;
  const excedente = previaEmDia ? previa.excedente : 0;

  const receber = useMutation({
    mutationFn: () =>
      financeiroService.receberDoCliente(Number(clienteId), {
        valor,
        data_pagamento: data,
        forma_pagamento: forma as ReceberClienteDto["forma_pagamento"],
        ...(bancoId !== SEM_BANCO ? { conta_bancaria_id: Number(bancoId) } : {}),
        divisao: (previa?.linhas ?? [])
          .filter((l) => l.valor > 0)
          .map(({ conta_id, valor }) => ({ conta_id, valor })),
      }),
    onSuccess: (r) => {
      toast.success(
        r.fica_devendo > 0
          ? `Recebimento registrado. O cliente ainda deve ${formatCurrency(r.fica_devendo)}.`
          : "Recebimento registrado. O cliente não deve mais nada.",
      );
      onOpenChange(false);
      for (const queryKey of [
        ["contas-financeiras"],
        ["conta-financeira"],
        ["conta-financeira-detalhe"],
        ["contas-receber"],
        ["pedidos"],
        ["dashboard"],
        ["dashboard-receber"],
        ["dashboard-resumo-financeiro"],
      ]) {
        queryClient.invalidateQueries({ queryKey });
      }
    },
    onError: (e: unknown) => {
      toast.error(e instanceof Error ? e.message : "Erro ao registrar o recebimento.");
      queryClient.invalidateQueries({ queryKey: chavePrevia });
    },
  });

  const podeConfirmar =
    previaEmDia && valor > 0 && !excedente && !!data && !!forma && !receber.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => !receber.isPending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Receber do cliente</DialogTitle>
          <DialogDescription>
            O valor abate das contas em aberto, do vencimento mais antigo para o mais novo.
          </DialogDescription>
        </DialogHeader>

        <form
          className="min-w-0 space-y-4 pt-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (podeConfirmar) receber.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="receber-cliente">Cliente</Label>
            <Select value={clienteId} onValueChange={setClienteId}>
              <SelectTrigger id="receber-cliente">
                <SelectValue placeholder="Selecione o cliente" />
              </SelectTrigger>
              <SelectContent className="max-h-[280px]">
                {clientes.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    {c.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="receber-data">Data do pagamento</Label>
              <Input
                id="receber-data"
                type="date"
                value={data}
                onChange={(e) => setData(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="receber-valor">Valor recebido</Label>
              <Input
                id="receber-valor"
                type="number"
                step="0.01"
                min="0"
                placeholder="0,00"
                value={valorTexto}
                onChange={(e) => setValorTexto(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="receber-forma">Forma de pagamento</Label>
              <Select value={forma} onValueChange={setForma}>
                <SelectTrigger id="receber-forma">
                  <SelectValue placeholder="Selecione a forma" />
                </SelectTrigger>
                <SelectContent>
                  {FORMAS.map((f) => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="receber-banco">Conta bancária (opcional)</Label>
              <Select value={bancoId} onValueChange={setBancoId}>
                <SelectTrigger id="receber-banco">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-[280px]">
                  <SelectItem value={SEM_BANCO}>Nenhuma</SelectItem>
                  {contasBancarias.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {!clienteId ? null : erroPrevia ? (
            <p role="alert" className="text-sm text-destructive">
              {erroPrevia instanceof Error ? erroPrevia.message : "Erro ao buscar as contas."}
            </p>
          ) : !previa ? (
            <div className="flex justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : previa.linhas.length === 0 ? (
            <p className="rounded-lg border p-4 text-center text-sm text-muted-foreground">
              Este cliente não tem contas em aberto.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="max-h-64 overflow-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Conta</TableHead>
                      <TableHead>Vencimento</TableHead>
                      <TableHead className="text-right">Em aberto</TableHead>
                      <TableHead className="text-right">Abate</TableHead>
                      <TableHead className="text-right">Fica devendo</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {previa.linhas.map((l) => (
                      <TableRow
                        key={l.conta_id}
                        className={l.valor > 0 ? undefined : "text-muted-foreground"}
                      >
                        <TableCell className="whitespace-nowrap">{l.numero}</TableCell>
                        <TableCell>{dataBR(l.data_vencimento)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          {formatCurrency(l.em_aberto)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right font-medium text-green-700">
                          {l.valor > 0 ? formatCurrency(l.valor) : "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          {l.valor > 0 && l.fica_devendo === 0
                            ? "Quitada"
                            : formatCurrency(l.fica_devendo)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {excedente > 0 ? (
                <p role="alert" className="text-sm text-destructive">
                  O valor passa em {formatCurrency(excedente)} do que o cliente deve (
                  {formatCurrency(previa.total_em_aberto)}).
                </p>
              ) : (
                <p className="text-sm">
                  Deve hoje <strong>{formatCurrency(previa.total_em_aberto)}</strong>
                  {valor > 0 && (
                    <>
                      {" · "}depois deste recebimento{" "}
                      <strong>{formatCurrency(previa.fica_devendo)}</strong>
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              disabled={receber.isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" className="gap-2" disabled={!podeConfirmar}>
              {receber.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <DollarSign className="h-4 w-4" />
              )}
              Confirmar recebimento
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
