import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ClipboardCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  Activity,
  ChevronRight,
  MapPin,
  Building2,
  ListTodo,
  Search,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { fieldInterventionsApi, tiersApi } from '@/services/api';
import { formatDate, cn } from '@/lib/utils';
import type { FieldIntervention, FieldInterventionStatut, Tiers } from '@/types';
import { FichesAFaire, useFichesAFaire, type FiltreAFaire } from '@/components/rapports/FichesAFaire';

// ─── Config ───────────────────────────────────────────────────────────────────

const FI_STATUT_CONFIG: Record<FieldInterventionStatut, { label: string; color: string; icon: typeof CheckCircle2 }> = {
  DRAFT:       { label: 'Brouillon',  color: 'bg-gray-100 text-gray-700',   icon: Clock },
  IN_PROGRESS: { label: 'En cours',   color: 'bg-blue-100 text-blue-700',   icon: Activity },
  SUBMITTED:   { label: 'Soumise',    color: 'bg-amber-100 text-amber-700', icon: AlertCircle },
  VALIDATED:   { label: 'Validée',    color: 'bg-green-100 text-green-700', icon: CheckCircle2 },
  CANCELLED:   { label: 'Annulée',    color: 'bg-red-100 text-red-700',     icon: XCircle },
};

// ─── Component ────────────────────────────────────────────────────────────────

export function TerrainPage() {
  const [onglet, setOnglet] = useState<'aFaire' | 'fiches' | 'sites'>('aFaire');
  const [filtre, setFiltre] = useState<FiltreAFaire>('tout');
  const [search, setSearch] = useState('');
  const { data } = useFichesAFaire();
  const c = data?.compteurs;
  const totalAFaire = (c?.manquantes ?? 0) + (c?.enCours ?? 0) + (c?.aValider ?? 0);

  const ouvrir = (f: FiltreAFaire) => { setOnglet('aFaire'); setFiltre((cur) => (cur === f ? 'tout' : f)); };

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Terrain & Rapports</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Les fiches terrain à créer, terminer et valider, puis les rapports de chaque site.
        </p>
      </div>

      {/* Compteurs cliquables : filtrent la liste « À faire » */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Fiches à créer" aide="visites réalisées sans fiche" value={c?.manquantes} color="text-orange-600"
          actif={onglet === 'aFaire' && filtre === 'manquantes'} onClick={() => ouvrir('manquantes')} />
        <StatCard label="En cours" aide="fiches pas encore terminées" value={c?.enCours} color="text-blue-600"
          actif={onglet === 'aFaire' && filtre === 'enCours'} onClick={() => ouvrir('enCours')} />
        <StatCard label="À valider" aide="à vérifier par le bureau" value={c?.aValider} color="text-amber-600"
          actif={onglet === 'aFaire' && filtre === 'aValider'} onClick={() => ouvrir('aValider')} />
        <StatCard label="Validées ce mois" aide="voir toutes les fiches" value={c?.valideesCeMois} color="text-green-600"
          actif={onglet === 'fiches'} onClick={() => setOnglet('fiches')} />
      </div>

      <Tabs value={onglet} onValueChange={(v) => setOnglet(v as typeof onglet)}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="aFaire" className="flex items-center gap-1.5">
              <ListTodo className="h-4 w-4" /> À faire
              {totalAFaire > 0 && <Badge variant="secondary" className="ml-1 h-4 text-xs">{totalAFaire}</Badge>}
            </TabsTrigger>
            <TabsTrigger value="fiches" className="flex items-center gap-1.5">
              <ClipboardCheck className="h-4 w-4" /> Toutes les fiches
            </TabsTrigger>
            <TabsTrigger value="sites" className="flex items-center gap-1.5">
              <Building2 className="h-4 w-4" /> Sites & rapports
            </TabsTrigger>
          </TabsList>
          {onglet === 'aFaire' && (
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Filtrer par client ou site…" className="pl-8 h-9" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          )}
        </div>

        <TabsContent value="aFaire" className="mt-4 space-y-3">
          {filtre !== 'tout' && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Filtre :</span>
              <Badge variant="outline">{{ manquantes: 'Fiches à créer', enCours: 'En cours', aValider: 'À valider', tout: '' }[filtre]}</Badge>
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setFiltre('tout')}>Tout afficher</Button>
            </div>
          )}
          <FichesAFaire filtre={filtre} search={search} />
        </TabsContent>

        <TabsContent value="fiches" className="mt-4">
          <ToutesLesFiches />
        </TabsContent>

        <TabsContent value="sites" className="mt-4">
          <ClientsSitesList />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({ label, aide, value, color, actif, onClick }: {
  label: string; aide: string; value?: number; color: string; actif?: boolean; onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'text-left rounded-xl border bg-white px-4 py-3 transition-all hover:shadow-sm hover:border-gray-300',
        actif && 'ring-2 ring-offset-1 ring-blue-500 border-transparent',
      )}
    >
      <div className={cn('text-2xl font-bold tabular-nums', color)}>{value ?? '–'}</div>
      <p className="text-sm font-medium text-gray-800 mt-0.5">{label}</p>
      <p className="text-xs text-muted-foreground">{aide}</p>
    </button>
  );
}

// Historique complet des fiches, filtrable (statut, type, recherche), page par page
function ToutesLesFiches() {
  const [search, setSearch] = useState('');
  const [statut, setStatut] = useState<string>('tous');
  const [type, setType] = useState<string>('tous');
  const [page, setPage] = useState(1);
  const LIMITE = 25;

  const { data, isLoading } = useQuery({
    queryKey: ['fiches-toutes', search, statut, type, page],
    queryFn: () => fieldInterventionsApi.list({
      search: search.trim() || undefined,
      statut: statut === 'tous' ? undefined : statut,
      type: type === 'tous' ? undefined : type,
      page,
      limit: LIMITE,
    }),
  });
  const items: FieldIntervention[] = (data as any)?.items ?? [];
  const total: number = (data as any)?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / LIMITE));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Client ou site…" className="pl-8 h-9" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <Select value={statut} onValueChange={(v) => { setStatut(v); setPage(1); }}>
          <SelectTrigger className="w-44 h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="tous">Tous les statuts</SelectItem>
            <SelectItem value="DRAFT,IN_PROGRESS">En cours</SelectItem>
            <SelectItem value="SUBMITTED">À valider</SelectItem>
            <SelectItem value="VALIDATED">Validées</SelectItem>
            <SelectItem value="CANCELLED">Annulées</SelectItem>
          </SelectContent>
        </Select>
        <Select value={type} onValueChange={(v) => { setType(v); setPage(1); }}>
          <SelectTrigger className="w-48 h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="tous">Opérations et visites</SelectItem>
            <SelectItem value="OPERATION">Opérations</SelectItem>
            <SelectItem value="VISITE">Visites de contrôle</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-32">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600" />
        </div>
      ) : items.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center justify-center py-10 text-muted-foreground">
          <ClipboardCheck className="h-8 w-8 mb-2" /><p className="text-sm">Aucune fiche trouvée</p>
        </CardContent></Card>
      ) : (
        <div className="rounded-xl border bg-white divide-y">
          {items.map((fi) => {
            const cfg = FI_STATUT_CONFIG[fi.statut];
            return (
              <Link key={fi.id} to={`/field-interventions/${fi.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-gray-50">
                <div className="w-24 shrink-0 text-sm font-medium tabular-nums">{formatDate(fi.dateIntervention)}</div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm truncate">
                    <span className="text-gray-500">{fi.client?.nomEntreprise} › </span>{fi.site?.nom}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {fi.type === 'OPERATION' ? 'Opération' : 'Visite de contrôle'}{fi._count ? ` · ${fi._count.controls} dispositif${fi._count.controls > 1 ? 's' : ''}` : ''}
                  </p>
                </div>
                <Badge className={cn('text-xs shrink-0', cfg.color)}>{cfg.label}</Badge>
                <ChevronRight className="h-4 w-4 text-gray-400 shrink-0" />
              </Link>
            );
          })}
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{total} fiches</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Précédent</Button>
            <span className="tabular-nums">{page} / {pages}</span>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Suivant</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ClientsSitesList() {
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['terrain-clients-sites', search],
    queryFn: () =>
      tiersApi.list({
        typeTiers: 'CLIENT',
        actif: true,
        search: search || undefined,
        limit: 100,
      }),
  });
  const clients: Tiers[] = data?.tiers ?? [];

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Rechercher un client..."
          className="pl-8 h-9"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-40">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600" />
        </div>
      ) : clients.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <Building2 className="h-10 w-10 mb-3" />
            <p className="font-medium">Aucun client trouvé</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {clients.map((client) => (
            <Card key={client.id}>
              <CardContent className="pt-4 pb-4 space-y-3">
                <div className="font-semibold text-sm flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-blue-600" />
                  {client.nomEntreprise}
                </div>

                {client.sites && client.sites.length > 0 ? (
                  <div className="grid gap-2">
                    {client.sites.map((site) => (
                      <div
                        key={site.id}
                        className="flex items-center justify-between p-3 bg-gradient-to-r from-blue-50 to-white rounded-lg border border-blue-100"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
                            <MapPin className="h-4 w-4 text-blue-600" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-sm text-blue-900 truncate">{site.nom}</div>
                            {(site.adresse || site.ville) && (
                              <p className="text-xs text-muted-foreground truncate">
                                {[site.adresse, site.ville].filter(Boolean).join(', ')}
                              </p>
                            )}
                          </div>
                        </div>
                        <Link to={`/sites/${site.id}?tab=rapports`}>
                          <Button variant="outline" size="sm" className="h-7 text-xs gap-1 shrink-0">
                            Rapports du site <ChevronRight className="h-3 w-3" />
                          </Button>
                        </Link>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground pl-6">Aucun site pour ce client</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
