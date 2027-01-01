import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Building2,
  MapPin,
  CalendarDays,
  CheckCircle2,
  Clock,
  Activity,
  AlertCircle,
  XCircle,
  Save,
  Send,
  ShieldCheck,
  Undo2,
  Ban,
  Plus,
  Trash2,
  User,
  Minus,
  History,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { fieldInterventionsApi, zoningApi, produitsServicesApi } from '@/services/api';
import { formatDate, cn } from '@/lib/utils';
import type {
  ControlStatus,
  DeviceType,
  FieldInterventionStatut,
  FIProduct,
  FICheckCategory,
} from '@/types';
import { useAuthStore } from '@/store/auth.store';
import { EncartAnalyseTendances } from '@/components/rapports/EncartAnalyseTendances';
import { useDeviceTypes, estNumerote, compareNumeros, comparateurDispositifs } from '@/lib/deviceTypes';

// ─── Constantes ────────────────────────────────────────────────────────────

const FI_STATUT_CONFIG: Record<FieldInterventionStatut, { label: string; color: string; icon: typeof CheckCircle2 }> = {
  DRAFT:       { label: 'Brouillon',  color: 'bg-gray-100 text-gray-700',   icon: Clock },
  IN_PROGRESS: { label: 'En cours',   color: 'bg-blue-100 text-blue-700',   icon: Activity },
  SUBMITTED:   { label: 'Soumise',    color: 'bg-amber-100 text-amber-700', icon: AlertCircle },
  VALIDATED:   { label: 'Validée',    color: 'bg-green-100 text-green-700', icon: CheckCircle2 },
  CANCELLED:   { label: 'Annulée',    color: 'bg-red-100 text-red-700',     icon: XCircle },
};

const INSECT_ESPECES = ['Mouches', 'Moustiques', 'Abeilles', 'Papillons', 'Autres'];

const AUTRE_SUBTYPES = [
  { key: 'ANTI_SERPENTS', label: 'Lutte anti-serpents' },
  { key: 'ANTI_CHATS',    label: 'Lutte anti-chats' },
  { key: 'ANTI_FOURMIS',  label: 'Lutte anti-fourmis' },
  { key: 'ANTI_PUCES',    label: 'Lutte anti-puces' },
  { key: 'ANTI_PIGEONS',  label: 'Lutte anti-pigeons' },
];

type Category = 'boites' | 'fk' | 'regards' | 'goliath' | 'autre';

const CATEGORIES: { key: Category; label: string }[] = [
  { key: 'boites',  label: 'Boîtes' },
  { key: 'fk',      label: 'Destructeurs FK' },
  { key: 'regards', label: 'Regards / Avaloirs' },
  { key: 'goliath', label: 'Goliath Gel' },
  { key: 'autre',   label: 'Autre' },
];

// ─── Types locaux ───────────────────────────────────────────────────────────

interface ControlFormState {
  statusCode: string;
  observation: string;
  insectCounts: Record<string, number>;
}

interface SimpleCheckState {
  statut: string;
  commentaire: string;
}

// Intervalle d'actualisation automatique de la fiche (saisie à plusieurs)
const LIVE_REFRESH_MS = 5000;

const controlFromServer = (existing?: { statusCode?: string | null; observation?: string | null; insectCounts?: { espece: string; count: number }[] }): ControlFormState => ({
  statusCode: existing?.statusCode || '',
  observation: existing?.observation || '',
  insectCounts: Object.fromEntries((existing?.insectCounts || []).map((ic) => [ic.espece, ic.count])),
});

// ─── Composant ──────────────────────────────────────────────────────────────

export function FieldInterventionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { canDo } = useAuthStore();
  const isOffice = canDo('manageInterventions');

  const { data: fi, isLoading } = useQuery({
    queryKey: ['field-intervention', id],
    queryFn: () => fieldInterventionsApi.get(id!),
    enabled: !!id,
    // Actualisation automatique tant que la fiche peut encore bouger (saisie à plusieurs, validation bureau).
    // React Query suspend l'intervalle quand l'onglet est en arrière-plan.
    refetchInterval: (query) =>
      ['DRAFT', 'IN_PROGRESS', 'SUBMITTED'].includes(query.state.data?.statut ?? '') ? LIVE_REFRESH_MS : false,
  });

  const deviceTypes = useDeviceTypes();

  const { data: controlStatuses = [] } = useQuery<ControlStatus[]>({
    queryKey: ['control-statuses'],
    queryFn: zoningApi.listControlStatuses,
    staleTime: Infinity,
  });

  // ── État dispositifs (boîtes + FK) ─────────────────────────
  const [controls, setControls] = useState<Record<string, ControlFormState>>({});
  const [products, setProducts] = useState<Partial<FIProduct>[]>([]);
  const initialized = useRef(false);
  // Un timer par deviceId pour n'autosauvegarder que le dispositif modifié
  const deviceTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  // Saisies locales pas encore confirmées par le serveur : l'actualisation automatique ne les écrase pas.
  // Le compteur d'édition évite de lever la protection si l'utilisateur a retouché pendant l'envoi.
  const pendingDevices = useRef<Map<string, number>>(new Map());
  const pendingSimpleChecks = useRef<Map<string, number>>(new Map());
  const lastSyncedProducts = useRef('[]');
  const commentDirty = useRef(false);

  // ── État simple checks ──────────────────────────────────────
  const [simpleChecks, setSimpleChecks] = useState<Record<string, SimpleCheckState>>({});
  const simpleCheckTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const simpleInitialized = useRef(false);

  // ── Produits terrain (catalogue CONSOMMABLE) ─────────────────
  const { data: produitsTerrainData } = useQuery({
    queryKey: ['produits-terrain'],
    queryFn: () => produitsServicesApi.list({ nature: 'CONSOMMABLE', limit: 200 }),
    staleTime: 5 * 60_000,
  });
  const produitsTerrainList = produitsTerrainData?.produits ?? [];

  // ── Audit (bureau uniquement) ────────────────────────────────
  const [showAudit, setShowAudit] = useState(false);
  const { data: auditData } = useQuery({
    queryKey: ['field-intervention-audit', id],
    queryFn: () => fieldInterventionsApi.getAudit(id!),
    enabled: !!id && isOffice && showAudit,
    staleTime: 30_000,
    refetchInterval: showAudit ? LIVE_REFRESH_MS * 2 : false,
  });

  // ── Navigation ──────────────────────────────────────────────
  const [activeCategory, setActiveCategory] = useState<Category>('boites');
  const [selectedAutreSubType, setSelectedAutreSubType] = useState<string | null>(null);

  // ── Initialisation + synchronisation controls ───────────────
  // À chaque rechargement de la fiche, reprend les valeurs serveur (saisies des collègues),
  // sauf pour les dispositifs que l'utilisateur est en train de modifier.
  useEffect(() => {
    if (!fi) return;
    const firstLoad = !initialized.current;
    initialized.current = true;
    const serverProducts = fi.products?.length ? fi.products : [];
    setControls((prev) => {
      const next: Record<string, ControlFormState> = {};
      for (const zone of fi.zoningVersion?.zones || []) {
        for (const device of zone.devices || []) {
          next[device.id] = !firstLoad && pendingDevices.current.has(device.id) && prev[device.id]
            ? prev[device.id]
            : controlFromServer(fi.controls?.find((c) => c.deviceId === device.id));
        }
      }
      return next;
    });
    // Produits : enregistrés via un bouton, on ne remplace que si l'utilisateur n'a rien modifié localement
    setProducts((prev) => {
      if (!firstLoad && JSON.stringify(prev) !== lastSyncedProducts.current) return prev;
      lastSyncedProducts.current = JSON.stringify(serverProducts);
      return serverProducts;
    });
  }, [fi]);

  // ── Initialisation + synchronisation simple checks ───────────
  useEffect(() => {
    if (!fi) return;
    const firstLoad = !simpleInitialized.current;
    simpleInitialized.current = true;
    setSimpleChecks((prev) => {
      const next: Record<string, SimpleCheckState> = {};
      for (const sc of fi.simpleChecks || []) {
        const key = sc.subType ? `${sc.category}_${sc.subType}` : sc.category;
        next[key] = { statut: sc.statut ?? '', commentaire: sc.commentaire ?? '' };
      }
      if (!firstLoad) {
        for (const key of pendingSimpleChecks.current.keys()) if (prev[key]) next[key] = prev[key];
      }
      return next;
    });
  }, [fi]);

  // Terrain : brouillon / en cours. Bureau : peut aussi corriger une fiche soumise ou validée (corrections tracées).
  const isEditable = fi
    ? ['DRAFT', 'IN_PROGRESS'].includes(fi.statut) || (isOffice && ['SUBMITTED', 'VALIDATED'].includes(fi.statut))
    : false;
  const isValidee = fi?.statut === 'VALIDATED';

  // ── Mutations contrôles dispositifs ─────────────────────────
  const buildSinglePayload = (deviceId: string, c: ControlFormState) => ([{
    deviceId,
    statusCode: c.statusCode || undefined,
    observation: c.observation || undefined,
    insectCounts: Object.entries(c.insectCounts)
      .filter(([, count]) => count > 0)
      .map(([espece, count]) => ({ espece, count })),
  }]);

  const [isSaving, setIsSaving] = useState(false);

  // Autosave par dispositif — n'envoie QUE ce dispositif, pas les autres
  const scheduleDeviceSave = (deviceId: string, state: ControlFormState) => {
    if (!isEditable) return;
    if (deviceTimers.current[deviceId]) clearTimeout(deviceTimers.current[deviceId]);
    deviceTimers.current[deviceId] = setTimeout(async () => {
      const version = pendingDevices.current.get(deviceId);
      try {
        await fieldInterventionsApi.upsertControls(id!, buildSinglePayload(deviceId, state));
        if (pendingDevices.current.get(deviceId) === version) pendingDevices.current.delete(deviceId);
        qc.invalidateQueries({ queryKey: ['field-intervention', id] });
      qc.invalidateQueries({ queryKey: ['fiches-a-faire'] });
      } catch (err: any) {
        toast.error(err?.response?.data?.error || "Erreur lors de l'enregistrement");
      }
    }, 1000);
  };

  // Sauvegarde manuelle (bouton) — envoie uniquement les dispositifs touchés cette session
  const touchedDevices = useRef<Set<string>>(new Set());

  const saveAllTouched = async (state: Record<string, ControlFormState>) => {
    if (touchedDevices.current.size === 0) return;
    setIsSaving(true);
    try {
      const deviceIds = [...touchedDevices.current];
      const versions = new Map(deviceIds.map((d) => [d, pendingDevices.current.get(d)]));
      const payload = deviceIds.map((deviceId) => buildSinglePayload(deviceId, state[deviceId])[0]);
      await fieldInterventionsApi.upsertControls(id!, payload);
      for (const d of deviceIds) {
        if (pendingDevices.current.get(d) === versions.get(d)) pendingDevices.current.delete(d);
      }
      qc.invalidateQueries({ queryKey: ['field-intervention', id] });
      qc.invalidateQueries({ queryKey: ['fiches-a-faire'] });
    } catch (err: any) {
      toast.error(err?.response?.data?.error || "Erreur lors de l'enregistrement");
    } finally {
      setIsSaving(false);
    }
  };

  const markDevicePending = (deviceId: string) => {
    pendingDevices.current.set(deviceId, (pendingDevices.current.get(deviceId) ?? 0) + 1);
  };

  const updateControl = (deviceId: string, patch: Partial<ControlFormState>) => {
    touchedDevices.current.add(deviceId);
    markDevicePending(deviceId);
    setControls((prev) => {
      const updated = { ...prev[deviceId], ...patch };
      scheduleDeviceSave(deviceId, updated);
      return { ...prev, [deviceId]: updated };
    });
  };

  const updateInsectCount = (deviceId: string, espece: string, count: number) => {
    touchedDevices.current.add(deviceId);
    markDevicePending(deviceId);
    setControls((prev) => {
      const updated = {
        ...prev[deviceId],
        insectCounts: { ...prev[deviceId]?.insectCounts, [espece]: count },
      };
      scheduleDeviceSave(deviceId, updated);
      return { ...prev, [deviceId]: updated };
    });
  };

  // ── Mutations simple checks ──────────────────────────────────
  const updateSimpleCheck = (category: FICheckCategory, subType: string, patch: Partial<SimpleCheckState>) => {
    if (!isEditable) return;
    const key = subType ? `${category}_${subType}` : category;
    pendingSimpleChecks.current.set(key, (pendingSimpleChecks.current.get(key) ?? 0) + 1);
    setSimpleChecks((prev) => {
      const current = prev[key] ?? { statut: '', commentaire: '' };
      const next = { ...prev, [key]: { ...current, ...patch } };
      if (simpleCheckTimers.current[key]) clearTimeout(simpleCheckTimers.current[key]);
      simpleCheckTimers.current[key] = setTimeout(() => {
        const version = pendingSimpleChecks.current.get(key);
        fieldInterventionsApi.upsertSimpleCheck(id!, {
          category,
          subType: subType || undefined,
          statut: next[key].statut || undefined,
          commentaire: next[key].commentaire || undefined,
        }).then(() => {
          if (pendingSimpleChecks.current.get(key) === version) pendingSimpleChecks.current.delete(key);
          qc.invalidateQueries({ queryKey: ['field-intervention', id] });
      qc.invalidateQueries({ queryKey: ['fiches-a-faire'] });
        }).catch((err: any) => toast.error(err?.response?.data?.error || 'Erreur lors de l\'enregistrement'));
      }, 800);
      return next;
    });
  };

  // ── Produits ─────────────────────────────────────────────────
  const productsMutation = useMutation({
    mutationFn: (payload: Partial<FIProduct>[]) => fieldInterventionsApi.upsertProducts(id!, payload),
    onSuccess: (_data, payload) => {
      // La liste enregistrée devient la référence : la prochaine actualisation peut la remplacer
      lastSyncedProducts.current = JSON.stringify(payload);
      qc.invalidateQueries({ queryKey: ['field-intervention', id] });
      qc.invalidateQueries({ queryKey: ['fiches-a-faire'] });
      toast.success('Produits enregistrés');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || "Erreur lors de l'enregistrement des produits"),
  });

  // ── Submit / Validate / Cancel ───────────────────────────────
  const submitMutation = useMutation({
    mutationFn: async () => {
      await saveAllTouched(controls);
      return fieldInterventionsApi.submit(id!);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['field-intervention', id] });
      qc.invalidateQueries({ queryKey: ['fiches-a-faire'] });
      qc.invalidateQueries({ queryKey: ['field-interventions-all'] });
      toast.success('Fiche terrain soumise');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la soumission'),
  });

  const [commentaire, setCommentaire] = useState('');
  const commentaireRef = useRef('');
  // Reprend le commentaire serveur, sauf pendant que l'utilisateur le modifie
  useEffect(() => { if (fi && !commentDirty.current) setCommentaire(fi.commentaire || ''); }, [fi]);
  const commentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commentMutation = useMutation({
    mutationFn: (value: string) => fieldInterventionsApi.update(id!, { commentaire: value }),
    onSuccess: (_data, value) => {
      if (commentaireRef.current === value) commentDirty.current = false;
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || "Erreur lors de l'enregistrement"),
  });
  const onCommentChange = (value: string) => {
    commentDirty.current = true;
    commentaireRef.current = value;
    setCommentaire(value);
    if (commentTimer.current) clearTimeout(commentTimer.current);
    commentTimer.current = setTimeout(() => commentMutation.mutate(value), 1000);
  };

  const validateMutation = useMutation({
    mutationFn: () => fieldInterventionsApi.validate(id!),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['field-intervention', id] });
      qc.invalidateQueries({ queryKey: ['fiches-a-faire'] }); toast.success('Fiche validée'); },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la validation'),
  });

  const cancelMutation = useMutation({
    mutationFn: () => fieldInterventionsApi.cancel(id!),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['field-intervention', id] });
      qc.invalidateQueries({ queryKey: ['fiches-a-faire'] }); toast.success('Fiche annulée'); },
    onError: (error: any) => toast.error(error?.response?.data?.error || "Erreur lors de l'annulation"),
  });

  const [showDevalider, setShowDevalider] = useState(false);
  const [motifDevalidation, setMotifDevalidation] = useState('');
  const devaliderMutation = useMutation({
    mutationFn: () => fieldInterventionsApi.devalider(id!, motifDevalidation.trim() || undefined),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['field-intervention', id] });
      qc.invalidateQueries({ queryKey: ['fiches-a-faire'] });
      setShowDevalider(false);
      setMotifDevalidation('');
      toast.success('Validation annulée — la fiche est de nouveau « soumise »');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || "Erreur lors de l'annulation de la validation"),
  });

  const rejectMutation = useMutation({
    mutationFn: () => fieldInterventionsApi.reject(id!),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['field-intervention', id] });
      qc.invalidateQueries({ queryKey: ['fiches-a-faire'] }); toast.success('Fiche renvoyée au technicien pour correction'); },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors du renvoi'),
  });

  // ── Données calculées ────────────────────────────────────────
  const zones = useMemo(() => fi?.zoningVersion?.zones || [], [fi]);
  const sortedStatuses = useMemo(
    () => [...controlStatuses].sort((a, b) => (a.ordre ?? 99) - (b.ordre ?? 99)),
    [controlStatuses]
  );

  // Dispositifs regroupés par type, triés, pour chaque catégorie
  const devicesByType = useMemo(() => {
    const allDevices = zones.flatMap((z, zi) =>
      (z.devices || []).map((d) => ({ ...d, zoneName: z.nom, zoneEtage: z.etage, zoneOrdre: (z as any).ordre ?? zi }))
    );
    // Numérotation par zone : les « #01 » de chaque zone sont regroupés par zone
    const parDispositif = comparateurDispositifs(allDevices, (d) => ({ type: d.type, displayNumber: d.displayNumber, zoneOrdre: d.zoneOrdre, zoneNom: d.zoneName }));
    // Ordre des paramètres, puis types inconnus éventuels
    const typeOrder: DeviceType[] = [...new Set([...deviceTypes.types.map((t) => t.code), ...allDevices.map((d) => d.type)])];
    return typeOrder.map((type) => ({
      type,
      config: deviceTypes.get(type),
      devices: allDevices
        .filter((d) => d.type === type)
        .sort(parDispositif),
    })).filter((g) => g.devices.length > 0);
  }, [zones, deviceTypes]);

  const isComptage = (type: DeviceType) => deviceTypes.get(type).mode === 'COMPTAGE';
  const isGoliath = (type: DeviceType) => deviceTypes.get(type).mode === 'GOLIATH';
  // Boîtes = types contrôlés par états (appâtage, piège)
  const isBoite = (mode: string) => mode === 'APPATAGE' || mode === 'PIEGE';
  const hasBoites = devicesByType.some((g) => isBoite(g.config.mode));
  const hasFK = devicesByType.some((g) => g.config.mode === 'COMPTAGE');

  // ── Loading / not found ──────────────────────────────────────
  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600" />
      </div>
    );
  }
  if (!fi) return <div className="p-6"><p className="text-gray-500">Intervention terrain introuvable.</p></div>;

  const statutConfig = FI_STATUT_CONFIG[fi.statut];
  const StatutIcon = statutConfig.icon;

  // ── Avancement : dispositifs renseignés, par onglet et au total ──
  const estRempli = (d: any) => {
    const s = controls[d.id];
    return !!(s?.statusCode || s?.observation || Object.values(s?.insectCounts ?? {}).some((v: any) => v > 0));
  };
  const dispositifsDe = (cat: Category): any[] => devicesByType
    .filter((g) => (cat === 'boites' ? isBoite(g.config.mode) : cat === 'fk' ? g.config.mode === 'COMPTAGE' : cat === 'goliath' ? g.config.mode === 'GOLIATH' : false))
    .flatMap((g) => g.devices);
  const avancement = (['boites', 'fk', 'goliath'] as Category[]).map((cat) => {
    const liste = dispositifsDe(cat);
    return { cat, total: liste.length, remplis: liste.filter(estRempli).length, premierVide: liste.find((d) => !estRempli(d)) };
  });
  const totalDispositifs = avancement.reduce((s, a) => s + a.total, 0);
  // Onglet des contrôles OK / Pas OK : nommé d'après les types présents (ex. « Goliath Gel · Tornado »)
  // L'état général Goliath est toujours dans cet onglet : « Goliath » reste dans le nom
  const typesOkPasOk = devicesByType.filter((g) => g.config.mode === 'GOLIATH').map((g) => g.config.label);
  const nomsOkPasOk = (typesOkPasOk.some((l) => /goliath/i.test(l)) ? typesOkPasOk : ['Goliath', ...typesOkPasOk]).join(' · ');
  const totalRemplis = avancement.reduce((s, a) => s + a.remplis, 0);
  const allerAuProchain = () => {
    // D'abord dans l'onglet ouvert, sinon dans le premier onglet qui a encore un dispositif vide
    const cible = avancement.find((a) => a.cat === activeCategory && a.premierVide) ?? avancement.find((a) => a.premierVide);
    if (!cible?.premierVide) return;
    setActiveCategory(cible.cat);
    setTimeout(() => document.getElementById(`dispositif-${cible.premierVide.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  // ── Rendu d'une carte dispositif ────────────────────────────
  const renderDeviceCard = (device: any) => {
    const state = controls[device.id] ?? { statusCode: '', observation: '', insectCounts: {} };
    const insectCounts = state.insectCounts ?? {};
    const savedControl = fi.controls?.find((c) => c.deviceId === device.id);
    const filledBy = (savedControl as any)?.updatedBy;
    const hasContent = state.statusCode || state.observation || Object.values(insectCounts).some((v) => v > 0);
    const typeConfig = deviceTypes.get(device.type);

    return (
      <Card key={device.id} id={`dispositif-${device.id}`} className={cn('overflow-hidden scroll-mt-24', hasContent ? 'border-2 border-blue-300' : 'border border-gray-200')}>
        {/* En-tête : numéro + type */}
        <div className={cn('flex items-center gap-4 px-4 py-3', hasContent ? 'bg-blue-50' : 'bg-gray-50')}>
          {/* Badge type */}
          <div
            className="w-14 h-14 rounded-2xl flex flex-col items-center justify-center shrink-0 shadow-sm text-white"
            style={{ backgroundColor: typeConfig.color }}
          >
            {typeConfig.emoji && <span className="text-lg leading-none">{typeConfig.emoji}</span>}
            <span className="text-xs font-bold mt-0.5">{typeConfig.abreviation}</span>
          </div>
          {/* Numéro */}
          <div className="flex-1 min-w-0">
            <div className="text-4xl font-black text-gray-800 leading-none">
              {estNumerote(typeConfig) ? `#${device.displayNumber}` : <span className="text-2xl">{typeConfig.label}</span>}
            </div>
            {device.nom && <div className="text-sm text-gray-500 mt-1 truncate">{device.nom}</div>}
            <div className="mt-2">
              <span className="inline-flex items-center gap-1 bg-gray-800 text-white text-xs font-semibold px-2.5 py-1 rounded-full">
                📍 {device.zoneName}{device.zoneEtage ? ` · ${device.zoneEtage}` : ''}
              </span>
            </div>
          </div>
          {/* Attribution */}
          {filledBy ? (
            <div className="flex flex-col items-end shrink-0">
              <span className="flex items-center gap-1 text-xs font-medium text-green-700 bg-green-100 rounded-full px-2 py-1">
                <User className="h-3 w-3" />{filledBy.prenom}
              </span>
            </div>
          ) : (
            <div className="w-2 h-2 rounded-full bg-gray-300 shrink-0 self-start mt-1" title="Non rempli" />
          )}
        </div>

        <CardContent className="px-4 pt-3 pb-4 space-y-3">
          {/* Goliath : OK / Pas OK + remarque */}
          {isGoliath(device.type) && (
            <>
              <div className="flex gap-3">
                {(['OK', 'PAS_OK'] as const).map((s) => {
                  const selected = state.statusCode === s;
                  const isOk = s === 'OK';
                  return (
                    <button
                      key={s}
                      type="button"
                      disabled={!isEditable}
                      onClick={() => updateControl(device.id, { statusCode: selected ? '' : s })}
                      className={cn(
                        'flex-1 py-3 rounded-xl font-semibold text-base border-2 transition-all min-h-[52px]',
                        selected && isOk && 'bg-green-500 border-green-500 text-white',
                        selected && !isOk && 'bg-red-500 border-red-500 text-white',
                        !selected && 'bg-white border-gray-200 text-gray-600 active:bg-gray-50',
                        !isEditable && 'opacity-60 cursor-default'
                      )}
                    >
                      {isOk ? '✓ OK' : '✗ Pas OK'}
                    </button>
                  );
                })}
              </div>
              <Textarea
                placeholder="Remarque (optionnel)"
                value={state.observation}
                disabled={!isEditable}
                rows={2}
                onChange={(e) => updateControl(device.id, { observation: e.target.value })}
                className="text-sm resize-none"
              />
            </>
          )}

          {/* Pastilles statut + observation — masqués pour FK et Goliath */}
          {!isComptage(device.type) && !isGoliath(device.type) && (
            <>
              <div className="flex flex-wrap gap-2">
                {sortedStatuses.map((cs) => {
                  const selected = state.statusCode === cs.code;
                  return (
                    <button
                      key={cs.code}
                      type="button"
                      disabled={!isEditable}
                      onClick={() => updateControl(device.id, { statusCode: selected ? '' : cs.code })}
                      className={cn(
                        'flex items-center gap-1.5 px-3 py-2 rounded-full text-sm font-semibold border-2 transition-all select-none min-h-[44px]',
                        selected ? 'text-white border-transparent shadow-md' : 'bg-white border-gray-200 text-gray-700 active:bg-gray-50',
                        !isEditable && 'opacity-60 cursor-default'
                      )}
                      style={selected ? { backgroundColor: cs.color ?? '#6b7280', borderColor: cs.color ?? '#6b7280' } : {}}
                    >
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: selected ? 'rgba(255,255,255,0.8)' : (cs.color ?? '#6b7280') }} />
                      <span className="font-black">{cs.code}</span>
                      <span className={cn('font-normal text-xs', selected ? 'opacity-90' : 'text-gray-500')}>{cs.label}</span>
                    </button>
                  );
                })}
              </div>
              <Textarea
                placeholder="Remarque (optionnel)"
                value={state.observation}
                disabled={!isEditable}
                rows={2}
                onChange={(e) => updateControl(device.id, { observation: e.target.value })}
                className="text-sm resize-none"
              />
            </>
          )}

          {/* Comptage insectes FK */}
          {isComptage(device.type) && (
            <div className="space-y-3 pt-1">
              <p className="text-sm font-bold text-gray-600">Comptage insectes</p>
              {INSECT_ESPECES.map((espece) => {
                const count = insectCounts[espece] ?? 0;
                return (
                  <div key={espece} className="flex items-center justify-between gap-3 bg-gray-50 rounded-xl px-3 py-2">
                    <span className="text-sm font-medium text-gray-700 w-28">{espece}</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={!isEditable || count <= 0}
                        onClick={() => updateInsectCount(device.id, espece, Math.max(0, count - 1))}
                        className="w-11 h-11 rounded-full border-2 border-gray-300 flex items-center justify-center text-gray-600 disabled:opacity-30 active:bg-gray-200 bg-white"
                      >
                        <Minus className="h-5 w-5" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        disabled={!isEditable}
                        value={count === 0 ? '' : count}
                        placeholder="0"
                        onChange={(e) => updateInsectCount(device.id, espece, Math.max(0, parseInt(e.target.value, 10) || 0))}
                        className="w-16 text-center font-black text-2xl tabular-nums bg-white border-2 border-gray-200 rounded-xl py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-300 disabled:opacity-50"
                      />
                      <button
                        type="button"
                        disabled={!isEditable}
                        onClick={() => updateInsectCount(device.id, espece, count + 1)}
                        className="w-11 h-11 rounded-full border-2 border-blue-300 bg-blue-600 flex items-center justify-center text-white disabled:opacity-30 active:bg-blue-700"
                      >
                        <Plus className="h-5 w-5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    );
  };

  // ── Rendu formulaire simple (Regards, Goliath, Autre) ───────
  const renderSimpleCheck = (category: FICheckCategory, subType: string = '', label: string, filledBy?: any) => {
    const key = subType ? `${category}_${subType}` : category;
    const state = simpleChecks[key] || { statut: '', commentaire: '' };

    return (
      <Card className={cn(state.statut && 'border-blue-200 bg-blue-50/30')}>
        <CardContent className="py-4 px-4 space-y-4">
          {label && <p className="font-semibold text-sm text-gray-700">{label}</p>}

          {/* OK / Pas OK */}
          <div className="flex gap-3">
            {(['OK', 'PAS_OK'] as const).map((s) => {
              const selected = state.statut === s;
              const isOk = s === 'OK';
              return (
                <button
                  key={s}
                  type="button"
                  disabled={!isEditable}
                  onClick={() => updateSimpleCheck(category, subType, { statut: selected ? '' : s })}
                  className={cn(
                    'flex-1 py-3 rounded-xl font-semibold text-base border-2 transition-all min-h-[52px]',
                    selected && isOk && 'bg-green-500 border-green-500 text-white',
                    selected && !isOk && 'bg-red-500 border-red-500 text-white',
                    !selected && 'bg-white border-gray-200 text-gray-600 active:bg-gray-50',
                    !isEditable && 'opacity-60 cursor-default'
                  )}
                >
                  {isOk ? '✓ OK' : '✗ Pas OK'}
                </button>
              );
            })}
          </div>

          {/* Commentaire */}
          <Textarea
            placeholder="Commentaire (optionnel)"
            value={state.commentaire}
            disabled={!isEditable}
            rows={3}
            onChange={(e) => updateSimpleCheck(category, subType, { commentaire: e.target.value })}
            className="text-sm resize-none"
          />

          {/* Attribution */}
          {filledBy && (
            <p className="text-xs text-gray-400 flex items-center gap-1">
              <User className="h-3 w-3" /> Renseigné par {filledBy.prenom} {filledBy.nom}
            </p>
          )}
        </CardContent>
      </Card>
    );
  };

  // ── Contenu de la catégorie active ──────────────────────────
  const renderCategoryContent = () => {
    if (activeCategory === 'boites') {
      const boitesGroups = devicesByType.filter((g) => isBoite(g.config.mode));
      if (boitesGroups.length === 0) {
        return <p className="text-center text-gray-400 py-8">Aucune boîte dans ce zonage.</p>;
      }
      return boitesGroups.map(({ type, config, devices }) => {
        const filled = devices.filter((d) => {
          const s = controls[d.id];
          return s?.statusCode || s?.observation;
        }).length;
        return (
          <div key={type} className="space-y-3">
            {/* En-tête type */}
            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl" style={{ backgroundColor: config.color }}>
              {config.emoji && <span className="text-2xl">{config.emoji}</span>}
              <div className="flex-1">
                <p className="font-bold text-base text-white">{config.label}</p>
                <p className="text-white/70 text-xs">{devices.length} dispositif{devices.length > 1 ? 's' : ''}</p>
              </div>
              {filled > 0 && (
                <span className="bg-white/20 text-white text-xs font-bold px-2 py-1 rounded-full">
                  {filled}/{devices.length} remplis
                </span>
              )}
            </div>
            {devices.map(renderDeviceCard)}
          </div>
        );
      });
    }

    if (activeCategory === 'fk') {
      const fkGroups = devicesByType.filter((g) => g.config.mode === 'COMPTAGE');
      if (fkGroups.length === 0) {
        return <p className="text-center text-gray-400 py-8">Aucun destructeur d'insectes dans ce zonage.</p>;
      }
      return fkGroups.map(({ type, config, devices }) => {
        const filled = devices.filter((d) => controls[d.id]?.statusCode).length;
        return (
          <div key={type} className="space-y-3">
            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl" style={{ backgroundColor: config.color }}>
              {config.emoji && <span className="text-2xl">{config.emoji}</span>}
              <div className="flex-1">
                <p className="font-bold text-base text-white">{config.label}</p>
                <p className="text-white/70 text-xs">{devices.length} dispositif{devices.length > 1 ? 's' : ''}</p>
              </div>
              {filled > 0 && (
                <span className="bg-white/20 text-white text-xs font-bold px-2 py-1 rounded-full">
                  {filled}/{devices.length} remplis
                </span>
              )}
            </div>
            {devices.map(renderDeviceCard)}
          </div>
        );
      });
    }

    if (activeCategory === 'regards') {
      const saved = fi.simpleChecks?.find((sc) => sc.category === 'REGARDS');
      return renderSimpleCheck('REGARDS', '', '', saved?.updatedBy as any);
    }

    if (activeCategory === 'goliath') {
      const saved = fi.simpleChecks?.find((sc) => sc.category === 'GOLIATH');
      const goliathGroups = devicesByType.filter((g) => g.config.mode === 'GOLIATH');
      return (
        <div className="space-y-4">
          {renderSimpleCheck('GOLIATH', '', goliathGroups.length > 0 ? 'État général' : '', saved?.updatedBy as any)}
          {goliathGroups.map(({ type, config, devices }) => {
            const filled = devices.filter((d) => controls[d.id]?.statusCode).length;
            return (
              <div key={type} className="space-y-3">
                <div className="flex items-center gap-3 px-4 py-3 rounded-2xl" style={{ backgroundColor: config.color }}>
                  {config.emoji && <span className="text-2xl">{config.emoji}</span>}
                  <div className="flex-1">
                    <p className="font-bold text-base text-white">{config.label}</p>
                    <p className="text-white/70 text-xs">{devices.length} point{devices.length > 1 ? 's' : ''}</p>
                  </div>
                  {filled > 0 && (
                    <span className="bg-white/20 text-white text-xs font-bold px-2 py-1 rounded-full">
                      {filled}/{devices.length} remplis
                    </span>
                  )}
                </div>
                {devices.map(renderDeviceCard)}
              </div>
            );
          })}
        </div>
      );
    }

    if (activeCategory === 'autre') {
      return (
        <div className="space-y-4">
          {/* Sélection du type */}
          <div className="flex flex-col gap-2">
            {AUTRE_SUBTYPES.map(({ key, label }) => {
              const selected = selectedAutreSubType === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedAutreSubType(selected ? null : key)}
                  className={cn(
                    'w-full text-left px-4 py-3.5 rounded-xl border-2 font-medium transition-all',
                    selected ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-gray-200 text-gray-700 active:bg-gray-50'
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {selectedAutreSubType && (
            <div className="mt-2">
              {(() => {
                const saved = fi.simpleChecks?.find((sc) => sc.category === 'AUTRE' && sc.subType === selectedAutreSubType);
                return renderSimpleCheck('AUTRE', selectedAutreSubType, '', saved?.updatedBy as any);
              })()}
            </div>
          )}
        </div>
      );
    }

    return null;
  };

  // ── Rendu ────────────────────────────────────────────────────
  return (
    <div className="p-3 sm:p-6 space-y-3 sm:space-y-4 max-w-3xl mx-auto pb-28">
      {/* Header */}
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Retour
        </Button>
        {isSaving && (
          <span className="text-xs text-gray-400 ml-auto">Enregistrement…</span>
        )}
      </div>

      {/* Info carte */}
      <Card>
        <CardContent className="py-4 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h1 className="text-base font-semibold">
              {fi.type === 'OPERATION' ? 'Opération de traitement' : 'Visite de contrôle'}
            </h1>
            <Badge className={cn('text-xs gap-1', statutConfig.color)}>
              <StatutIcon className="h-3 w-3" /> {statutConfig.label}
            </Badge>
          </div>
          <div className="text-sm text-gray-600 space-y-1">
            <div className="flex items-center gap-1.5">
              <Building2 className="h-4 w-4 text-gray-400 shrink-0" />
              <span>{fi.client?.nomEntreprise}</span>
              {fi.contrat && <span className="text-gray-400">· {fi.contrat.type}</span>}
            </div>
            <div className="flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-gray-400 shrink-0" />
              <Link to={`/sites/${fi.siteId}`} className="text-blue-600 underline">{fi.site?.nom}</Link>
              {isOffice && (
                <Link to={`/sites/${fi.siteId}?tab=rapports`} className="ml-2 text-xs text-gray-500 hover:text-blue-600 underline">
                  Tous les rapports du site
                </Link>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4 text-gray-400 shrink-0" />
              <span>{formatDate(fi.dateIntervention)}</span>
            </div>
          </div>
          {fi.applicateurs && fi.applicateurs.length > 0 && (
            <div className="pt-1 flex flex-wrap gap-1">
              {fi.applicateurs.map((a) => (
                <Badge key={a.id} variant="outline" className="text-xs">
                  {a.employe?.prenom} {a.employe?.nom}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Fiche validée : reste corrigeable par le bureau, chaque correction est tracée */}
      {isValidee && (
        <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          <p className="font-medium flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" />
            Validée{fi.validatedBy ? ` par ${fi.validatedBy.prenom} ${fi.validatedBy.nom}` : ''}{fi.validatedAt ? ` le ${new Date(fi.validatedAt).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}
          </p>
          {isOffice && (
            <p className="text-xs mt-1 text-green-800">
              Vous pouvez encore corriger cette fiche directement : chaque correction est enregistrée dans l'historique (qui, quand, quoi).
            </p>
          )}
        </div>
      )}

      {/* Analyse des tendances (bureau) : fiche envoyée ou validée */}
      {isOffice && (isValidee || fi.statut === 'SUBMITTED') && <EncartAnalyseTendances fieldInterventionId={fi.id} />}

      {/* Avancement global + accès direct au prochain dispositif à remplir */}
      {totalDispositifs > 0 && fi.statut !== 'CANCELLED' && (
        <div className="sticky top-0 z-10 -mx-3 sm:mx-0 px-3 sm:px-4 py-2.5 bg-white/95 backdrop-blur border-b sm:border sm:rounded-xl flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between text-xs mb-1">
              <span className="font-semibold text-gray-700">
                {totalRemplis === totalDispositifs ? 'Tous les dispositifs sont renseignés' : `${totalRemplis} / ${totalDispositifs} dispositifs renseignés`}
              </span>
              <span className="text-gray-400 tabular-nums">{Math.round((totalRemplis / totalDispositifs) * 100)} %</span>
            </div>
            <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
              <div
                className={cn('h-full rounded-full transition-all', totalRemplis === totalDispositifs ? 'bg-green-500' : 'bg-blue-500')}
                style={{ width: `${(totalRemplis / totalDispositifs) * 100}%` }}
              />
            </div>
          </div>
          {isEditable && totalRemplis < totalDispositifs && (
            <Button size="sm" variant="outline" className="shrink-0 h-9" onClick={allerAuProchain}>
              Prochain à remplir
            </Button>
          )}
        </div>
      )}

      {/* Navigation catégories */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {CATEGORIES.map(({ key, label }) => {
          const disabled = (key === 'boites' && !hasBoites) || (key === 'fk' && !hasFK);
          const av = avancement.find((a) => a.cat === key);
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => setActiveCategory(key)}
              className={cn(
                'shrink-0 px-4 py-2.5 rounded-xl font-semibold text-sm border-2 transition-all whitespace-nowrap min-h-[44px]',
                activeCategory === key
                  ? 'bg-blue-600 border-blue-600 text-white shadow-md'
                  : 'bg-white border-gray-200 text-gray-700 active:bg-gray-50',
                disabled && 'opacity-40 cursor-not-allowed'
              )}
            >
              {key === 'goliath' && nomsOkPasOk ? nomsOkPasOk : label}
              {av && av.total > 0 && (
                <span className={cn(
                  'ml-1.5 text-[11px] font-bold rounded-full px-1.5 py-0.5',
                  av.remplis === av.total
                    ? (activeCategory === key ? 'bg-white/25 text-white' : 'bg-green-100 text-green-700')
                    : (activeCategory === key ? 'bg-white/25 text-white' : 'bg-gray-100 text-gray-600'),
                )}>
                  {av.remplis === av.total ? '✓' : `${av.remplis}/${av.total}`}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Contenu catégorie */}
      <div className="space-y-3">
        {renderCategoryContent()}
      </div>

      {/* Produits utilisés — bureau uniquement */}
      {isOffice && <Card>
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-base">Produits utilisés</CardTitle>
          {isEditable && (
            <Button size="sm" variant="outline" onClick={() => setProducts((p) => [...p, { nom: '', quantite: undefined, unite: '' }])}>
              <Plus className="h-3.5 w-3.5 mr-1" /> Ajouter
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {products.length === 0 && <p className="text-sm text-gray-400">Aucun produit renseigné.</p>}
          {products.map((p, i) => (
            <div key={i} className="space-y-2 pb-3 border-b last:border-0 last:pb-0">
              <div className="flex items-center gap-2">
                {isEditable ? (
                  <select
                    className="flex-1 h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                    value={p.nom || ''}
                    onChange={(e) => {
                      const chosen = produitsTerrainList.find((x) => x.nom === e.target.value);
                      setProducts((prev) => prev.map((x, idx) => idx === i ? { ...x, nom: e.target.value, produitId: chosen?.id ?? undefined, unite: chosen?.unite ?? x.unite } : x));
                    }}
                  >
                    <option value="">— Sélectionner un produit —</option>
                    {produitsTerrainList.map((pt) => (
                      <option key={pt.id} value={pt.nom}>{pt.nom}</option>
                    ))}
                  </select>
                ) : (
                  <span className="flex-1 text-sm font-medium text-gray-800">{p.nom || '—'}</span>
                )}
                {isEditable && (
                  <Button size="icon" variant="ghost" className="text-red-500 shrink-0" onClick={() => setProducts((prev) => prev.filter((_, idx) => idx !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <Input
                  className="flex-1"
                  placeholder="N° lot"
                  value={p.lot || ''}
                  disabled={!isEditable}
                  onChange={(e) => setProducts((prev) => prev.map((x, idx) => idx === i ? { ...x, lot: e.target.value } : x))}
                />
                <Input
                  className="w-20"
                  type="number"
                  placeholder="Qté"
                  value={p.quantite ?? ''}
                  disabled={!isEditable}
                  onChange={(e) => setProducts((prev) => prev.map((x, idx) => idx === i ? { ...x, quantite: parseFloat(e.target.value) || undefined } : x))}
                />
                <Input
                  className="w-16"
                  placeholder="Unité"
                  value={p.unite || ''}
                  disabled={!isEditable}
                  onChange={(e) => setProducts((prev) => prev.map((x, idx) => idx === i ? { ...x, unite: e.target.value } : x))}
                />
              </div>
            </div>
          ))}
          {isEditable && products.length > 0 && (
            <Button size="sm" variant="outline" onClick={() => productsMutation.mutate(products)}>
              <Save className="h-3.5 w-3.5 mr-1" /> Enregistrer les produits
            </Button>
          )}
        </CardContent>
      </Card>}

      {/* Commentaire général */}
      <Card>
        <CardContent className="py-4">
          <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Commentaire général</label>
          <Textarea
            className="mt-2"
            rows={3}
            disabled={!isEditable}
            placeholder="Observations générales sur l'intervention…"
            value={commentaire}
            onChange={(e) => onCommentChange(e.target.value)}
          />
        </CardContent>
      </Card>

      {/* Historique de la fiche — bureau */}
      {isOffice && (fi.events?.length ?? 0) > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <History className="h-4 w-4 text-gray-500" /> Historique de la fiche
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="space-y-2">
              {fi.events!.map((ev) => {
                const LIBELLES: Record<string, { label: string; color: string }> = {
                  SOUMISSION: { label: 'Soumise', color: 'bg-amber-100 text-amber-800' },
                  VALIDATION: { label: 'Validée', color: 'bg-green-100 text-green-800' },
                  DEVALIDATION: { label: 'Validation annulée', color: 'bg-orange-100 text-orange-800' },
                  RENVOI: { label: 'Renvoyée en correction', color: 'bg-orange-100 text-orange-800' },
                  ANNULATION: { label: 'Annulée', color: 'bg-red-100 text-red-800' },
                  MODIFICATION: { label: 'Corrigée après validation', color: 'bg-blue-100 text-blue-800' },
                };
                const lib = LIBELLES[ev.action] ?? { label: ev.action, color: 'bg-gray-100 text-gray-700' };
                const quand = ev.action === 'MODIFICATION' ? ev.updatedAt : ev.createdAt;
                return (
                  <div key={ev.id} className="text-sm border-b last:border-0 pb-2 last:pb-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className={cn('px-2 py-0.5 rounded-full text-xs font-semibold', lib.color)}>{lib.label}</span>
                      <span className="text-xs text-gray-500">
                        {ev.user ? `${ev.user.prenom} ${ev.user.nom}` : '—'} · {new Date(quand).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    {ev.details && (
                      <ul className="mt-1 text-xs text-gray-600 list-disc pl-5 space-y-0.5">
                        {ev.details.split('\n').filter(Boolean).map((l, i) => <li key={i}>{l}</li>)}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Traçabilité — bureau uniquement */}
      {isOffice && (
        <Card>
          <CardHeader className="pb-2 cursor-pointer" onClick={() => setShowAudit((v) => !v)}>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <History className="h-4 w-4 text-gray-500" /> Traçabilité
              </CardTitle>
              {showAudit ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
            </div>
          </CardHeader>

          {showAudit && (
            <CardContent className="pt-0 space-y-4">
              {/* État actuel par dispositif */}
              {auditData?.controls && auditData.controls.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">État actuel par dispositif</p>
                  <div className="space-y-1">
                    {[...auditData.controls]
                      .sort(comparateurDispositifs(auditData.controls, (c: any) => c.device && ({ type: c.device.type, displayNumber: c.device.displayNumber, zoneNom: c.device.zone?.nom })))
                      .map((ctrl: any) => (
                        <div key={ctrl.id} className="flex items-center justify-between gap-2 py-1.5 border-b last:border-0 text-sm">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-medium shrink-0">
                              {estNumerote(deviceTypes.get(ctrl.device?.type)) ? `#${ctrl.device?.displayNumber}` : deviceTypes.get(ctrl.device?.type).label}
                              {ctrl.device?.zone?.nom && <span className="ml-1 text-xs text-gray-400">· {ctrl.device.zone.nom}</span>}
                            </span>
                            <span className="text-gray-500 truncate text-xs">{ctrl.device?.nom || ''}</span>
                            {ctrl.statusCode && (
                              <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 text-xs font-bold shrink-0">
                                {ctrl.statusCode}
                              </span>
                            )}
                          </div>
                          {ctrl.updatedBy ? (
                            <span className="flex items-center gap-1 text-xs text-gray-400 shrink-0">
                              <User className="h-3 w-3" />{ctrl.updatedBy.prenom} {ctrl.updatedBy.nom}
                            </span>
                          ) : (
                            <span className="text-xs text-gray-300 shrink-0">—</span>
                          )}
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Simple checks */}
              {auditData?.simpleChecks && auditData.simpleChecks.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Contrôles simples</p>
                  <div className="space-y-1">
                    {auditData.simpleChecks.map((sc: any) => {
                      const catLabel: Record<string, string> = { REGARDS: 'Regards / Avaloirs', GOLIATH: 'Goliath Gel', AUTRE: 'Autre' };
                      const subLabel = sc.subType ? ` · ${sc.subType.replace(/_/g, ' ').toLowerCase()}` : '';
                      return (
                        <div key={sc.id} className="flex items-center justify-between gap-2 py-1.5 border-b last:border-0 text-sm">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{catLabel[sc.category]}{subLabel}</span>
                            {sc.statut && (
                              <span className={cn(
                                'px-2 py-0.5 rounded-full text-xs font-bold',
                                sc.statut === 'OK' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                              )}>
                                {sc.statut === 'OK' ? 'OK' : 'Pas OK'}
                              </span>
                            )}
                          </div>
                          {sc.updatedBy ? (
                            <span className="flex items-center gap-1 text-xs text-gray-400 shrink-0">
                              <User className="h-3 w-3" />{sc.updatedBy.prenom} {sc.updatedBy.nom}
                            </span>
                          ) : <span className="text-xs text-gray-300">—</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Historique des modifications */}
              {auditData?.audits && auditData.audits.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Historique des modifications</p>
                  <div className="space-y-1">
                    {auditData.audits.map((a: any) => (
                      <div key={a.id} className="text-xs py-1.5 border-b last:border-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-gray-700">
                            {a.changedBy ? `${a.changedBy.prenom} ${a.changedBy.nom}` : 'Inconnu'}
                          </span>
                          <span className="text-gray-400">
                            {new Date(a.changedAt).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <div className="text-gray-500 mt-0.5">
                          {a.oldStatusCode !== a.newStatusCode && (
                            <span>{a.oldStatusCode || '—'} → <strong>{a.newStatusCode || '—'}</strong></span>
                          )}
                          {a.oldObservation !== a.newObservation && a.newObservation && (
                            <span className="ml-2 italic">"{a.newObservation}"</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {auditData && auditData.controls.length === 0 && auditData.simpleChecks.length === 0 && auditData.audits.length === 0 && (
                <p className="text-sm text-gray-400">Aucune donnée de traçabilité disponible.</p>
              )}
            </CardContent>
          )}
        </Card>
      )}

      {/* Confirmation : annuler la validation */}
      {showDevalider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setShowDevalider(false)}>
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-3" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-semibold text-base">Annuler la validation ?</h2>
            <p className="text-sm text-gray-600">
              La fiche repasse « soumise » et les produits sortis du stock y sont remis. Rien n'est perdu : vous pourrez la valider de nouveau.
              Pour une simple correction, inutile d'annuler la validation : modifiez directement la fiche.
            </p>
            <Textarea rows={2} placeholder="Motif (optionnel)" value={motifDevalidation} onChange={(e) => setMotifDevalidation(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowDevalider(false)}>Retour</Button>
              <Button className="bg-orange-600 hover:bg-orange-700" onClick={() => devaliderMutation.mutate()} disabled={devaliderMutation.isPending}>
                Annuler la validation
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Barre d'actions */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t shadow-lg p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2">
        {['DRAFT', 'IN_PROGRESS'].includes(fi.statut) && (
          <>
            <Button variant="outline" className="w-full sm:w-auto" onClick={() => saveAllTouched(controls)} disabled={isSaving}>
              <Save className="h-4 w-4 mr-2" /> Enregistrer le brouillon
            </Button>
            {isOffice ? (
              // Bureau : validation directe, sans passer par « soumise »
              <Button
                className="w-full sm:w-auto"
                onClick={async () => { await saveAllTouched(controls); validateMutation.mutate(); }}
                disabled={validateMutation.isPending || isSaving}
              >
                <ShieldCheck className="h-4 w-4 mr-2" /> Valider la fiche
              </Button>
            ) : (
              <Button className="w-full sm:w-auto" onClick={() => submitMutation.mutate()} disabled={submitMutation.isPending}>
                <Send className="h-4 w-4 mr-2" /> Soumettre
              </Button>
            )}
          </>
        )}
        {isOffice && isValidee && (
          <>
            <span className="text-xs text-gray-500 sm:mr-auto text-center sm:text-left">
              {isSaving ? 'Enregistrement…' : 'Corrections enregistrées automatiquement et tracées'}
            </span>
            <Button variant="outline" className="w-full sm:w-auto text-orange-700 border-orange-200 hover:text-orange-800" onClick={() => setShowDevalider(true)}>
              <Undo2 className="h-4 w-4 mr-2" /> Annuler la validation
            </Button>
          </>
        )}
        {isOffice && fi.statut === 'SUBMITTED' && (
          <>
            <Button variant="outline" className="w-full sm:w-auto text-red-600 hover:text-red-700" onClick={() => cancelMutation.mutate()} disabled={cancelMutation.isPending}>
              <Ban className="h-4 w-4 mr-2" /> Annuler définitivement
            </Button>
            <Button variant="outline" className="w-full sm:w-auto text-orange-600 hover:text-orange-700 border-orange-200" onClick={() => rejectMutation.mutate()} disabled={rejectMutation.isPending}>
              <ArrowLeft className="h-4 w-4 mr-2" /> Renvoyer en correction
            </Button>
            <Button className="w-full sm:w-auto" onClick={() => validateMutation.mutate()} disabled={validateMutation.isPending}>
              <ShieldCheck className="h-4 w-4 mr-2" /> Valider
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
