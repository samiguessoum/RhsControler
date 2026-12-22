import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertCircle, CheckCircle2, ChevronRight, ClipboardEdit, FilePlus2, MapPin, ShieldCheck, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { fieldInterventionsApi, interventionsApi } from '@/services/api';
import { useAuthStore } from '@/store/auth.store';
import { cn, formatDate } from '@/lib/utils';
import type { FieldIntervention, FichesAFaire as FichesAFaireData, Intervention } from '@/types';

export type FiltreAFaire = 'tout' | 'manquantes' | 'enCours' | 'aValider';

/** Libellé court du type de visite : OP / VC */
const typeLabel = (t: string) => (t === 'OPERATION' ? 'Opération' : 'Visite de contrôle');

export function useFichesAFaire(siteId?: string) {
  return useQuery({
    queryKey: ['fiches-a-faire', siteId ?? 'tous'],
    queryFn: () => fieldInterventionsApi.aFaire(siteId),
  });
}

/**
 * Liste unique de « ce qu'il reste à faire » sur les fiches terrain, une action par ligne :
 * créer la fiche d'une visite réalisée, continuer une fiche en cours, valider une fiche soumise.
 */
export function FichesAFaire({
  siteId,
  filtre = 'tout',
  search = '',
  compact = false,
}: {
  siteId?: string;
  filtre?: FiltreAFaire;
  search?: string;
  compact?: boolean; // dans la fiche d'un site : pas de nom de site
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { canDo } = useAuthStore();
  const peutValider = canDo('manageInterventions');
  const peutCreer = canDo('realiserIntervention') || peutValider;
  const { data, isLoading } = useFichesAFaire(siteId);
  const [enCoursId, setEnCoursId] = useState<string | null>(null);

  const rafraichir = () => {
    qc.invalidateQueries({ queryKey: ['fiches-a-faire'] });
    qc.invalidateQueries({ queryKey: ['fiches-validees'] });
  };

  const creer = useMutation({
    mutationFn: (interventionId: string) => interventionsApi.startFieldReport(interventionId),
    onSuccess: (fi: FieldIntervention) => {
      rafraichir();
      navigate(`/field-interventions/${fi.id}`);
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Impossible de créer la fiche'),
  });

  const valider = useMutation({
    mutationFn: (id: string) => fieldInterventionsApi.validate(id),
    onMutate: (id) => setEnCoursId(id),
    onSuccess: () => { rafraichir(); toast.success('Fiche validée'); },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Erreur lors de la validation'),
    onSettled: () => setEnCoursId(null),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-32">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600" />
      </div>
    );
  }
  if (!data) return null;

  const q = search.trim().toLowerCase();
  const correspond = (x: { site?: { nom?: string } | null; client?: { nomEntreprise?: string } | null }) =>
    !q || x.site?.nom?.toLowerCase().includes(q) || x.client?.nomEntreprise?.toLowerCase().includes(q);

  const manquantes = (data as FichesAFaireData).manquantes.filter(correspond);
  const enCours = data.enCours.filter(correspond);
  const aValider = data.aValider.filter(correspond);
  const voir = (f: FiltreAFaire) => filtre === 'tout' || filtre === f;
  const rien = (!voir('manquantes') || !manquantes.length) && (!voir('enCours') || !enCours.length) && (!voir('aValider') || !aValider.length);

  if (rien) {
    return (
      <Card className="border-green-200 bg-green-50/40">
        <CardContent className="flex items-center gap-3 py-5 text-green-700">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <p className="text-sm font-medium">
            {q ? 'Aucun résultat pour cette recherche.' : 'Tout est à jour : aucune fiche à créer, à terminer ou à valider.'}
          </p>
        </CardContent>
      </Card>
    );
  }

  const Ligne = ({
    date, type, site, client, equipe, nbDispositifs, accent, statut, action,
  }: {
    date: string; type: string; site?: { id: string; nom: string } | null; client?: { nomEntreprise: string } | null;
    equipe?: string; nbDispositifs?: number; accent: string; statut: React.ReactNode; action: React.ReactNode;
  }) => (
    <div className={cn('flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 rounded-lg border bg-white px-3 py-2.5 border-l-4', accent)}>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="font-semibold">{formatDate(date, 'EEE d MMM yyyy')}</span>
          <span className="text-gray-500">· {typeLabel(type)}</span>
          {statut}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground mt-0.5">
          {!compact && site && (
            <span className="flex items-center gap-1 min-w-0">
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="truncate">{client?.nomEntreprise ? `${client.nomEntreprise} › ` : ''}{site.nom}</span>
            </span>
          )}
          {equipe && <span className="flex items-center gap-1"><Users className="h-3 w-3" />{equipe}</span>}
          {nbDispositifs != null && nbDispositifs > 0 && <span>{nbDispositifs} dispositif{nbDispositifs > 1 ? 's' : ''} contrôlé{nbDispositifs > 1 ? 's' : ''}</span>}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">{action}</div>
    </div>
  );

  const nomsEquipe = (fi: FieldIntervention) =>
    (fi.applicateurs ?? []).map((a) => a.employe ? `${a.employe.prenom} ${a.employe.nom.charAt(0)}.` : '').filter(Boolean).join(', ');

  const Section = ({ titre, aide, nb, icone, couleur, children }: { titre: string; aide: string; nb: number; icone: React.ReactNode; couleur: string; children: React.ReactNode }) => (
    <section className="space-y-2">
      <div className="flex items-baseline gap-2">
        <h3 className={cn('text-sm font-semibold flex items-center gap-1.5', couleur)}>{icone}{titre}</h3>
        <span className="text-xs font-semibold rounded-full px-2 py-0.5 bg-gray-100 text-gray-700">{nb}</span>
        <span className="text-xs text-muted-foreground hidden sm:inline">{aide}</span>
      </div>
      <div className="space-y-1.5">{children}</div>
    </section>
  );

  return (
    <div className="space-y-5">
      {voir('aValider') && aValider.length > 0 && (
        <Section titre="À valider" aide="Fiches terminées par l'équipe, à vérifier par le bureau" nb={aValider.length}
          icone={<ShieldCheck className="h-4 w-4" />} couleur="text-amber-700">
          {aValider.map((fi) => (
            <Ligne key={fi.id} date={fi.dateIntervention} type={fi.type} site={fi.site} client={fi.client}
              equipe={nomsEquipe(fi)} nbDispositifs={fi._count?.controls} accent="border-l-amber-400"
              statut={fi.submittedAt ? <span className="text-xs text-amber-700">soumise le {formatDate(fi.submittedAt)}</span> : null}
              action={<>
                <Link to={`/field-interventions/${fi.id}`}>
                  <Button variant="outline" size="sm" className="h-8">Vérifier <ChevronRight className="h-3.5 w-3.5 ml-0.5" /></Button>
                </Link>
                {peutValider && (
                  <Button size="sm" className="h-8 bg-green-600 hover:bg-green-700" disabled={valider.isPending && enCoursId === fi.id}
                    onClick={() => valider.mutate(fi.id)}>
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Valider
                  </Button>
                )}
              </>}
            />
          ))}
        </Section>
      )}

      {voir('enCours') && enCours.length > 0 && (
        <Section titre="En cours" aide="Fiches commencées, pas encore terminées" nb={enCours.length}
          icone={<ClipboardEdit className="h-4 w-4" />} couleur="text-blue-700">
          {enCours.map((fi) => (
            <Ligne key={fi.id} date={fi.dateIntervention} type={fi.type} site={fi.site} client={fi.client}
              equipe={nomsEquipe(fi)} nbDispositifs={fi._count?.controls} accent="border-l-blue-400"
              statut={<span className="text-xs text-blue-700">{fi.statut === 'DRAFT' ? 'brouillon' : 'en cours'}</span>}
              action={
                <Link to={`/field-interventions/${fi.id}`}>
                  <Button size="sm" className="h-8">Continuer <ChevronRight className="h-3.5 w-3.5 ml-0.5" /></Button>
                </Link>
              }
            />
          ))}
        </Section>
      )}

      {voir('manquantes') && manquantes.length > 0 && (
        <Section titre="Fiches à créer" aide="Visites marquées réalisées dans le planning, sans fiche terrain" nb={manquantes.length}
          icone={<FilePlus2 className="h-4 w-4" />} couleur="text-orange-700">
          {manquantes.map((iv: Intervention & { zoningActif: boolean }) => (
            <Ligne key={iv.id} date={iv.dateRealisee || iv.datePrevue} type={iv.type} site={iv.site} client={iv.client}
              accent="border-l-orange-400"
              statut={!iv.zoningActif ? <span className="text-xs text-red-600 flex items-center gap-1"><AlertCircle className="h-3 w-3" />site sans zoning</span> : null}
              action={!iv.zoningActif ? (
                <Link to={`/sites/${iv.siteId}?tab=zoning`}>
                  <Button variant="outline" size="sm" className="h-8">Configurer le zoning</Button>
                </Link>
              ) : peutCreer ? (
                <Button size="sm" variant="outline" className="h-8 border-orange-300 text-orange-700 hover:bg-orange-50"
                  disabled={creer.isPending} onClick={() => creer.mutate(iv.id)}>
                  <FilePlus2 className="h-3.5 w-3.5 mr-1" /> Créer la fiche
                </Button>
              ) : null}
            />
          ))}
        </Section>
      )}
    </div>
  );
}
