import { RelatorioPeriodoFinanceiro } from "@/components/reports/RelatorioPeriodoFinanceiro";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Cliente } from "@/services/clientes.service";
import { pedidosService } from "@/services/pedidos.service";
import { Download, Loader2, Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientes: Cliente[];
  defaultClienteId?: number | null;
};

/** Extrato do cliente em conta corrente (task 029): vendas somam, pagamentos abatem. */
export function ExtratoClienteDialog({
  open,
  onOpenChange,
  clientes,
  defaultClienteId,
}: Props) {
  const [clienteId, setClienteId] = useState("");
  const [dataInicial, setDataInicial] = useState("");
  const [dataFinal, setDataFinal] = useState("");
  const [carregando, setCarregando] = useState<"baixar" | "imprimir" | null>(null);

  // Só ao abrir, para não apagar o que o usuário mudar no diálogo
  useEffect(() => {
    if (!open) return;
    setClienteId(defaultClienteId ? String(defaultClienteId) : "");
    setDataInicial("");
    setDataFinal("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const periodoInvalido = !!dataInicial && !!dataFinal && dataInicial > dataFinal;
  const desabilitado = !clienteId || periodoInvalido || carregando !== null;

  const gerar = async (acao: "baixar" | "imprimir") => {
    setCarregando(acao);
    try {
      await pedidosService.extratoClientePdf(
        {
          cliente_id: Number(clienteId),
          data_inicial: dataInicial || undefined,
          data_final: dataFinal || undefined,
        },
        acao,
      );
      if (acao === "baixar") toast.success("PDF baixado.");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao gerar o extrato.");
    } finally {
      setCarregando(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Extrato do cliente</DialogTitle>
          <DialogDescription>
            Vendas e pagamentos em ordem de data, com o total que o cliente devia depois de cada
            lançamento.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label htmlFor="extrato-cliente">Cliente</Label>
            <Select value={clienteId} onValueChange={setClienteId}>
              <SelectTrigger id="extrato-cliente">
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

          <div className="space-y-2 rounded-xl border border-border/80 bg-muted/30 p-4">
            <RelatorioPeriodoFinanceiro
              dataInicial={dataInicial}
              dataFinal={dataFinal}
              onDataInicial={setDataInicial}
              onDataFinal={setDataFinal}
            />
            {periodoInvalido ? (
              <p role="alert" className="text-xs text-destructive">
                A data inicial não pode ser maior que a data final.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {dataInicial
                  ? "O que o cliente já devia antes da data inicial entra como saldo anterior."
                  : "Deixe vazio para todo o histórico."}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="relatorioPrimary"
              className="flex-1 gap-2"
              disabled={desabilitado}
              onClick={() => gerar("baixar")}
            >
              {carregando === "baixar" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Baixar PDF
            </Button>
            <Button
              type="button"
              variant="relatorioSecondary"
              className="flex-1 gap-2"
              disabled={desabilitado}
              onClick={() => gerar("imprimir")}
            >
              {carregando === "imprimir" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Printer className="h-4 w-4" />
              )}
              Abrir para imprimir
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
