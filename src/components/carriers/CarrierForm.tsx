import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatCEP, formatDocument, formatTelefone } from '@/lib/validators';
import { erroPlacaEUf, normalizarPlaca, TIPOS_CARROCERIA, TIPOS_VEICULO } from '@/lib/veiculo';
import { CreateTransportadoraDto, Transportadora } from '@/types/carrier';
import { Building2, Circle, FileText, Hash, Info, Loader2, Mail, MapPin, Phone, Truck, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

/** Campos do veículo padrão e do código ANTT, como texto do formulário (task 025). */
interface VeiculoForm {
  rntrc: string;
  placa: string;
  uf: string;
  tipo: string;
  carroceria: string;
  renavam: string;
  capacidade: string;
}

const VEICULO_VAZIO: VeiculoForm = {
  rntrc: '',
  placa: '',
  uf: '',
  tipo: '',
  carroceria: '',
  renavam: '',
  capacidade: '',
};

function veiculoDaTransportadora(carrier?: Transportadora | null): VeiculoForm {
  if (!carrier) return VEICULO_VAZIO;
  return {
    rntrc: carrier.rntrc || '',
    placa: carrier.veiculo_placa || '',
    uf: carrier.veiculo_uf || '',
    tipo: carrier.veiculo_tipo || '',
    carroceria: carrier.veiculo_carroceria || '',
    renavam: carrier.veiculo_renavam || '',
    capacidade:
      carrier.veiculo_capacidade_kg != null ? String(carrier.veiculo_capacidade_kg) : '',
  };
}

/** Texto do formulário → payload. Vazio vira null, para limpar no backend. */
function veiculoParaPayload(v: VeiculoForm): Partial<CreateTransportadoraDto> {
  const texto = (s: string) => s.trim() || null;
  const capacidade = Number(v.capacidade.replace(/\./g, '').replace(',', '.'));
  return {
    rntrc: texto(v.rntrc),
    veiculo_placa: normalizarPlaca(v.placa) || null,
    veiculo_uf: texto(v.uf)?.toUpperCase() ?? null,
    veiculo_tipo: texto(v.tipo),
    veiculo_carroceria: texto(v.carroceria),
    veiculo_renavam: v.renavam.replace(/\D/g, '') || null,
    veiculo_capacidade_kg: v.capacidade.trim() && Number.isFinite(capacidade) ? capacidade : null,
  };
}

interface CarrierFormProps {
  /** Controla visibilidade do modal */
  isOpen: boolean;
  
  /** Callback ao fechar */
  onClose: () => void;
  
  /** Callback ao submeter formulário */
  onSubmit: (data: CreateTransportadoraDto) => void;
  
  /** Transportadora para edição (null = criação) */
  carrier?: Transportadora | null;
  
  /** Se está processando */
  isPending?: boolean;
}

export function CarrierForm({
  isOpen,
  onClose,
  onSubmit,
  carrier,
  isPending = false,
}: CarrierFormProps) {
  const [formData, setFormData] = useState<CreateTransportadoraDto & { contato?: string }>({
    nome: '',
    contato: '',
    nome_fantasia: '',
    cnpj: '',
    inscricao_estadual: '',
    telefone: '',
    email: '',
    cep: '',
    logradouro: '',
    numero: '',
    complemento: '',
    bairro: '',
    cidade: '',
    estado: '',
    ativo: true,
    observacoes: '',
  });

  const [nomeError, setNomeError] = useState<string>('');
  const [documentoError, setDocumentoError] = useState<string>('');
  const [contatoError, setContatoError] = useState<string>('');
  const [telefoneError, setTelefoneError] = useState<string>('');
  const [emailError, setEmailError] = useState<string>('');
  const [veiculo, setVeiculo] = useState<VeiculoForm>(VEICULO_VAZIO);
  const [veiculoError, setVeiculoError] = useState<string>('');

  useEffect(() => {
    setVeiculo(veiculoDaTransportadora(carrier));
    setVeiculoError('');
  }, [carrier, isOpen]);

  useEffect(() => {
    if (carrier) {
      setFormData({
        nome: carrier.nome || '',
        contato: carrier.contato || '',
        nome_fantasia: carrier.nome_fantasia || '',
        cnpj: carrier.cnpj || '',
        inscricao_estadual: carrier.inscricao_estadual || '',
        telefone: carrier.telefone || '',
        email: carrier.email || '',
        cep: carrier.cep || '',
        logradouro: carrier.logradouro || '',
        numero: carrier.numero || '',
        complemento: carrier.complemento || '',
        bairro: carrier.bairro || '',
        cidade: carrier.cidade || '',
        estado: carrier.estado || '',
        ativo: carrier.ativo ?? true,
        observacoes: carrier.observacoes || '',
      });
    } else {
      // Reset form
      setFormData({
        nome: '',
        contato: '',
        nome_fantasia: '',
        cnpj: '',
        inscricao_estadual: '',
        telefone: '',
        email: '',
        cep: '',
        logradouro: '',
        numero: '',
        complemento: '',
        bairro: '',
        cidade: '',
        estado: '',
        ativo: true,
        observacoes: '',
      });
    }
  }, [carrier, isOpen]);

  /**
   * Mostra o erro no campo, em toast, e rola até ele: o botão fica no fim de um modal com
   * rolagem e o campo com problema pode estar fora de vista (task 026).
   */
  const avisarErro = (
    campoId: string,
    mensagem: string,
    setErro?: (mensagem: string) => void,
  ) => {
    setErro?.(mensagem);
    toast.error(mensagem);
    const campo = document.getElementById(campoId);
    campo?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    campo?.focus({ preventScroll: true });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setNomeError('');
    setDocumentoError('');
    setContatoError('');
    setTelefoneError('');
    setEmailError('');
    setVeiculoError('');

    const nomeVal = (formData.nome || '').trim();
    if (nomeVal.length < 3) {
      avisarErro('nome', 'O nome deve ter pelo menos 3 caracteres.', setNomeError);
      return;
    }

    // CPF (transportador autônomo) ou CNPJ, opcional
    const documentoLimpo = (formData.cnpj || '').replace(/\D/g, '');
    if (documentoLimpo && documentoLimpo.length !== 11 && documentoLimpo.length !== 14) {
      avisarErro(
        'cnpj',
        `CPF/CNPJ incompleto: ${documentoLimpo.length} dígitos. Informe 11 (CPF) ou 14 (CNPJ).`,
        setDocumentoError,
      );
      return;
    }

    // Contato: obrigatório na criação, opcional na edição
    const contatoVal = (formData.contato || '').trim();
    if (!carrier && !contatoVal) {
      avisarErro('contato', 'O contato é obrigatório.', setContatoError);
      return;
    }
    if (contatoVal.length > 255) {
      avisarErro('contato', 'O contato deve ter entre 1 e 255 caracteres.', setContatoError);
      return;
    }

    // Telefone e e-mail: obrigatórios
    const telefoneVal = (formData.telefone || '').replace(/\D/g, '');
    if (telefoneVal.length < 10) {
      avisarErro('telefone', 'O telefone é obrigatório (mínimo 10 dígitos).', setTelefoneError);
      return;
    }

    const emailVal = (formData.email || '').trim();
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailVal) {
      avisarErro('email', 'O e-mail é obrigatório.', setEmailError);
      return;
    }
    if (!emailRegex.test(emailVal)) {
      avisarErro('email', 'Digite um e-mail válido.', setEmailError);
      return;
    }

    // Veículo padrão (task 025): placa e UF valem juntas
    const erroVeiculo = erroPlacaEUf(veiculo.placa, veiculo.uf);
    if (erroVeiculo) {
      const campoVeiculo = erroVeiculo.startsWith('Informe a UF') ? 'veiculo_uf' : 'veiculo_placa';
      avisarErro(campoVeiculo, erroVeiculo, setVeiculoError);
      return;
    }

    const payload: CreateTransportadoraDto = {
      ...formData,
      nome: nomeVal,
      contato: contatoVal, // Obrigatório na criação (já validado), opcional na edição (backend ignora se vazio)
      email: emailVal,
      ...veiculoParaPayload(veiculo),
    };
    if (documentoLimpo) {
      payload.cnpj = documentoLimpo;
    }
    onSubmit(payload);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl font-bold">
            {carrier ? 'Editar Transportadora' : 'Nova Transportadora'}
          </DialogTitle>
          <DialogDescription className="mt-1">
            {carrier
              ? 'Atualize as informações da transportadora no sistema'
              : 'Preencha os dados para criar uma nova transportadora'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-8 pt-6">
          {/* Seção: Informações Básicas */}
          <div className="bg-card border rounded-lg p-6 space-y-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-orange-500/10">
                <Building2 className="w-5 h-5 text-orange-500" />
              </div>
              <div>
                <h3 className="text-lg font-semibold">
                  Informações Básicas
                </h3>
                <p className="text-sm text-muted-foreground">
                  Dados principais da transportadora
                </p>
              </div>
            </div>
            <div className="space-y-6">
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-muted-foreground" />
                  Nome/Razão Social <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="nome"
                  value={formData.nome}
                  onChange={(e) => {
                    setFormData({ ...formData, nome: e.target.value });
                    setNomeError('');
                  }}
                  placeholder="Nome da transportadora"
                  required
                  maxLength={255}
                  className={nomeError ? 'border-destructive' : ''}
                />
                {nomeError && (
                  <p className="text-sm text-destructive">{nomeError}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-muted-foreground" />
                  Nome Fantasia
                </Label>
                <Input
                  id="nome_fantasia"
                  value={formData.nome_fantasia || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, nome_fantasia: e.target.value })
                  }
                  placeholder="Nome fantasia (opcional)"
                  maxLength={255}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <Hash className="w-4 h-4 text-muted-foreground" />
                    CPF/CNPJ
                  </Label>
                  <Input
                    id="cnpj"
                    value={formData.cnpj || ''}
                    onChange={(e) => {
                      // Só dígitos, até 14; formata quando fecha um CPF (11) ou CNPJ (14)
                      const apenasNumeros = e.target.value.replace(/\D/g, '').slice(0, 14);
                      setFormData({ ...formData, cnpj: formatDocument(apenasNumeros) });
                      setDocumentoError('');
                    }}
                    placeholder="CPF ou CNPJ, só números"
                    maxLength={18}
                    className={documentoError ? 'border-destructive' : ''}
                  />
                  {documentoError ? (
                    <p className="text-sm text-destructive">{documentoError}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      CPF (11 dígitos, autônomo) ou CNPJ (14 dígitos)
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <Hash className="w-4 h-4 text-muted-foreground" />
                    Inscrição Estadual
                  </Label>
                  <Input
                    id="inscricao_estadual"
                    value={formData.inscricao_estadual || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        inscricao_estadual: e.target.value,
                      })
                    }
                    placeholder="Inscrição estadual (opcional)"
                    maxLength={50}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Seção: Contato */}
          <div className="bg-card border rounded-lg p-6 space-y-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-blue-500/10">
                <Phone className="w-5 h-5 text-blue-500" />
              </div>
              <div>
                <h3 className="text-lg font-semibold">
                  Contato
                </h3>
                <p className="text-sm text-muted-foreground">
                  Informações de contato da transportadora
                </p>
              </div>
            </div>
            <div className="space-y-6">
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <User className="w-4 h-4 text-muted-foreground" />
                  Nome do contato {!carrier && <span className="text-destructive">*</span>}
                </Label>
                <Input
                  id="contato"
                  value={formData.contato || ''}
                  onChange={(e) => {
                    setFormData({ ...formData, contato: e.target.value });
                    setContatoError('');
                  }}
                  placeholder="Ex.: João Silva"
                  maxLength={255}
                  className={contatoError ? 'border-destructive' : ''}
                />
                {contatoError && (
                  <p className="text-sm text-destructive">{contatoError}</p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-muted-foreground" />
                    Telefone <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="telefone"
                    value={formData.telefone || ''}
                    onChange={(e) => {
                      const formatted = formatTelefone(e.target.value);
                      setFormData({ ...formData, telefone: formatted });
                      setTelefoneError('');
                    }}
                    placeholder="(00) 00000-0000"
                    maxLength={20}
                    className={telefoneError ? 'border-destructive' : ''}
                  />
                  {telefoneError && (
                    <p className="text-sm text-destructive">{telefoneError}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-muted-foreground" />
                    E-mail <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    value={formData.email || ''}
                    onChange={(e) => {
                      setFormData({ ...formData, email: e.target.value });
                      setEmailError('');
                    }}
                    placeholder="exemplo@email.com"
                    pattern="[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}"
                    className={emailError ? 'border-destructive' : ''}
                  />
                  {emailError && (
                    <p className="text-sm text-destructive">{emailError}</p>
                  )}
                  {!emailError && (
                    <p className="text-xs text-muted-foreground">
                      Digite um e-mail válido (ex: exemplo@email.com)
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Seção: Endereço */}
          <div className="bg-card border rounded-lg p-6 space-y-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-green-500/10">
                <MapPin className="w-5 h-5 text-green-500" />
              </div>
              <div>
                <h3 className="text-lg font-semibold">
                  Endereço
                </h3>
                <p className="text-sm text-muted-foreground">
                  Localização da transportadora
                </p>
              </div>
            </div>
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-muted-foreground" />
                    CEP
                  </Label>
                  <Input
                    id="cep"
                    value={formData.cep || ''}
                    onChange={(e) => {
                      const formatted = formatCEP(e.target.value);
                      setFormData({ ...formData, cep: formatted });
                    }}
                    placeholder="00000-000"
                    maxLength={9}
                  />
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-muted-foreground" />
                    Estado (UF)
                  </Label>
                  <Input
                    id="estado"
                    value={formData.estado || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        estado: e.target.value.toUpperCase().slice(0, 2),
                      })
                    }
                    placeholder="SP"
                    maxLength={2}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-muted-foreground" />
                  Logradouro
                </Label>
                <Input
                  id="logradouro"
                  value={formData.logradouro || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, logradouro: e.target.value })
                  }
                  placeholder="Rua, Avenida, etc."
                  maxLength={255}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-muted-foreground" />
                    Número
                  </Label>
                  <Input
                    id="numero"
                    value={formData.numero || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, numero: e.target.value })
                    }
                    placeholder="123"
                    maxLength={20}
                  />
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-muted-foreground" />
                    Complemento
                  </Label>
                  <Input
                    id="complemento"
                    value={formData.complemento || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, complemento: e.target.value })
                    }
                    placeholder="Apto, Sala, etc."
                    maxLength={100}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-muted-foreground" />
                    Bairro
                  </Label>
                  <Input
                    id="bairro"
                    value={formData.bairro || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, bairro: e.target.value })
                    }
                    placeholder="Nome do bairro"
                    maxLength={100}
                  />
                </div>

                <div className="space-y-2">
                  <Label className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-muted-foreground" />
                    Cidade
                  </Label>
                  <Input
                    id="cidade"
                    value={formData.cidade || ''}
                    onChange={(e) =>
                      setFormData({ ...formData, cidade: e.target.value })
                    }
                    placeholder="Nome da cidade"
                    maxLength={100}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Seção: Veículo e código ANTT (task 025) */}
          <div className="bg-card border rounded-lg p-6 space-y-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-amber-500/10">
                <Truck className="w-5 h-5 text-amber-500" />
              </div>
              <div>
                <h3 className="text-lg font-semibold">Veículo e código ANTT</h3>
                <p className="text-sm text-muted-foreground">
                  Placa, UF e ANTT saem na nota fiscal. A placa vem para o pedido ao escolher esta
                  transportadora e pode ser trocada lá.
                </p>
              </div>
            </div>
            <div className="space-y-6">
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="veiculo_placa">Placa do veículo</Label>
                  <Input
                    id="veiculo_placa"
                    value={veiculo.placa}
                    onChange={(e) => {
                      setVeiculo({ ...veiculo, placa: normalizarPlaca(e.target.value) });
                      setVeiculoError('');
                    }}
                    placeholder="ABC1D23"
                    maxLength={8}
                    className={veiculoError ? 'border-destructive' : ''}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="veiculo_uf">UF da placa</Label>
                  <Input
                    id="veiculo_uf"
                    value={veiculo.uf}
                    onChange={(e) => {
                      setVeiculo({ ...veiculo, uf: e.target.value.toUpperCase().slice(0, 2) });
                      setVeiculoError('');
                    }}
                    placeholder="MG"
                    maxLength={2}
                    className={veiculoError ? 'border-destructive' : ''}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="rntrc">Código ANTT (RNTRC)</Label>
                  <Input
                    id="rntrc"
                    value={veiculo.rntrc}
                    onChange={(e) =>
                      setVeiculo({ ...veiculo, rntrc: e.target.value.replace(/\s+/g, '').slice(0, 20) })
                    }
                    placeholder="Ex.: 012345678"
                    maxLength={20}
                  />
                </div>
              </div>
              {veiculoError && <p className="text-sm text-destructive">{veiculoError}</p>}

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="veiculo_tipo">Tipo do veículo</Label>
                  <Input
                    id="veiculo_tipo"
                    list="tipos-veiculo"
                    value={veiculo.tipo}
                    onChange={(e) => setVeiculo({ ...veiculo, tipo: e.target.value.slice(0, 30) })}
                    placeholder="Truck, Toco, Carreta…"
                    maxLength={30}
                  />
                  <datalist id="tipos-veiculo">
                    {TIPOS_VEICULO.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="veiculo_carroceria">Tipo de carroceria</Label>
                  <Input
                    id="veiculo_carroceria"
                    list="tipos-carroceria"
                    value={veiculo.carroceria}
                    onChange={(e) =>
                      setVeiculo({ ...veiculo, carroceria: e.target.value.slice(0, 30) })
                    }
                    placeholder="Fechada/Baú, Aberta…"
                    maxLength={30}
                  />
                  <datalist id="tipos-carroceria">
                    {TIPOS_CARROCERIA.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="veiculo_renavam">RENAVAM</Label>
                  <Input
                    id="veiculo_renavam"
                    inputMode="numeric"
                    value={veiculo.renavam}
                    onChange={(e) =>
                      setVeiculo({ ...veiculo, renavam: e.target.value.replace(/\D/g, '').slice(0, 11) })
                    }
                    placeholder="11 dígitos"
                    maxLength={11}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="veiculo_capacidade">Capacidade de carga (kg)</Label>
                  <Input
                    id="veiculo_capacidade"
                    inputMode="decimal"
                    value={veiculo.capacidade}
                    onChange={(e) =>
                      setVeiculo({ ...veiculo, capacidade: e.target.value.replace(/[^\d.,]/g, '') })
                    }
                    placeholder="Ex.: 21000"
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Na nota saem só placa, UF e ANTT. Os demais dados ficam no cadastro.
              </p>
            </div>
          </div>

          {/* Seção: Outros */}
          <div className="bg-card border rounded-lg p-6 space-y-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-gray-500/10">
                <Info className="w-5 h-5 text-gray-500" />
              </div>
              <div>
                <h3 className="text-lg font-semibold">
                  Outros
                </h3>
                <p className="text-sm text-muted-foreground">
                  Observações e status da transportadora
                </p>
              </div>
            </div>
            <div className="space-y-6">
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-muted-foreground" />
                  Observações
                </Label>
                <Textarea
                  id="observacoes"
                  value={formData.observacoes || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, observacoes: e.target.value })
                  }
                  placeholder="Observações adicionais sobre a transportadora"
                  rows={3}
                />
              </div>
              <div className="space-y-3">
                <Label className="text-sm font-semibold">Status</Label>
                <div className="grid grid-cols-2 gap-4">
                  {(['ATIVO', 'INATIVO'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          ativo: status === 'ATIVO',
                        })
                      }
                      className={`flex items-center gap-3 p-4 rounded-lg border-2 transition-all ${
                        (status === 'ATIVO' && formData.ativo) ||
                        (status === 'INATIVO' && !formData.ativo)
                          ? 'border-primary bg-primary/5'
                          : 'border-border bg-card hover:border-primary/50'
                      }`}
                    >
                      <Circle
                        className={`w-4 h-4 ${
                          (status === 'ATIVO' && formData.ativo) ||
                          (status === 'INATIVO' && !formData.ativo)
                            ? status === 'ATIVO'
                              ? 'text-green-500 fill-green-500'
                              : 'text-muted-foreground fill-muted-foreground'
                            : 'text-muted-foreground'
                        }`}
                      />
                      <span className="font-medium">{status}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <Button
            type="submit"
            className="w-full"
            variant="gradient"
            disabled={isPending}
          >
            {isPending ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {carrier ? 'Atualizando...' : 'Criando...'}
              </>
            ) : (
              carrier ? 'Atualizar Transportadora' : 'Criar Transportadora'
            )}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

