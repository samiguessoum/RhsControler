import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Plus,
  MapPin,
  Phone,
  Mail,
  Building2,
  Map,
  TrendingUp,
  FileText,
  FolderOpen,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  Edit2,
  Trash2,
  ChevronRight,
  Bug,
  Activity,
  User,
  Download,
  Upload,
  MessageSquareWarning,
  CheckCheck,
  Pencil,
  ListChecks,
  X,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import api, { zoningApi, fieldInterventionsApi, fieldReportsApi, interventionsApi, reclamationsApi } from '@/services/api';
import { formatDate, cn } from '@/lib/utils';
import { useDeviceTypes, estNumerote, compareNumeros } from '@/lib/deviceTypes';
import { Checkbox } from '@/components/ui/checkbox';
import { FichesAFaire } from '@/components/rapports/FichesAFaire';
import type {
  Site,
  ZoningVersion,
  Zone,
  MonitoringDevice,
  FieldIntervention,
  FieldInterventionStatut,
  DeviceType,
  DeviceStatut,
  SiteDocument,
  SiteAnalytics,
  SiteContact,
  FieldReport,
  Intervention,
  Reclamation,
} from '@/types';

// ─── Constants ────────────────────────────────────────────────────────────────

const DEVICE_STATUT_COLORS: Record<DeviceStatut, string> = {
  ACTIVE: 'bg-green-100 text-green-700',
  REMOVED: 'bg-red-100 text-red-700',
  INACTIVE: 'bg-gray-100 text-gray-500',
};

const FI_STATUT_CONFIG: Record<
  FieldInterventionStatut,
  { label: string; color: string; icon: typeof CheckCircle2 }
> = {
  DRAFT: { label: 'Brouillon', color: 'bg-gray-100 text-gray-700', icon: Clock },
  IN_PROGRESS: { label: 'En cours', color: 'bg-blue-100 text-blue-700', icon: Activity },
  SUBMITTED: { label: 'Soumise', color: 'bg-amber-100 text-amber-700', icon: AlertCircle },
  VALIDATED: { label: 'Validée', color: 'bg-green-100 text-green-700', icon: CheckCircle2 },
  CANCELLED: { label: 'Annulée', color: 'bg-red-100 text-red-700', icon: XCircle },
};

const ZONING_STATUT_CONFIG = {
  DRAFT: { label: 'Brouillon', color: 'bg-gray-100 text-gray-700' },
  ACTIVE: { label: 'Active', color: 'bg-green-100 text-green-700' },
  ARCHIVED: { label: 'Archivée', color: 'bg-slate-100 text-slate-600' },
};

// ─── Main component ───────────────────────────────────────────────────────────

const VALID_TABS = ['info', 'zoning', 'rapports', 'tendances', 'documents', 'reclamations'];

export function SiteDetailPage() {
  const { siteId } = useParams<{ siteId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialTab = VALID_TABS.includes(searchParams.get('tab') || '') ? searchParams.get('tab')! : 'info';

  // Site data — uses GET /sites/:id → { site: { ...siteData } }
  const {
    data: site,
    isLoading,
    isError,
  } = useQuery<Site>({
    queryKey: ['site', siteId],
    queryFn: async () => {
      const { data } = await api.get(`/sites/${siteId}`);
      return data.site as Site;
    },
    enabled: !!siteId,
  });

  // Zoning versions
  const { data: zoningVersionsRaw } = useQuery({
    queryKey: ['zoning-versions', siteId],
    queryFn: () => zoningApi.listVersions(siteId!),
    enabled: !!siteId,
  });
  const zoningVersions: ZoningVersion[] = Array.isArray(zoningVersionsRaw)
    ? zoningVersionsRaw
    : ((zoningVersionsRaw as { versions?: ZoningVersion[] })?.versions ?? []);

  // Site documents
  const { data: siteDocsRaw } = useQuery({
    queryKey: ['site-documents', siteId],
    queryFn: () => fieldInterventionsApi.listSiteDocuments(siteId!),
    enabled: !!siteId,
  });
  const siteDocuments: SiteDocument[] = Array.isArray(siteDocsRaw)
    ? siteDocsRaw
    : ((siteDocsRaw as { documents?: SiteDocument[] })?.documents ?? []);

  // Analytics (uses active version if available)
  const activeVersion = zoningVersions.find((v) => v.statut === 'ACTIVE');
  const { data: analyticsRaw } = useQuery({
    queryKey: ['site-analytics', siteId, activeVersion?.id],
    queryFn: () =>
      fieldInterventionsApi.getAnalytics(siteId!, { zoningVersionId: activeVersion?.id }),
    enabled: !!siteId,
  });
  const analytics = analyticsRaw as SiteAnalytics | undefined;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  if (isError || !site) {
    return (
      <div className="p-6 space-y-4">
        <p className="text-red-600 font-medium">Site introuvable.</p>
        <Button variant="ghost" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Retour
        </Button>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-start gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{site.nom}</h1>
            <div className="flex flex-wrap items-center gap-3 text-sm text-gray-500 mt-1">
              {site.ville && (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  {site.ville}
                </span>
              )}
              {site.tel && (
                <span className="flex items-center gap-1">
                  <Phone className="h-3 w-3" />
                  {site.tel}
                </span>
              )}
              {site.email && (
                <span className="flex items-center gap-1">
                  <Mail className="h-3 w-3" />
                  {site.email}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue={initialTab}>
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="info" className="flex items-center gap-1.5">
            <Building2 className="h-4 w-4" /> Informations
          </TabsTrigger>
          <TabsTrigger value="zoning" className="flex items-center gap-1.5">
            <Map className="h-4 w-4" /> Zoning
            {zoningVersions.length > 0 && (
              <Badge variant="secondary" className="ml-1 h-4 text-xs">
                {zoningVersions.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="rapports" className="flex items-center gap-1.5">
            <FileText className="h-4 w-4" /> Rapports
          </TabsTrigger>
          <TabsTrigger value="tendances" className="flex items-center gap-1.5">
            <TrendingUp className="h-4 w-4" /> Tendances
          </TabsTrigger>
          <TabsTrigger value="documents" className="flex items-center gap-1.5">
            <FolderOpen className="h-4 w-4" /> Documents
            {siteDocuments.length > 0 && (
              <Badge variant="secondary" className="ml-1 h-4 text-xs">
                {siteDocuments.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="reclamations" className="flex items-center gap-1.5">
            <MessageSquareWarning className="h-4 w-4" /> Réclamations
          </TabsTrigger>
        </TabsList>

        {/* ── Tab 1 : Informations ─────────────────────────────── */}
        <TabsContent value="info" className="mt-4 space-y-4">
          <InfoTab site={site} />
        </TabsContent>

        {/* ── Tab 2 : Zoning ──────────────────────────────────── */}
        <TabsContent value="zoning" className="mt-4">
          <ZoningTab siteId={siteId!} versions={zoningVersions} />
        </TabsContent>

        {/* ── Tab 3 : Rapports ──────────────────────────────────── */}
        <TabsContent value="rapports" className="mt-4">
          <RapportsTab siteId={siteId!} />
        </TabsContent>

        {/* ── Tab 4 : Tendances ─────────────────────────────────── */}
        <TabsContent value="tendances" className="mt-4">
          <TendancesTab analytics={analytics} />
        </TabsContent>

        {/* ── Tab 6 : Documents ─────────────────────────────────── */}
        <TabsContent value="documents" className="mt-4">
          <DocumentsTab siteId={siteId!} documents={siteDocuments} />
        </TabsContent>

        {/* ── Tab 7 : Réclamations ──────────────────────────────── */}
        <TabsContent value="reclamations" className="mt-4">
          <ReclamationsTab siteId={siteId!} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ─── Tab 1 : Informations ─────────────────────────────────────────────────────

function InfoTab({ site }: { site: Site }) {
  const contacts = site.contacts ?? [];

  return (
    <div className="space-y-4">
      {/* Client link */}
      <Card>
        <CardContent className="pt-4 pb-4">
          <div className="flex items-center gap-2 text-sm">
            <Building2 className="h-4 w-4 text-gray-400" />
            <span className="text-gray-500">Client :</span>
            <Link
              to={`/tiers/${site.clientId}`}
              className="text-blue-600 hover:underline font-medium"
            >
              Voir la fiche client
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Adresse */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Adresse</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          {site.adresse && <p>{site.adresse}</p>}
          {site.complement && <p className="text-gray-500">{site.complement}</p>}
          {(site.codePostal || site.ville) && (
            <p>{[site.codePostal, site.ville].filter(Boolean).join(' ')}</p>
          )}
          {site.pays && <p className="text-gray-500">{site.pays}</p>}
          {!site.adresse && !site.ville && (
            <p className="text-gray-400 italic">Adresse non renseignée</p>
          )}
        </CardContent>
      </Card>

      {/* Coordonnées */}
      {(site.tel || site.fax || site.email) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Coordonnées</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {site.tel && (
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-gray-400" />
                <span>{site.tel}</span>
              </div>
            )}
            {site.fax && (
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-gray-400" />
                <span className="text-gray-500">Fax : {site.fax}</span>
              </div>
            )}
            {site.email && (
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-gray-400" />
                <a href={`mailto:${site.email}`} className="text-blue-600 hover:underline">
                  {site.email}
                </a>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Informations pratiques */}
      {(site.horairesOuverture || site.accessibilite) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Informations pratiques</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {site.horairesOuverture && (
              <p>
                <span className="font-medium">Horaires : </span>
                {site.horairesOuverture}
              </p>
            )}
            {site.accessibilite && (
              <p>
                <span className="font-medium">Accès : </span>
                {site.accessibilite}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Notes */}
      {site.notes && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-gray-700 whitespace-pre-wrap">{site.notes}</p>
          </CardContent>
        </Card>
      )}

      {/* Contacts */}
      {contacts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Contacts du site</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {contacts.map((c: SiteContact) => (
              <div key={c.id} className="flex items-start gap-3 pb-3 border-b last:border-b-0 last:pb-0">
                <div className="h-8 w-8 rounded-full bg-gray-100 flex items-center justify-center shrink-0">
                  <User className="h-4 w-4 text-gray-500" />
                </div>
                <div className="text-sm">
                  <p className="font-medium">
                    {[c.civilite, c.prenom, c.nom].filter(Boolean).join(' ')}
                    {c.estPrincipal && (
                      <Badge variant="secondary" className="ml-2 text-xs">
                        Principal
                      </Badge>
                    )}
                  </p>
                  {c.fonction && <p className="text-gray-500">{c.fonction}</p>}
                  <div className="flex flex-wrap gap-3 mt-1 text-gray-500">
                    {c.tel && <span className="flex items-center gap-1"><Phone className="h-3 w-3" />{c.tel}</span>}
                    {c.telMobile && <span className="flex items-center gap-1"><Phone className="h-3 w-3" />{c.telMobile}</span>}
                    {c.email && (
                      <a href={`mailto:${c.email}`} className="flex items-center gap-1 text-blue-600 hover:underline">
                        <Mail className="h-3 w-3" />{c.email}
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ─── Tab 2 : Zoning ──────────────────────────────────────────────────────────

function ZoningTab({ siteId, versions }: { siteId: string; versions: ZoningVersion[] }) {
  const qc = useQueryClient();
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [importVersionId, setImportVersionId] = useState<string>('');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [createForm, setCreateForm] = useState({ nom: '', notes: '' });

  const importMut = useMutation({
    mutationFn: () => zoningApi.importZoning(importVersionId, importFile!),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ['zoning-versions', siteId] });
      qc.invalidateQueries({ queryKey: ['zoning-version', importVersionId] });
      setShowImportDialog(false);
      setImportFile(null);
      const summary = `Import réussi : ${result.createdZones} zone(s), ${result.createdDevices} dispositif(s)`;
      if (result.skippedRows > 0) {
        const details = (result.skipped ?? []).slice(0, 10).map((sk) => `Ligne ${sk.line} : ${sk.reason}`);
        const more = (result.skipped?.length ?? 0) > 10 ? `\n… et ${result.skipped!.length - 10} autre(s)` : '';
        toast.warning(`${summary} — ${result.skippedRows} ligne(s) ignorée(s)`, {
          description: <span className="whitespace-pre-line">{details.join('\n') + more}</span>,
          duration: 15000,
        });
      } else {
        toast.success(summary);
      }
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || "Erreur lors de l'import"),
  });
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(
    versions.find((v) => v.statut === 'ACTIVE')?.id ?? versions[0]?.id ?? null
  );
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  // Sélection multiple de dispositifs (suppression groupée)
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const deviceTypesAll = useDeviceTypes();
  const toggleSelection = (ids: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });
  const quitterSelection = () => { setSelectMode(false); setSelected(new Set()); };

  const bulkDeleteMut = useMutation({
    mutationFn: () => zoningApi.deleteDevicesBulk([...selected]),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['zoning-version', selectedVersionId] });
      setConfirmBulkDelete(false);
      quitterSelection();
      const parts = [];
      if (r.supprimes) parts.push(`${r.supprimes} supprimé(s)`);
      if (r.retires) parts.push(`${r.retires} passé(s) en « Retiré » (ils ont déjà des contrôles)`);
      toast.success(parts.join(' · ') || 'Aucun changement');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la suppression'),
  });

  const { data: versionRaw } = useQuery({
    queryKey: ['zoning-version', selectedVersionId],
    queryFn: () => zoningApi.getVersion(selectedVersionId!),
    enabled: !!selectedVersionId,
  });
  const version = versionRaw as ZoningVersion | undefined;

  const createMut = useMutation({
    mutationFn: (payload: { nom: string; notes?: string }) =>
      zoningApi.createVersion(siteId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['zoning-versions', siteId] });
      setShowCreateDialog(false);
      setCreateForm({ nom: '', notes: '' });
      toast.success('Version de zoning créée');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la création de la version'),
  });

  const activateMut = useMutation({
    mutationFn: (id: string) =>
      zoningApi.updateVersion(id, { statut: 'ACTIVE', dateActivation: new Date().toISOString() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['zoning-versions', siteId] });
      qc.invalidateQueries({ queryKey: ['zoning-version', selectedVersionId] });
      toast.success('Version activée');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de l\'activation'),
  });

  const duplicateMut = useMutation({
    mutationFn: (v: ZoningVersion) =>
      zoningApi.createVersion(siteId, { nom: `${v.nom} (copie)`, notes: v.notes }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['zoning-versions', siteId] });
      toast.success('Version dupliquée');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la duplication'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => zoningApi.deleteVersion(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['zoning-versions', siteId] });
      if (selectedVersionId === deleteConfirmId) setSelectedVersionId(null);
      setDeleteConfirmId(null);
      toast.success('Version supprimée');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la suppression'),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Versions de zoning</h2>
        <div className="flex items-center gap-2">
          {versions.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const active = versions.find((v) => v.statut === 'ACTIVE') ?? versions[0];
                setImportVersionId(active.id);
                setShowImportDialog(true);
              }}
            >
              <Upload className="h-4 w-4 mr-1" /> Importer
            </Button>
          )}
          <Button onClick={() => setShowCreateDialog(true)} size="sm">
            <Plus className="h-4 w-4 mr-1" /> Nouvelle version
          </Button>
        </div>
      </div>

      {versions.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-gray-400">
            <Map className="h-10 w-10 mb-3" />
            <p className="font-medium">Aucun zoning créé</p>
            <p className="text-sm mt-1">Créez la première version du plan de zonage de ce site.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-12 gap-4">
          {/* Sidebar — version list */}
          <div className="col-span-3 space-y-2">
            {versions.map((v) => (
              <button
                key={v.id}
                onClick={() => { setSelectedVersionId(v.id); quitterSelection(); }}
                className={cn(
                  'w-full text-left p-3 rounded-lg border transition-colors',
                  selectedVersionId === v.id
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-200 hover:border-gray-300 bg-white'
                )}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-medium text-sm">v{v.version}</span>
                  <Badge className={cn('text-xs', ZONING_STATUT_CONFIG[v.statut].color)}>
                    {ZONING_STATUT_CONFIG[v.statut].label}
                  </Badge>
                </div>
                <p className="text-xs text-gray-600 truncate">{v.nom}</p>
                <p className="text-xs text-gray-400 mt-1">{formatDate(v.createdAt)}</p>
              </button>
            ))}
          </div>

          {/* Version detail */}
          <div className="col-span-9">
            {version ? (
              <Card>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <CardTitle className="flex items-center gap-2 flex-wrap">
                        {version.nom}
                        <Badge className={cn('text-xs', ZONING_STATUT_CONFIG[version.statut].color)}>
                          {ZONING_STATUT_CONFIG[version.statut].label}
                        </Badge>
                      </CardTitle>
                      {version.notes && (
                        <p className="text-sm text-gray-500 mt-1">{version.notes}</p>
                      )}
                      {/* Résumé : nombre de zones et de dispositifs actifs par type */}
                      {(() => {
                        const actifs = (version.zones ?? []).flatMap((z) => z.devices ?? []).filter((d) => d.statut !== 'REMOVED');
                        const parType = new globalThis.Map<string, number>();
                        actifs.forEach((d) => parType.set(d.type, (parType.get(d.type) ?? 0) + 1));
                        const types = [...parType.entries()].sort((a, b) => deviceTypesAll.get(a[0]).ordre - deviceTypesAll.get(b[0]).ordre);
                        return (
                          <div className="flex flex-wrap items-center gap-1.5 mt-2">
                            <span className="text-xs text-gray-500 mr-1">
                              {(version.zones ?? []).length} zone{(version.zones ?? []).length > 1 ? 's' : ''} · {actifs.length} dispositif{actifs.length > 1 ? 's' : ''}
                            </span>
                            {types.map(([code, n]) => {
                              const dt = deviceTypesAll.get(code);
                              return (
                                <span key={code} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs"
                                  style={{ backgroundColor: `${dt.color}14`, borderColor: `${dt.color}55`, color: dt.color }}>
                                  {dt.emoji && <span>{dt.emoji}</span>}
                                  <span className="font-semibold">{n}</span>
                                  <span className="text-gray-700">{dt.label}</span>
                                </span>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {(version.zones ?? []).some((z) => (z.devices ?? []).length > 0) && (
                        <Button
                          size="sm"
                          variant={selectMode ? 'default' : 'outline'}
                          onClick={() => (selectMode ? quitterSelection() : setSelectMode(true))}
                        >
                          <ListChecks className="h-3.5 w-3.5 mr-1" />
                          {selectMode ? 'Terminer la sélection' : 'Sélectionner'}
                        </Button>
                      )}
                      {version.statut === 'DRAFT' && (
                        <Button
                          size="sm"
                          onClick={() => activateMut.mutate(version.id)}
                          disabled={activateMut.isPending}
                        >
                          Activer
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => duplicateMut.mutate(version)}
                        disabled={duplicateMut.isPending}
                      >
                        Dupliquer
                      </Button>
                      {version.statut === 'DRAFT' && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-500 hover:text-red-700 hover:border-red-300"
                          onClick={() => setDeleteConfirmId(version.id)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {!version.zones || version.zones.length === 0 ? (
                    <p className="text-sm text-gray-400 text-center py-8">Aucune zone définie</p>
                  ) : (
                    <div className="space-y-4">
                      {(() => {
                        // Max numéro existant par type, sur l'ensemble de la version
                        const maxByType = version.zones
                          .flatMap((z) => z.devices ?? [])
                          .reduce((acc, d) => {
                            const n = parseInt(d.displayNumber, 10);
                            if (!isNaN(n)) acc[d.type] = Math.max(acc[d.type] ?? 0, n);
                            return acc;
                          }, {} as Partial<Record<DeviceType, number>>);
                        return version.zones.map((zone) => (
                          <ZoneCard
                            key={zone.id}
                            zone={zone}
                            versionId={version.id}
                            maxByType={maxByType}
                            selectMode={selectMode}
                            selected={selected}
                            onToggle={toggleSelection}
                          />
                        ));
                      })()}
                    </div>
                  )}
                  <AddZoneButton versionId={version.id} />
                </CardContent>
              </Card>
            ) : (
              <div className="flex items-center justify-center h-40 text-gray-400">
                Sélectionnez une version
              </div>
            )}
          </div>
        </div>
      )}

      {/* Barre d'actions de la sélection multiple */}
      {selectMode && (
        <div className="sticky bottom-4 z-20 mx-auto flex w-fit items-center gap-3 rounded-full border bg-white px-4 py-2 shadow-lg">
          <span className="text-sm font-medium">
            {selected.size} dispositif{selected.size > 1 ? 's' : ''} sélectionné{selected.size > 1 ? 's' : ''}
          </span>
          <Button
            size="sm"
            variant="destructive"
            disabled={selected.size === 0 || bulkDeleteMut.isPending}
            onClick={() => setConfirmBulkDelete(true)}
          >
            <Trash2 className="h-3.5 w-3.5 mr-1" /> Supprimer
          </Button>
          <Button size="sm" variant="ghost" onClick={quitterSelection}>
            <X className="h-3.5 w-3.5 mr-1" /> Annuler
          </Button>
        </div>
      )}

      <AlertDialog open={confirmBulkDelete} onOpenChange={setConfirmBulkDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer {selected.size} dispositif{selected.size > 1 ? 's' : ''} ?</AlertDialogTitle>
            <AlertDialogDescription>
              Les dispositifs sans historique sont supprimés définitivement. Ceux qui ont déjà été contrôlés
              passent en « Retiré » pour garder leur historique dans les rapports.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 hover:bg-red-700" onClick={() => bulkDeleteMut.mutate()}>
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Import dialog */}
      <Dialog open={showImportDialog} onOpenChange={(o) => { if (!o) { setShowImportDialog(false); setImportFile(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Importer un zoning</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              Téléchargez le template Excel, remplissez-le, puis importez-le. Les zones existantes sont réutilisées ; les nouvelles sont créées automatiquement.
            </p>
            {versions.length > 1 && (
              <div className="space-y-1">
                <Label>Version cible</Label>
                <Select value={importVersionId} onValueChange={setImportVersionId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {versions.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        v{v.version} — {v.nom}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1">
              <Label>Fichier Excel (.xlsx)</Label>
              <Input
                type="file"
                accept=".xlsx"
                onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
              />
            </div>
            {importVersionId && (
              <a
                href={zoningApi.downloadImportTemplate(importVersionId)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:underline"
              >
                <Download className="h-3.5 w-3.5" /> Télécharger le template Excel
              </a>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowImportDialog(false); setImportFile(null); }}>
              Annuler
            </Button>
            <Button
              onClick={() => importMut.mutate()}
              disabled={!importFile || !importVersionId || importMut.isPending}
            >
              {importMut.isPending ? 'Import en cours…' : 'Importer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create dialog */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvelle version de zoning</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label>Nom *</Label>
              <Input
                placeholder="Ex: Zoning initial, Après rénovation…"
                value={createForm.nom}
                onChange={(e) => setCreateForm((f) => ({ ...f, nom: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Notes</Label>
              <Textarea
                placeholder="Description de cette version…"
                value={createForm.notes}
                onChange={(e) => setCreateForm((f) => ({ ...f, notes: e.target.value }))}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreateDialog(false)}>
              Annuler
            </Button>
            <Button
              onClick={() => createMut.mutate(createForm)}
              disabled={!createForm.nom || createMut.isPending}
            >
              Créer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={!!deleteConfirmId} onOpenChange={(o) => { if (!o) setDeleteConfirmId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette version ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible. Toutes les zones et dispositifs associés seront supprimés.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => deleteConfirmId && deleteMut.mutate(deleteConfirmId)}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ─── Zone card ────────────────────────────────────────────────────────────────

function ZoneCard({
  zone,
  versionId,
  maxByType,
  selectMode = false,
  selected,
  onToggle,
}: {
  zone: Zone;
  versionId: string;
  maxByType: Partial<Record<DeviceType, number>>;
  selectMode?: boolean;
  selected?: Set<string>;
  onToggle?: (ids: string[], on: boolean) => void;
}) {
  const qc = useQueryClient();
  const [showAddDevice, setShowAddDevice] = useState(false);
  const [editDevice, setEditDevice] = useState<MonitoringDevice | null>(null);
  const [deleteDeviceId, setDeleteDeviceId] = useState<string | null>(null);
  const [showEditZone, setShowEditZone] = useState(false);
  const [zoneForm, setZoneForm] = useState({ nom: zone.nom, etage: zone.etage ?? '', description: zone.description ?? '' });

  // ── Add form (simplifié : type + quantité) ──
  const deviceTypes = useDeviceTypes();
  const [addType, setAddType] = useState<DeviceType>('');
  const selectedAddType = addType || deviceTypes.activeTypes[0]?.code || '';
  const [addQty, setAddQty] = useState(1);
  // Premier numéro saisi à la création (vide = numéro suivant proposé automatiquement)
  const [addStart, setAddStart] = useState('');
  const [addNom, setAddNom] = useState('');
  const [addNotes, setAddNotes] = useState('');

  // ── Edit form ──
  const [editForm, setEditForm] = useState({ displayNumber: '', nom: '', notes: '', statut: 'ACTIVE' as DeviceStatut });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['zoning-version', versionId] });

  const addDevicesMut = useMutation({
    mutationFn: async () => {
      if (!selectedAddType) throw new Error('Aucun type de dispositif actif');
      // Un seul appel : tous les dispositifs sont créés, ou aucun
      await zoningApi.createDevicesBulk(zone.id, {
        type: selectedAddType,
        displayNumbers: numerosPrevus,
        nom: addNom || null,
        notes: addNotes || null,
        statut: 'ACTIVE',
      });
    },
    onSuccess: () => {
      invalidate();
      setShowAddDevice(false);
      setAddQty(1);
      setAddStart('');
      setAddNom('');
      setAddNotes('');
      toast.success(addQty === 1 ? 'Dispositif ajouté' : `${addQty} dispositifs ajoutés`);
    },
    onError: (error: any) => {
      // Un numéro a pu être pris entre-temps : rafraîchir pour recalculer la suite
      invalidate();
      toast.error(error?.response?.data?.error || error?.message || "Erreur lors de l'ajout");
    },
  });

  const updateDeviceMut = useMutation({
    mutationFn: () => zoningApi.updateDevice(editDevice!.id, editForm),
    onSuccess: () => {
      invalidate();
      setEditDevice(null);
      toast.success('Dispositif mis à jour');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la mise à jour'),
  });

  const deleteDeviceMut = useMutation({
    mutationFn: (id: string) => zoningApi.deleteDevice(id),
    onSuccess: () => {
      invalidate();
      setDeleteDeviceId(null);
      toast.success('Dispositif supprimé');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la suppression'),
  });

  const updateZoneMut = useMutation({
    mutationFn: () => zoningApi.updateZone(zone.id, zoneForm),
    onSuccess: () => {
      invalidate();
      setShowEditZone(false);
      toast.success('Zone mise à jour');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la mise à jour de la zone'),
  });

  const deleteZoneMut = useMutation({
    mutationFn: () => zoningApi.deleteZone(zone.id),
    onSuccess: () => {
      invalidate();
      toast.success('Zone supprimée');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la suppression de la zone'),
  });

  // Par type (ordre des paramètres), puis numéro croissant (2 avant 10)
  const devices = [...(zone.devices ?? [])].sort((a, b) =>
    deviceTypes.get(a.type).ordre - deviceTypes.get(b.type).ordre || compareNumeros(a.displayNumber, b.displayNumber));

  // Numéros prévus pour le prochain ajout : à partir du numéro saisi, ou du suivant disponible
  const addTypeNumerote = estNumerote(deviceTypes.get(selectedAddType));
  const suggestion = String((maxByType[selectedAddType] ?? 0) + 1).padStart(2, '0');
  const startSaisi = addTypeNumerote ? addStart.trim() : '';
  const startTexte = /^\d+$/.test(startSaisi) ? startSaisi : suggestion;
  const largeur = Math.max(2, startTexte.length);
  const startNum = parseInt(startTexte, 10);
  const numerosPrevus = Array.from({ length: addQty }, (_, i) => String(startNum + i).padStart(largeur, '0'));
  const startInvalide = addTypeNumerote && startSaisi !== '' && !/^\d+$/.test(startSaisi);
  const preview = addQty === 1 ? `#${numerosPrevus[0]}` : `#${numerosPrevus[0]} → #${numerosPrevus[numerosPrevus.length - 1]}`;
  const idsZone = devices.map((d) => d.id);
  const nbSelZone = idsZone.filter((id) => selected?.has(id)).length;

  return (
    <div className="border rounded-lg p-4">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-start gap-2">
          {selectMode && devices.length > 0 && (
            <Checkbox
              className="mt-1"
              checked={nbSelZone === 0 ? false : nbSelZone === devices.length ? true : 'indeterminate'}
              onCheckedChange={(v) => onToggle?.(idsZone, v === true)}
              aria-label={`Tout sélectionner dans ${zone.nom}`}
            />
          )}
          <div>
          <h3 className="font-medium">
            {zone.nom}
            <span className="ml-2 text-xs font-normal text-gray-400">{devices.length} dispositif{devices.length > 1 ? 's' : ''}</span>
          </h3>
          {zone.etage && <p className="text-xs text-gray-500">{zone.etage}</p>}
          {zone.description && <p className="text-xs text-gray-400">{zone.description}</p>}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => {
              setZoneForm({ nom: zone.nom, etage: zone.etage ?? '', description: zone.description ?? '' });
              setShowEditZone(true);
            }}
          >
            <Edit2 className="h-3 w-3" />
          </Button>
          {devices.length === 0 && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-red-400 hover:text-red-600"
              onClick={() => deleteZoneMut.mutate()}
              disabled={deleteZoneMut.isPending}
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setShowAddDevice(true)}>
            <Plus className="h-3 w-3 mr-1" /> Dispositif
          </Button>
        </div>
      </div>

      {devices.length > 0 ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2">
          {devices.map((device) => {
            const dt = deviceTypes.get(device.type);
            const estSel = !!selected?.has(device.id);
            return (
            <button
              key={device.id}
              onClick={() => {
                if (selectMode) { onToggle?.([device.id], !estSel); return; }
                setEditForm({ displayNumber: device.displayNumber, nom: device.nom ?? '', notes: device.notes ?? '', statut: device.statut });
                setEditDevice(device);
              }}
              className={cn(
                'flex items-center gap-2 p-2 rounded border text-xs text-left hover:opacity-80 transition-all',
                device.statut === 'REMOVED' && 'opacity-50 line-through',
                estSel && 'ring-2 ring-blue-500 ring-offset-1',
              )}
              style={{ backgroundColor: `${dt.color}1a`, borderColor: `${dt.color}55`, color: dt.color }}
              title={device.nom || device.notes || undefined}
            >
              {selectMode && <Checkbox checked={estSel} className="pointer-events-none h-3.5 w-3.5" tabIndex={-1} />}
              {dt.emoji ? <span className="shrink-0 leading-none">{dt.emoji}</span> : <Bug className="h-3 w-3 shrink-0" />}
              {estNumerote(dt) && <span className="font-semibold">#{device.displayNumber}</span>}
              <span className="truncate flex-1 text-gray-800">{device.nom || dt.label}</span>
              <span className={cn('px-1 rounded text-xs', DEVICE_STATUT_COLORS[device.statut])}>
                {device.statut === 'ACTIVE' ? '●' : device.statut === 'REMOVED' ? '✕' : '○'}
              </span>
            </button>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-gray-400">Aucun dispositif</p>
      )}

      {/* ── Add device dialog ── */}
      <Dialog open={showAddDevice} onOpenChange={(o) => { if (!o) { setShowAddDevice(false); setAddQty(1); setAddStart(''); setAddNom(''); setAddNotes(''); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajouter des dispositifs — {zone.nom}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label>Type *</Label>
              <Select value={selectedAddType} onValueChange={(v) => setAddType(v)}>
                <SelectTrigger><SelectValue placeholder="Aucun type actif" /></SelectTrigger>
                <SelectContent>
                  {deviceTypes.activeTypes.map((t) => (
                    <SelectItem key={t.code} value={t.code}>{t.emoji ? `${t.emoji} ` : ''}{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Les types se gèrent dans Paramètres → Dispositifs.</p>
            </div>
            <div className={cn('grid gap-3', addTypeNumerote ? 'grid-cols-2' : 'grid-cols-1')}>
              <div className="space-y-1">
                <Label>Quantité</Label>
                <Input
                  type="number"
                  min={1}
                  value={addQty}
                  onChange={(e) => setAddQty(Math.max(1, parseInt(e.target.value) || 1))}
                />
              </div>
              {addTypeNumerote && (
                <div className="space-y-1">
                  <Label>Premier numéro</Label>
                  <Input
                    inputMode="numeric"
                    placeholder={suggestion}
                    value={addStart}
                    onChange={(e) => setAddStart(e.target.value)}
                    className={cn(startInvalide && 'border-red-400')}
                  />
                </div>
              )}
            </div>
            <p className="text-sm text-muted-foreground -mt-2">
              {addTypeNumerote ? (
                startInvalide ? <span className="text-red-600">Le numéro ne doit contenir que des chiffres.</span>
                  : <>Sera numéroté <span className="font-medium text-foreground">{preview}</span>{!addStart.trim() && ' (suite des numéros existants)'}</>
              ) : (
                'Ce type de dispositif n\'a pas de numéro : il sera repéré par sa zone.'
              )}
            </p>
            <div className="space-y-1">
              <Label>Nom libre <span className="text-muted-foreground text-xs">(optionnel)</span></Label>
              <Input placeholder="Ex: près de l'entrée…" value={addNom} onChange={(e) => setAddNom(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Notes <span className="text-muted-foreground text-xs">(optionnel)</span></Label>
              <Textarea value={addNotes} onChange={(e) => setAddNotes(e.target.value)} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddDevice(false)}>Annuler</Button>
            <Button onClick={() => addDevicesMut.mutate()} disabled={addDevicesMut.isPending || !selectedAddType || startInvalide}>
              {addDevicesMut.isPending ? 'Ajout…' : addQty === 1 ? 'Ajouter' : `Ajouter ${addQty}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Edit device dialog ── */}
      <Dialog open={!!editDevice} onOpenChange={(o) => { if (!o) setEditDevice(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Modifier — {editDevice ? deviceTypes.get(editDevice.type).label : ''}
              {editDevice && estNumerote(deviceTypes.get(editDevice.type)) ? ` #${editDevice.displayNumber}` : ''}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {editDevice && estNumerote(deviceTypes.get(editDevice.type)) && (
              <div className="space-y-1">
                <Label>Numéro</Label>
                <Input value={editForm.displayNumber} onChange={(e) => setEditForm((f) => ({ ...f, displayNumber: e.target.value }))} />
              </div>
            )}
            <div className="space-y-1">
              <Label>Nom libre</Label>
              <Input value={editForm.nom} onChange={(e) => setEditForm((f) => ({ ...f, nom: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>Statut</Label>
              <Select value={editForm.statut} onValueChange={(v) => setEditForm((f) => ({ ...f, statut: v as DeviceStatut }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Actif</SelectItem>
                  <SelectItem value="INACTIVE">Inactif</SelectItem>
                  <SelectItem value="REMOVED">Retiré</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Notes</Label>
              <Textarea value={editForm.notes} onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              className="text-red-500 hover:text-red-700 mr-auto"
              onClick={() => { setDeleteDeviceId(editDevice!.id); setEditDevice(null); }}
            >
              <Trash2 className="h-3 w-3 mr-1" /> Supprimer
            </Button>
            <Button variant="outline" onClick={() => setEditDevice(null)}>Annuler</Button>
            <Button onClick={() => updateDeviceMut.mutate()} disabled={!editForm.displayNumber || updateDeviceMut.isPending}>
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete device confirm ── */}
      <AlertDialog open={!!deleteDeviceId} onOpenChange={(o) => { if (!o) setDeleteDeviceId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce dispositif ?</AlertDialogTitle>
            <AlertDialogDescription>Cette action est irréversible.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => deleteDeviceId && deleteDeviceMut.mutate(deleteDeviceId)}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Edit zone dialog ── */}
      <Dialog open={showEditZone} onOpenChange={setShowEditZone}>
        <DialogContent>
          <DialogHeader><DialogTitle>Modifier la zone</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label>Nom *</Label>
              <Input value={zoneForm.nom} onChange={(e) => setZoneForm((f) => ({ ...f, nom: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>Étage / Niveau</Label>
              <Input placeholder="RDC, 1er étage…" value={zoneForm.etage} onChange={(e) => setZoneForm((f) => ({ ...f, etage: e.target.value }))} />
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Textarea placeholder="Optionnel…" value={zoneForm.description} onChange={(e) => setZoneForm((f) => ({ ...f, description: e.target.value }))} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditZone(false)}>Annuler</Button>
            <Button onClick={() => updateZoneMut.mutate()} disabled={!zoneForm.nom || updateZoneMut.isPending}>
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Add zone button ──────────────────────────────────────────────────────────

function AddZoneButton({ versionId }: { versionId: string }) {
  const qc = useQueryClient();
  const [showDialog, setShowDialog] = useState(false);
  const [form, setForm] = useState({ nom: '', etage: '', description: '' });

  const mut = useMutation({
    mutationFn: () => zoningApi.createZone(versionId, form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['zoning-version', versionId] });
      setShowDialog(false);
      setForm({ nom: '', etage: '', description: '' });
      toast.success('Zone créée');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la création de la zone'),
  });

  return (
    <>
      <Button variant="outline" size="sm" className="mt-4 w-full" onClick={() => setShowDialog(true)}>
        <Plus className="h-3 w-3 mr-1" /> Ajouter une zone
      </Button>
      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvelle zone</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label>Nom *</Label>
              <Input
                placeholder="Ex: Administration RDC, Production…"
                value={form.nom}
                onChange={(e) => setForm((f) => ({ ...f, nom: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Étage / Niveau</Label>
              <Input
                placeholder="RDC, 1er étage, Mezzanine…"
                value={form.etage}
                onChange={(e) => setForm((f) => ({ ...f, etage: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Textarea
                placeholder="Optionnel…"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDialog(false)}>
              Annuler
            </Button>
            <Button onClick={() => mut.mutate()} disabled={!form.nom || mut.isPending}>
              Créer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ─── Tab 3 : Tendances ────────────────────────────────────────────────────────

function TendancesTab({ analytics }: { analytics?: SiteAnalytics }) {
  if (!analytics) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-12 text-gray-400">
          <TrendingUp className="h-10 w-10 mb-3" />
          <p className="font-medium">Aucune donnée disponible</p>
          <p className="text-sm mt-1">
            Les tendances apparaissent après les premières interventions validées.
          </p>
        </CardContent>
      </Card>
    );
  }

  const totalInsects = Object.values(analytics.deviceStats).reduce(
    (s, d) => s + d.insectTotal,
    0
  );
  const maxInsectMonth = Math.max(...analytics.insectTrend.map((t) => t.count), 1);

  // Top 5 devices by insect count
  const topDevices = Object.entries(analytics.deviceStats)
    .sort(([, a], [, b]) => b.insectTotal - a.insectTotal)
    .slice(0, 5);

  return (
    <div className="space-y-4">
      {/* Stats cards */}
      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-blue-600">{analytics.totalInterventions}</div>
            <p className="text-sm text-gray-500 mt-1">Interventions totales</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-orange-600">{totalInsects}</div>
            <p className="text-sm text-gray-500 mt-1">Insectes capturés (total)</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-green-600">
              {Object.keys(analytics.deviceStats).length}
            </div>
            <p className="text-sm text-gray-500 mt-1">Dispositifs contrôlés</p>
          </CardContent>
        </Card>
      </div>

      {/* Bar chart — insect trend */}
      {analytics.insectTrend.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Captures / mois (IK)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {analytics.insectTrend.map(({ month, count }) => (
                <div key={month} className="flex items-center gap-3 text-sm">
                  <span className="w-16 text-gray-500 text-xs shrink-0">{month}</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-2">
                    <div
                      className="bg-blue-500 h-2 rounded-full transition-all"
                      style={{ width: `${(count / maxInsectMonth) * 100}%` }}
                    />
                  </div>
                  <span className="w-8 text-right text-gray-700 text-xs">{count}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Goliath — suivi à part, hors dispositifs */}
      {analytics.goliath && analytics.goliath.trend.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              Goliath Gel — {analytics.goliath.pointCount} point{analytics.goliath.pointCount > 1 ? 's' : ''}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {analytics.goliath.trend.map(({ month, ok, pasOk }) => (
                <div key={month} className="flex items-center gap-3 text-sm">
                  <span className="w-16 text-gray-500 text-xs shrink-0">{month}</span>
                  <div className="flex-1 flex bg-gray-100 rounded-full h-2 overflow-hidden">
                    <div className="bg-green-500 h-2" style={{ width: `${(ok / (ok + pasOk)) * 100}%` }} />
                    <div className="bg-red-500 h-2" style={{ width: `${(pasOk / (ok + pasOk)) * 100}%` }} />
                  </div>
                  <span className="w-24 text-right text-xs">
                    <span className="text-green-600">{ok} OK</span>
                    {' · '}
                    <span className="text-red-600">{pasOk} Pas OK</span>
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Top devices */}
      {topDevices.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Top 5 dispositifs (captures)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {topDevices.map(([deviceId, stats], idx) => (
                <div key={deviceId} className="flex items-center gap-3 text-sm">
                  <span className="w-4 text-gray-400 text-xs">{idx + 1}.</span>
                  <span className="flex-1 text-gray-700 text-xs font-mono truncate">{deviceId}</span>
                  <span className="text-orange-600 font-medium text-xs">{stats.insectTotal}</span>
                  <span className="text-gray-400 text-xs">{stats.interventionCount} int.</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ─── Tab 3 : Rapports ─────────────────────────────────────────────────────────

// Périodes proposées pour le rapport Excel
type PeriodeExcel = 'annee' | 'anneePrec' | 'trimestre' | 'moisPrec' | 'perso';
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function bornesPeriodeExcel(p: PeriodeExcel): { dateFrom: string; dateTo: string } | null {
  const now = new Date();
  const y = now.getFullYear();
  if (p === 'annee') return { dateFrom: `${y}-01-01`, dateTo: `${y}-12-31` };
  if (p === 'anneePrec') return { dateFrom: `${y - 1}-01-01`, dateTo: `${y - 1}-12-31` };
  if (p === 'trimestre') {
    const q = Math.floor(now.getMonth() / 3);
    return { dateFrom: iso(new Date(y, q * 3, 1)), dateTo: iso(new Date(y, q * 3 + 3, 0)) };
  }
  if (p === 'moisPrec') return { dateFrom: iso(new Date(y, now.getMonth() - 1, 1)), dateTo: iso(new Date(y, now.getMonth(), 0)) };
  return null;
}

const fmtTrace = (d?: string | null) =>
  d ? new Date(d).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

/**
 * Onglet « Rapports » d'un site — tout au même endroit :
 * 1. créer un rapport (Excel de tendances ou rapport écrit PDF) ;
 * 2. ce qu'il reste à faire sur les fiches terrain du site ;
 * 3. les rapports déjà faits (télécharger, mettre à jour, modifier) ;
 * 4. l'historique des fiches validées.
 */
function RapportsTab({ siteId }: { siteId: string }) {
  const qc = useQueryClient();
  const [periode, setPeriode] = useState<PeriodeExcel>('annee');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showWrittenEditor, setShowWrittenEditor] = useState(false);
  const [writtenTitre, setWrittenTitre] = useState('');
  const [writtenContenu, setWrittenContenu] = useState('');
  const [contexte, setContexte] = useState<any>(null);
  // Rapport écrit en cours de modification (null = nouveau rapport)
  const [editingWrittenId, setEditingWrittenId] = useState<string | null>(null);
  const [toutesFiches, setToutesFiches] = useState(false);

  const { data: writtenReports = [] } = useQuery<any[]>({
    queryKey: ['written-reports', siteId],
    queryFn: () => fieldReportsApi.listWritten(siteId),
    enabled: !!siteId,
  });

  const { data: excelReports = [] } = useQuery<any[]>({
    queryKey: ['excel-reports', siteId],
    queryFn: async () => {
      const all = await fieldReportsApi.list(siteId);
      return (Array.isArray(all) ? all : []).filter((r: any) => r.xlsxPath);
    },
    enabled: !!siteId,
  });

  const { data: fichesValideesData } = useQuery({
    queryKey: ['fiches-validees', siteId, toutesFiches],
    queryFn: () => fieldInterventionsApi.list({ siteId, statut: 'VALIDATED', limit: toutesFiches ? 100 : 8 }),
  });
  const fichesValidees: FieldIntervention[] = (fichesValideesData as any)?.items ?? [];
  const totalValidees: number = (fichesValideesData as any)?.total ?? 0;

  // Tous les rapports du site, du plus récent au plus ancien
  const rapports = [
    ...excelReports.map((r) => ({ ...r, genre: 'excel' as const })),
    ...writtenReports.map((r) => ({ ...r, genre: 'pdf' as const })),
  ].sort((a, b) => new Date(b.misAJourLe ?? b.generatedAt).getTime() - new Date(a.misAJourLe ?? a.generatedAt).getTime());

  const telecharger = async (report: any) => {
    try {
      const blob = await fieldReportsApi.download(report.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${report.titre ?? 'rapport'}.${report.xlsxPath ? 'xlsx' : 'pdf'}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Erreur lors du téléchargement');
    }
  };

  const generateExcelMut = useMutation({
    mutationFn: (range: { dateFrom: string; dateTo: string }) => fieldReportsApi.generate(siteId, range),
    onSuccess: async (report: any) => {
      qc.invalidateQueries({ queryKey: ['site-documents', siteId] });
      qc.invalidateQueries({ queryKey: ['excel-reports', siteId] });
      await telecharger(report);
      toast.success('Rapport Excel prêt — téléchargement lancé');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la génération'),
  });

  const genererExcel = () => {
    const bornes = periode === 'perso' ? (dateFrom && dateTo ? { dateFrom, dateTo } : null) : bornesPeriodeExcel(periode);
    if (!bornes) { toast.error('Choisissez les dates de début et de fin'); return; }
    if (bornes.dateFrom > bornes.dateTo) { toast.error('La date de début doit précéder la date de fin'); return; }
    generateExcelMut.mutate(bornes);
  };

  // ── Rapport écrit ──
  const resumeDerniereIntervention = (ctx: any) => {
    const fi = ctx?.lastIntervention;
    if (!fi) return '';
    const lignes = [`Intervention du ${fi.date}`];
    if (fi.techniciens) lignes.push(`Techniciens : ${fi.techniciens}`);
    if (fi.produits?.length) lignes.push(`Produits utilisés :\n${fi.produits.map((p: string) => `  - ${p}`).join('\n')}`);
    if (fi.controles) lignes.push(`Contrôles : ${fi.controles.nbOK}/${fi.controles.nbTotal} dispositifs sans anomalie`);
    if (fi.controles?.nbProblemes > 0) lignes.push(`Dispositifs avec anomalie : ${fi.controles.nbProblemes}`);
    if (fi.goliath?.nbTotal > 0) lignes.push(`Goliath : ${fi.goliath.nbOK}/${fi.goliath.nbTotal} points OK`);
    if (ctx.reclamationsOuvertes > 0) lignes.push(`Réclamations ouvertes : ${ctx.reclamationsOuvertes}`);
    return lignes.join('\n');
  };

  const chargerContexte = async () => {
    try {
      const ctx = await fieldReportsApi.getContext(siteId);
      setContexte(ctx);
      return ctx;
    } catch {
      return null;
    }
  };

  const openWrittenEdit = async (r: any) => {
    setEditingWrittenId(r.id);
    setWrittenTitre(r.titre ?? '');
    setWrittenContenu(r.conclusion ?? '');
    setShowWrittenEditor(true);
    chargerContexte();
  };

  const openWrittenEditor = async () => {
    setEditingWrittenId(null);
    const ctx = await chargerContexte();
    const today = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
    setWrittenTitre(`Rapport — ${today}`);
    // Pré-remplissage : dernier rapport, sinon gabarit avec le résumé de la dernière intervention
    setWrittenContenu(
      ctx?.lastWrittenReport?.contenu
      || [resumeDerniereIntervention(ctx), '', 'Observations :', '', '', 'Recommandations :', ''].filter((l, i) => i > 0 || l).join('\n'),
    );
    setShowWrittenEditor(true);
  };

  const insererTexte = (texte: string) =>
    setWrittenContenu((c) => (c.trim() ? `${c.replace(/\s+$/, '')}\n\n${texte}` : texte));

  const generateWrittenMut = useMutation({
    mutationFn: () => editingWrittenId
      ? fieldReportsApi.updateWritten(editingWrittenId, { titre: writtenTitre, contenu: writtenContenu })
      : fieldReportsApi.generateWritten(siteId, { titre: writtenTitre, contenu: writtenContenu }),
    onSuccess: async (report: any) => {
      qc.invalidateQueries({ queryKey: ['written-reports', siteId] });
      qc.invalidateQueries({ queryKey: ['site-documents', siteId] });
      setShowWrittenEditor(false);
      toast.success(editingWrittenId ? 'Rapport modifié — le PDF a été refait' : 'Rapport PDF créé', {
        action: report?.id ? { label: 'Télécharger', onClick: () => telecharger(report) } : undefined,
      });
      setEditingWrittenId(null);
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la génération'),
  });

  const PERIODES: Array<{ v: PeriodeExcel; l: string }> = [
    { v: 'annee', l: `Année ${new Date().getFullYear()}` },
    { v: 'anneePrec', l: `Année ${new Date().getFullYear() - 1}` },
    { v: 'trimestre', l: 'Trimestre en cours' },
    { v: 'moisPrec', l: 'Mois dernier' },
    { v: 'perso', l: 'Autres dates…' },
  ];

  return (
    <div className="space-y-6">
      {/* ── 1. Créer un rapport ─────────────────────────────────── */}
      <div className="grid gap-3 md:grid-cols-2">
        <Card className="border-green-200">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-lg bg-green-100 text-green-700 flex items-center justify-center shrink-0">
                <TrendingUp className="h-5 w-5" />
              </div>
              <div>
                <p className="font-semibold">Rapport Excel de tendances</p>
                <p className="text-xs text-muted-foreground">Contrôles, insectes et graphiques sur une période. Le fichier se télécharge tout de suite.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PERIODES.map((p) => (
                <button
                  key={p.v}
                  type="button"
                  onClick={() => setPeriode(p.v)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs transition-colors',
                    periode === p.v ? 'border-green-600 bg-green-600 text-white' : 'border-gray-200 hover:border-green-400',
                  )}
                >
                  {p.l}
                </button>
              ))}
            </div>
            {periode === 'perso' && (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1"><Label className="text-xs">Du</Label><Input type="date" className="h-9" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} /></div>
                <div className="space-y-1"><Label className="text-xs">Au</Label><Input type="date" className="h-9" value={dateTo} onChange={(e) => setDateTo(e.target.value)} /></div>
              </div>
            )}
            <Button className="w-full bg-green-600 hover:bg-green-700" onClick={genererExcel} disabled={generateExcelMut.isPending}>
              <Download className="h-4 w-4 mr-1.5" /> {generateExcelMut.isPending ? 'Préparation du fichier…' : 'Créer et télécharger'}
            </Button>
          </CardContent>
        </Card>

        <Card className="border-blue-200">
          <CardContent className="p-4 space-y-3 h-full flex flex-col">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <p className="font-semibold">Rapport écrit (PDF)</p>
                <p className="text-xs text-muted-foreground">
                  Observations et recommandations rédigées pour le client. Pré-rempli avec le dernier rapport et la dernière intervention.
                </p>
              </div>
            </div>
            <div className="flex-1" />
            <Button className="w-full" onClick={openWrittenEditor}>
              <Pencil className="h-4 w-4 mr-1.5" /> Rédiger un rapport
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* ── 2. À faire sur ce site ──────────────────────────────── */}
      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">Fiches terrain à traiter</h2>
        <FichesAFaire siteId={siteId} compact />
      </div>

      {/* ── 3. Rapports du site ─────────────────────────────────── */}
      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
          Rapports du site {rapports.length > 0 && <span className="text-gray-400 font-normal normal-case">({rapports.length})</span>}
        </h2>
        {rapports.length === 0 ? (
          <Card><CardContent className="py-6 text-center text-sm text-gray-400">
            Aucun rapport pour l'instant. Créez-en un avec les boutons ci-dessus.
          </CardContent></Card>
        ) : (
          <div className="rounded-xl border bg-white divide-y">
            {rapports.map((r) => (
              <div key={r.id} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 px-3 py-2.5">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className={cn(
                    'h-8 w-8 rounded-md flex items-center justify-center shrink-0 text-[10px] font-bold',
                    r.genre === 'excel' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700',
                  )}>
                    {r.genre === 'excel' ? 'XLS' : 'PDF'}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">
                      {r.genre === 'excel' && r.dateDebut && r.dateFin
                        ? `Tendances du ${formatDate(r.dateDebut)} au ${formatDate(r.dateFin)}`
                        : r.titre}
                    </p>
                    <p className="text-xs text-gray-400">
                      {r.misAJourLe
                        ? `Mis à jour le ${fmtTrace(r.misAJourLe)}${r.misAJourPar ? ` par ${r.misAJourPar.prenom} ${r.misAJourPar.nom}` : ''}`
                        : `Créé le ${fmtTrace(r.generatedAt)}${r.generatedBy ? ` par ${r.generatedBy.prenom} ${r.generatedBy.nom}` : ''}`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 sm:justify-end">
                  {r.genre === 'excel' && r.dateDebut && r.dateFin && (
                    <Button
                      variant="ghost" size="sm" className="h-8 text-xs"
                      title="Refaire ce rapport avec les données à jour (remplace le fichier)"
                      disabled={generateExcelMut.isPending}
                      onClick={() => generateExcelMut.mutate({ dateFrom: r.dateDebut.slice(0, 10), dateTo: r.dateFin.slice(0, 10) })}
                    >
                      <RefreshCw className="h-3.5 w-3.5 mr-1" /> Mettre à jour
                    </Button>
                  )}
                  {r.genre === 'pdf' && (
                    <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => openWrittenEdit(r)}>
                      <Pencil className="h-3.5 w-3.5 mr-1" /> Modifier
                    </Button>
                  )}
                  <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => telecharger(r)}>
                    <Download className="h-3.5 w-3.5 mr-1" /> Télécharger
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── 4. Fiches validées ──────────────────────────────────── */}
      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-gray-700 uppercase tracking-wide">
          Fiches validées {totalValidees > 0 && <span className="text-gray-400 font-normal normal-case">({totalValidees})</span>}
        </h2>
        {fichesValidees.length === 0 ? (
          <Card><CardContent className="py-4 text-center text-sm text-gray-400">Aucune fiche validée pour ce site.</CardContent></Card>
        ) : (
          <div className="rounded-xl border bg-white divide-y">
            {fichesValidees.map((fi) => (
              <Link key={fi.id} to={`/field-interventions/${fi.id}`} className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50">
                <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                <span className="w-24 text-sm font-medium tabular-nums shrink-0">{formatDate(fi.dateIntervention)}</span>
                <span className="flex-1 text-sm text-gray-600 truncate">
                  {fi.type === 'OPERATION' ? 'Opération' : 'Visite de contrôle'}
                  {fi._count ? <span className="text-gray-400"> · {fi._count.controls} dispositif{fi._count.controls > 1 ? 's' : ''}</span> : null}
                </span>
                <ChevronRight className="h-4 w-4 text-gray-400 shrink-0" />
              </Link>
            ))}
            {totalValidees > fichesValidees.length && (
              <button type="button" className="w-full py-2 text-xs text-blue-600 hover:bg-gray-50" onClick={() => setToutesFiches(true)}>
                Afficher les {totalValidees} fiches
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Éditeur rapport écrit ────────────────────────────── */}
      <Dialog open={showWrittenEditor} onOpenChange={setShowWrittenEditor}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingWrittenId ? 'Modifier le rapport écrit' : 'Nouveau rapport écrit'}</DialogTitle>
            <DialogDescription>
              {editingWrittenId
                ? "Le PDF sera refait et remplacera l'ancien ; la date et l'auteur de la modification sont gardés."
                : 'Pré-rempli avec le dernier rapport ou le résumé de la dernière intervention. Modifiez librement.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="space-y-1">
              <Label>Titre *</Label>
              <Input value={writtenTitre} onChange={(e) => setWrittenTitre(e.target.value)} placeholder="Rapport d'intervention — Janvier 2027" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>Contenu *</Label>
                <div className="flex flex-wrap gap-1.5">
                  {contexte?.lastIntervention && (
                    <Button type="button" variant="outline" size="sm" className="h-7 text-xs"
                      onClick={() => insererTexte(resumeDerniereIntervention(contexte))}>
                      + Résumé de la dernière intervention
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => insererTexte('Observations :\n')}>
                    + Observations
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => insererTexte('Recommandations :\n')}>
                    + Recommandations
                  </Button>
                </div>
              </div>
              <textarea
                className="w-full min-h-[360px] rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring leading-relaxed resize-y"
                value={writtenContenu}
                onChange={(e) => setWrittenContenu(e.target.value)}
                placeholder="Rédigez votre rapport ici…"
              />
              <p className="text-xs text-gray-400 text-right">{writtenContenu.trim().split(/\s+/).filter(Boolean).length} mots</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowWrittenEditor(false)}>Annuler</Button>
            <Button onClick={() => generateWrittenMut.mutate()} disabled={!writtenTitre.trim() || !writtenContenu.trim() || generateWrittenMut.isPending}>
              {generateWrittenMut.isPending ? 'Création du PDF…' : editingWrittenId ? 'Enregistrer et refaire le PDF' : 'Créer le PDF'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Tab 6 : Documents ────────────────────────────────────────────────────────

const DOC_TYPES = ['rapport', 'controles', 'tendance', 'zoning', 'autre'] as const;

function DocumentsTab({ siteId, documents }: { siteId: string; documents: SiteDocument[] }) {
  const qc = useQueryClient();
  const [showDialog, setShowDialog] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [form, setForm] = useState({
    titre: '',
    type: 'rapport',
    filename: '',
    path: '',
    commentaire: '',
    annee: '',
  });

  const createMut = useMutation({
    mutationFn: () =>
      fieldInterventionsApi.createSiteDocument(siteId, {
        ...form,
        annee: form.annee ? parseInt(form.annee, 10) : undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['site-documents', siteId] });
      setShowDialog(false);
      setForm({ titre: '', type: 'rapport', filename: '', path: '', commentaire: '', annee: '' });
      toast.success('Document ajouté');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de l\'ajout du document'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => fieldInterventionsApi.deleteSiteDocument(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['site-documents', siteId] });
      setDeleteId(null);
      toast.success('Document supprimé');
    },
    onError: (error: any) => toast.error(error?.response?.data?.error || 'Erreur lors de la suppression du document'),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Documents archivés</h2>
        <Button size="sm" onClick={() => setShowDialog(true)}>
          <Plus className="h-4 w-4 mr-1" /> Ajouter un document
        </Button>
      </div>

      {documents.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-gray-400">
            <FolderOpen className="h-10 w-10 mb-3" />
            <p className="font-medium">Aucun document archivé</p>
            <p className="text-sm mt-1">
              Importez d'anciens rapports PDF, fichiers Excel, etc.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {documents.map((doc) => (
            <Card key={doc.id}>
              <CardContent className="flex items-center gap-4 py-3 px-4">
                <FileText className="h-5 w-5 text-gray-400 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{doc.titre}</p>
                  <div className="flex items-center gap-2 text-xs text-gray-500 mt-0.5">
                    <Badge variant="outline" className="text-xs">
                      {doc.type}
                    </Badge>
                    {doc.annee && <span>{doc.annee}</span>}
                    {doc.date && <span>{formatDate(doc.date)}</span>}
                    {doc.uploadedBy && (
                      <span>
                        {doc.uploadedBy.prenom} {doc.uploadedBy.nom}
                      </span>
                    )}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-red-400 hover:text-red-600 shrink-0"
                  onClick={() => setDeleteId(doc.id)}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Add document dialog */}
      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajouter un document archivé</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label>Titre *</Label>
              <Input
                value={form.titre}
                onChange={(e) => setForm((f) => ({ ...f, titre: e.target.value }))}
                placeholder="Rapport annuel 2024…"
              />
            </div>
            <div className="space-y-1">
              <Label>Type</Label>
              <Select value={form.type} onValueChange={(v) => setForm((f) => ({ ...f, type: v }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOC_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Année</Label>
                <Input
                  type="number"
                  placeholder="2024"
                  value={form.annee}
                  onChange={(e) => setForm((f) => ({ ...f, annee: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Nom du fichier *</Label>
                <Input
                  placeholder="rapport.pdf"
                  value={form.filename}
                  onChange={(e) => setForm((f) => ({ ...f, filename: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Chemin / URL *</Label>
              <Input
                placeholder="/uploads/…"
                value={form.path}
                onChange={(e) => setForm((f) => ({ ...f, path: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Commentaire</Label>
              <Textarea
                value={form.commentaire}
                onChange={(e) => setForm((f) => ({ ...f, commentaire: e.target.value }))}
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDialog(false)}>
              Annuler
            </Button>
            <Button
              onClick={() => createMut.mutate()}
              disabled={!form.titre || !form.filename || !form.path || createMut.isPending}
            >
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={!!deleteId} onOpenChange={(o) => { if (!o) setDeleteId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce document ?</AlertDialogTitle>
            <AlertDialogDescription>Cette action est irréversible.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => deleteId && deleteMut.mutate(deleteId)}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ─── Tab 7 : Réclamations ─────────────────────────────────────────────────────

function ReclamationsTab({ siteId }: { siteId: string }) {
  const qc = useQueryClient();
  const [newComment, setNewComment] = useState('');
  const [newDate, setNewDate] = useState(new Date().toISOString().slice(0, 10));
  const [editing, setEditing] = useState<Reclamation | null>(null);
  const [editComment, setEditComment] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Reclamation | null>(null);

  const { data: reclamations = [], isLoading } = useQuery<Reclamation[]>({
    queryKey: ['reclamations', siteId],
    queryFn: () => reclamationsApi.list(siteId),
    enabled: !!siteId,
  });

  const createMutation = useMutation({
    mutationFn: () => reclamationsApi.create(siteId, { commentaire: newComment.trim(), date: newDate }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['reclamations', siteId] });
      setNewComment('');
      setNewDate(new Date().toISOString().slice(0, 10));
      toast.success('Réclamation enregistrée');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erreur'),
  });

  const toggleStatut = useMutation({
    mutationFn: (r: Reclamation) => reclamationsApi.update(r.id, { statut: r.statut === 'OUVERT' ? 'RESOLU' : 'OUVERT' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reclamations', siteId] }),
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erreur'),
  });

  const editMutation = useMutation({
    mutationFn: () => reclamationsApi.update(editing!.id, { commentaire: editComment.trim() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['reclamations', siteId] });
      setEditing(null);
      toast.success('Réclamation mise à jour');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erreur'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => reclamationsApi.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['reclamations', siteId] });
      setDeleteTarget(null);
      toast.success('Réclamation supprimée');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erreur'),
  });

  const ouvertes = reclamations.filter((r) => r.statut === 'OUVERT').length;

  return (
    <div className="space-y-4">
      {/* Formulaire ajout */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <MessageSquareWarning className="h-4 w-4 text-orange-500" />
            Nouvelle réclamation
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-3">
            <Input
              type="date"
              className="w-40 shrink-0"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
            />
            <Textarea
              className="flex-1 min-h-[60px]"
              placeholder="Décrivez la réclamation…"
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
            />
          </div>
          <Button
            size="sm"
            onClick={() => createMutation.mutate()}
            disabled={!newComment.trim() || createMutation.isPending}
          >
            <Plus className="h-3.5 w-3.5 mr-1" /> Enregistrer
          </Button>
        </CardContent>
      </Card>

      {/* Liste */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">
              Historique ({reclamations.length})
            </CardTitle>
            {ouvertes > 0 && (
              <Badge variant="destructive" className="text-xs">
                {ouvertes} ouverte{ouvertes > 1 ? 's' : ''}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-gray-400">Chargement…</p>
          ) : reclamations.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-4">Aucune réclamation enregistrée.</p>
          ) : (
            <div className="divide-y">
              {reclamations.map((r) => (
                <div key={r.id} className="py-3 flex gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-medium text-gray-500">
                        {new Date(r.date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}
                      </span>
                      <span className={cn(
                        'text-xs font-semibold px-2 py-0.5 rounded-full',
                        r.statut === 'OUVERT' ? 'bg-orange-100 text-orange-700' : 'bg-green-100 text-green-700'
                      )}>
                        {r.statut === 'OUVERT' ? 'Ouvert' : 'Résolu'}
                      </span>
                      {r.createdBy && (
                        <span className="text-xs text-gray-400">
                          par {r.createdBy.prenom} {r.createdBy.nom}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-800 whitespace-pre-wrap">{r.commentaire}</p>
                  </div>
                  <div className="flex flex-col gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      title={r.statut === 'OUVERT' ? 'Marquer résolu' : 'Rouvrir'}
                      onClick={() => toggleStatut.mutate(r)}
                    >
                      <CheckCheck className={cn('h-3.5 w-3.5', r.statut === 'RESOLU' ? 'text-green-500' : 'text-gray-400')} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => { setEditing(r); setEditComment(r.commentaire); }}
                    >
                      <Pencil className="h-3.5 w-3.5 text-gray-400" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => setDeleteTarget(r)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-400" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialog édition */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modifier la réclamation</DialogTitle>
          </DialogHeader>
          <Textarea
            className="min-h-[100px]"
            value={editComment}
            onChange={(e) => setEditComment(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Annuler</Button>
            <Button onClick={() => editMutation.mutate()} disabled={!editComment.trim() || editMutation.isPending}>
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm suppression */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer la réclamation ?</AlertDialogTitle>
            <AlertDialogDescription>Cette action est irréversible.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
