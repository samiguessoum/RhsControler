import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, TrendingUp } from 'lucide-react';
import api from '@/services/api';
import { cn } from '@/lib/utils';

type Niveau = 'MAITRISEE' | 'A_SURVEILLER' | 'PREOCCUPANTE';
const STYLE: Record<Niveau, { libelle: string; classe: string }> = {
  MAITRISEE: { libelle: 'Situation maîtrisée', classe: 'bg-green-50 border-green-200 text-green-900' },
  A_SURVEILLER: { libelle: 'Situation à surveiller', classe: 'bg-amber-50 border-amber-200 text-amber-900' },
  PREOCCUPANTE: { libelle: 'Situation préoccupante', classe: 'bg-red-50 border-red-200 text-red-900' },
};

/** Résumé de l'analyse des tendances d'une fiche (comparaison avec les visites précédentes du site). */
export function EncartAnalyseTendances({ fieldInterventionId }: { fieldInterventionId: string }) {
  const [ouvert, setOuvert] = useState(false);
  const { data } = useQuery({
    queryKey: ['analyse-tendances', fieldInterventionId],
    queryFn: async () => (await api.get(`/field-interventions/${fieldInterventionId}/analyse-tendances`)).data as {
      niveau: Niveau; resume: string; pointsChauds: string[]; recommandations: string[]; nbVisitesComparees: number;
    },
    staleTime: 60_000,
  });
  if (!data) return null;
  const s = STYLE[data.niveau];
  return (
    <div className={cn('rounded-xl border px-4 py-3 text-sm', s.classe)}>
      <button type="button" className="w-full flex items-center gap-2 text-left" onClick={() => setOuvert((o) => !o)}>
        <TrendingUp className="h-4 w-4 shrink-0" />
        <span className="font-semibold">{s.libelle}</span>
        <span className="text-xs opacity-80 truncate">
          {data.nbVisitesComparees ? `comparée aux ${data.nbVisitesComparees} visite${data.nbVisitesComparees > 1 ? 's' : ''} précédente${data.nbVisitesComparees > 1 ? 's' : ''}` : 'première visite du site'}
          {data.pointsChauds.length ? ` · ${data.pointsChauds.length} point${data.pointsChauds.length > 1 ? 's' : ''} chaud${data.pointsChauds.length > 1 ? 's' : ''}` : ''}
        </span>
        {ouvert ? <ChevronUp className="h-4 w-4 ml-auto" /> : <ChevronDown className="h-4 w-4 ml-auto" />}
      </button>
      {ouvert && (
        <div className="mt-2 space-y-2">
          {data.pointsChauds.length > 0 && (
            <ul className="list-disc pl-5 space-y-0.5">{data.pointsChauds.map((p) => <li key={p}>{p}</li>)}</ul>
          )}
          <p className="font-medium">Recommandations</p>
          <ul className="list-disc pl-5 space-y-0.5">{data.recommandations.map((r) => <li key={r}>{r}</li>)}</ul>
          <p className="text-xs opacity-75">L'analyse complète est reprise dans le rapport d'opération (fiche du site → Rapports → Rédiger un rapport).</p>
        </div>
      )}
    </div>
  );
}
