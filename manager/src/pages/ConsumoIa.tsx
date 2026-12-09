import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Sparkles,
  RefreshCw,
  Search,
  Image,
  FileText,
  DollarSign,
  PauseCircle,
  PlayCircle,
  Sliders,
  Plus,
  X,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

interface BloqueCupoIa {
  usadasMes: number;
  usadasBonusMes: number;
  totalMes: number;
  limiteMes: number;
  bonus: number;
  disponiblesBase: number;
  disponibles: number;
  porcentajeMes: number;
}

interface EmpresaConsumoIa {
  empresaId: number;
  nombre: string;
  plan: string;
  estadoCliente: string;
  iaActiva: boolean;
  notas: string | null;
  imagenes: BloqueCupoIa;
  textos: BloqueCupoIa;
  costoEstimadoMesUsd: number;
  costoEstimadoMesCop: number;
}

interface ConsumoIaResponse {
  periodo: string;
  claveTextoSeparada: boolean;
  trmReferenciaCop: number;
  totales: {
    totalImagenes: number;
    totalTextos: number;
    costoEstimadoTotalUsd: number;
    costoEstimadoTotalCop: number;
  };
  empresas: EmpresaConsumoIa[];
}

interface ActualizarCuotaPayload {
  empresaId: number;
  limiteImagenesMes?: number;
  limiteTextosMes?: number;
  agregarBonusImagenes?: number;
  agregarBonusTextos?: number;
  iaActiva?: boolean;
  notas?: string;
}

function mesActualColombia(): string {
  const cot = new Date(Date.now() - 5 * 3600 * 1000);
  const y = cot.getUTCFullYear();
  const m = String(cot.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function fmtCop(val: number): string {
  return `$${Math.round(val || 0).toLocaleString('es-CO')}`;
}

function BarraCupo({
  bloque,
  colorBase,
}: {
  bloque: BloqueCupoIa;
  colorBase: 'indigo' | 'emerald';
}) {
  const pct = Math.min(100, Math.max(0, bloque.porcentajeMes));
  const agotado = bloque.disponibles <= 0;
  const barColor = agotado
    ? 'bg-red-500'
    : pct >= 80
    ? 'bg-amber-500'
    : colorBase === 'indigo'
    ? 'bg-indigo-500'
    : 'bg-emerald-500';

  return (
    <div className="space-y-1 min-w-[165px]">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-gray-800 dark:text-slate-200">
          {bloque.usadasMes} / {bloque.limiteMes}
          {bloque.bonus > 0 && (
            <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
              +{bloque.bonus} extra
            </span>
          )}
        </span>
        <span
          className={cn(
            'text-[11px] font-medium',
            agotado
              ? 'text-red-600 dark:text-red-400'
              : 'text-gray-500 dark:text-slate-400',
          )}
        >
          {bloque.disponibles} disp.
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-gray-100 dark:bg-white/10 overflow-hidden">
        <div
          className={cn('h-full rounded-full transition-all', barColor)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function ConsumoIaPage() {
  const queryClient = useQueryClient();
  const [mes, setMes] = useState<string>(mesActualColombia);
  const [busqueda, setBusqueda] = useState<string>('');
  const [editando, setEditando] = useState<EmpresaConsumoIa | null>(null);

  // Estado formulario del modal
  const [limiteImg, setLimiteImg] = useState<number>(30);
  const [limiteTxt, setLimiteTxt] = useState<number>(200);
  const [bonusImgAgregar, setBonusImgAgregar] = useState<number>(0);
  const [bonusTxtAgregar, setBonusTxtAgregar] = useState<number>(0);
  const [iaActivaForm, setIaActivaForm] = useState<boolean>(true);
  const [notasForm, setNotasForm] = useState<string>('');

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['manager-ia-consumo', mes],
    queryFn: () =>
      api
        .get<ConsumoIaResponse>('/manager/ia/consumo', { params: { mes } })
        .then((r) => r.data),
  });

  const mutation = useMutation({
    mutationFn: ({ empresaId, ...body }: ActualizarCuotaPayload) =>
      api.patch(`/manager/ia/cuotas/${empresaId}`, body).then((r) => r.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['manager-ia-consumo'] });
    },
    onError: (err: any) => {
      const msg =
        err?.response?.data?.message || 'No se pudo actualizar la cuota de IA';
      toast.error(typeof msg === 'string' ? msg : 'Error al guardar cuota IA');
    },
  });

  const abrirModal = (emp: EmpresaConsumoIa) => {
    setEditando(emp);
    setLimiteImg(emp.imagenes.limiteMes);
    setLimiteTxt(emp.textos.limiteMes);
    setBonusImgAgregar(0);
    setBonusTxtAgregar(0);
    setIaActivaForm(emp.iaActiva);
    setNotasForm(emp.notas || '');
  };

  const toggleIaEmpresa = async (emp: EmpresaConsumoIa) => {
    await mutation.mutateAsync({
      empresaId: emp.empresaId,
      iaActiva: !emp.iaActiva,
    });
    toast.success(
      !emp.iaActiva
        ? `IA reactivada para ${emp.nombre}`
        : `IA pausada para ${emp.nombre}`,
    );
  };

  const guardarModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editando) return;
    const payload: ActualizarCuotaPayload = {
      empresaId: editando.empresaId,
      limiteImagenesMes: Math.max(0, Number(limiteImg) || 0),
      limiteTextosMes: Math.max(0, Number(limiteTxt) || 0),
      iaActiva: iaActivaForm,
      notas: notasForm.trim(),
    };
    if (bonusImgAgregar > 0) payload.agregarBonusImagenes = bonusImgAgregar;
    if (bonusTxtAgregar > 0) payload.agregarBonusTextos = bonusTxtAgregar;

    await mutation.mutateAsync(payload);
    toast.success(`Cuota de ${editando.nombre} actualizada`);
    setEditando(null);
  };

  const empresasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const list = data?.empresas || [];
    if (!q) return list;
    return list.filter(
      (e) =>
        e.nombre.toLowerCase().includes(q) ||
        e.plan.toLowerCase().includes(q) ||
        String(e.empresaId) === q,
    );
  }, [data?.empresas, busqueda]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2.5">
            <Sparkles size={24} className="text-brand-purple" />
            Consumo y Cuotas IA
          </h1>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-0.5">
            Control mensual de generación de imágenes de estudio, textos SEO y recarga de créditos por empresa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {data && (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border',
                data.claveTextoSeparada
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
                  : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30',
              )}
            >
              {data.claveTextoSeparada ? (
                <>
                  <CheckCircle2 size={14} />
                  Clave gratuita de texto activa
                </>
              ) : (
                <>
                  <AlertTriangle size={14} />
                  Clave unificada (texto + imagen)
                </>
              )}
            </span>
          )}

          <input
            type="month"
            value={mes}
            onChange={(e) => setMes(e.target.value || mesActualColombia())}
            className="px-3 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-sm text-gray-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-purple/40"
          />

          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-sm font-medium text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-white/10 transition-colors disabled:opacity-50"
          >
            <RefreshCw size={15} className={isFetching ? 'animate-spin' : ''} />
            Actualizar
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#141726] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wider">
            <span>Fotos Estudio ({data?.periodo || mes})</span>
            <Image size={16} className="text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-gray-900 dark:text-white">
            {data?.totales.totalImagenes ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-slate-500">
            Modelo <code className="font-mono">gemini-2.5-flash-image</code>
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#141726] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wider">
            <span>Textos / SEO ({data?.periodo || mes})</span>
            <FileText size={16} className="text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-gray-900 dark:text-white">
            {data?.totales.totalTextos ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-slate-500">
            Análisis, SEO web y copys aliados
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#141726] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wider">
            <span>Costo Estimado USD</span>
            <DollarSign size={16} className="text-blue-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-gray-900 dark:text-white">
            USD {(data?.totales.costoEstimadoTotalUsd ?? 0).toFixed(4)}
          </p>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-slate-500">
            Estimación sobre llamadas exitosas
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#141726] p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wider">
            <span>Costo Estimado COP</span>
            <DollarSign size={16} className="text-purple-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-gray-900 dark:text-white">
            {fmtCop(data?.totales.costoEstimadoTotalCop ?? 0)} COP
          </p>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-slate-500">
            TRM ref: {fmtCop(data?.trmReferenciaCop ?? 4000)}
          </p>
        </div>
      </div>

      {/* Buscador */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-500"
          />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar empresa, ID o plan..."
            className="w-full pl-10 pr-9 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 text-sm text-gray-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-purple/40"
          />
          {busqueda && (
            <button
              onClick={() => setBusqueda('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Tabla de empresas */}
      <div className="rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#141726] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-100 dark:border-white/10 bg-gray-50/80 dark:bg-white/5 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400">
                <th className="py-3.5 px-4">Empresa / Plan</th>
                <th className="py-3.5 px-4">Fotos de Estudio IA</th>
                <th className="py-3.5 px-4">Textos / SEO IA</th>
                <th className="py-3.5 px-4 text-right">Costo Est. Mes</th>
                <th className="py-3.5 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-white/5 text-sm">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 text-center text-gray-400 dark:text-slate-500"
                  >
                    Cargando consumo de IA...
                  </td>
                </tr>
              ) : empresasFiltradas.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 text-center text-gray-400 dark:text-slate-500"
                  >
                    No se encontraron empresas para ese filtro.
                  </td>
                </tr>
              ) : (
                empresasFiltradas.map((emp) => (
                  <tr
                    key={emp.empresaId}
                    className="hover:bg-gray-50/70 dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-3.5 px-4 align-top">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-gray-900 dark:text-white">
                          {emp.nombre}
                        </span>
                        <span className="text-[11px] text-gray-400 dark:text-slate-500">
                          #{emp.empresaId}
                        </span>
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase',
                            emp.iaActiva
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300',
                          )}
                        >
                          {emp.iaActiva ? 'Activa' : 'Pausada'}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                        Plan: <span className="font-medium">{emp.plan}</span>
                      </p>
                      {emp.notas && (
                        <p className="text-[11px] text-gray-400 dark:text-slate-500 mt-1 line-clamp-1">
                          {emp.notas}
                        </p>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <BarraCupo bloque={emp.imagenes} colorBase="indigo" />
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <BarraCupo bloque={emp.textos} colorBase="emerald" />
                    </td>

                    <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                      <p className="font-semibold text-gray-900 dark:text-white">
                        {fmtCop(emp.costoEstimadoMesCop)} COP
                      </p>
                      <p className="text-xs text-gray-400 dark:text-slate-500">
                        USD {emp.costoEstimadoMesUsd.toFixed(4)}
                      </p>
                    </td>

                    <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => toggleIaEmpresa(emp)}
                          disabled={mutation.isLoading}
                          title={emp.iaActiva ? 'Pausar IA' : 'Reactivar IA'}
                          className={cn(
                            'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors',
                            emp.iaActiva
                              ? 'border-amber-200 text-amber-700 hover:bg-amber-50 dark:border-amber-500/30 dark:text-amber-300 dark:hover:bg-amber-500/10'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/30 dark:text-emerald-300 dark:hover:bg-emerald-500/10',
                          )}
                        >
                          {emp.iaActiva ? (
                            <>
                              <PauseCircle size={14} />
                              Pausar
                            </>
                          ) : (
                            <>
                              <PlayCircle size={14} />
                              Activar
                            </>
                          )}
                        </button>

                        <button
                          onClick={() => abrirModal(emp)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-gradient-brand text-white hover:opacity-95 shadow-sm transition-opacity"
                        >
                          <Sliders size={13} />
                          Recargar / Ajustar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de gestión y recarga */}
      {editando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#141726] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 dark:border-white/10 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  Gestionar Cuota IA — {editando.nombre}
                </h3>
                <p className="text-xs text-gray-500 dark:text-slate-400">
                  Plan: {editando.plan} · Bonus actual: +{editando.imagenes.bonus} fotos, +{editando.textos.bonus} textos
                </p>
              </div>
              <button
                onClick={() => setEditando(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/10"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={guardarModal} className="p-5 space-y-4">
              {/* Recarga rápida de paquetes */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
                  Paquetes rápidos de fotos (bonus sin vencimiento)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { cant: 50, precio: '$35k' },
                    { cant: 150, precio: '$85k' },
                    { cant: 500, precio: '$240k' },
                  ].map((pack) => (
                    <button
                      key={pack.cant}
                      type="button"
                      onClick={() => setBonusImgAgregar(pack.cant)}
                      className={cn(
                        'px-3 py-2 rounded-xl border text-xs font-semibold flex flex-col items-center transition-colors',
                        bonusImgAgregar === pack.cant
                          ? 'border-brand-purple bg-brand-purple/10 text-brand-purple dark:text-purple-300'
                          : 'border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5',
                      )}
                    >
                      <span className="inline-flex items-center gap-1">
                        <Plus size={12} />
                        {pack.cant} fotos
                      </span>
                      <span className="text-[10px] opacity-70">{pack.precio} COP</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 dark:text-slate-300 mb-1">
                    Cupo mensual fotos IA
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={limiteImg}
                    onChange={(e) => setLimiteImg(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 text-sm text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-purple/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-600 dark:text-slate-300 mb-1">
                    Cupo mensual textos IA
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={limiteTxt}
                    onChange={(e) => setLimiteTxt(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 text-sm text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-purple/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-600 dark:text-slate-300 mb-1">
                    Abonar fotos bonus (+)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={bonusImgAgregar}
                    onChange={(e) => setBonusImgAgregar(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 text-sm text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-purple/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-600 dark:text-slate-300 mb-1">
                    Abonar textos bonus (+)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={bonusTxtAgregar}
                    onChange={(e) => setBonusTxtAgregar(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 text-sm text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-purple/40"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={iaActivaForm}
                  onChange={(e) => setIaActivaForm(e.target.checked)}
                  className="w-4 h-4 rounded accent-brand-purple"
                />
                <span className="text-sm font-medium text-gray-700 dark:text-slate-200">
                  Módulo de IA habilitado para esta empresa
                </span>
              </label>

              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-slate-300 mb-1">
                  Notas internas / Facturación de paquete
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={notasForm}
                  onChange={(e) => setNotasForm(e.target.value)}
                  placeholder="Ej: Pack 150 fotos pagado 09/12/2026..."
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 text-sm text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-purple/40"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setEditando(null)}
                  className="px-4 py-2 rounded-xl border border-gray-200 dark:border-white/10 text-sm font-medium text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={mutation.isLoading}
                  className="px-4 py-2 rounded-xl bg-gradient-brand text-white text-sm font-semibold hover:opacity-95 disabled:opacity-50"
                >
                  {mutation.isLoading ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
