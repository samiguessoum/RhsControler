import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { TrendingUp } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import api, { zoningApi } from '@/services/api';
import { cn } from '@/lib/utils';

interface Reglages {
  codesActivite: string[];
  codesAnomalie: string[];
  seuilVariationPoints: number;
  seuilVariationFK: number;
  visitesPointChaud: number;
  seuilAlerteTaux: number;
  nbVisitesComparees: number;
}

const SEUILS: Array<{ cle: keyof Reglages; label: string; aide: string; unite: string; min: number; max: number }> = [
  { cle: 'nbVisitesComparees', label: 'Visites comparées', aide: 'Nombre de visites précédentes prises en compte', unite: 'visites', min: 1, max: 12 },
  { cle: 'seuilVariationPoints', label: 'Hausse / baisse (boîtes, pièges)', aide: "Écart du taux d'activité à partir duquel on parle de hausse ou de baisse", unite: 'points de %', min: 1, max: 100 },
  { cle: 'seuilVariationFK', label: 'Hausse / baisse (insectes volants)', aide: 'Écart du nombre d\'insectes comptés par rapport à la visite précédente', unite: '%', min: 1, max: 500 },
  { cle: 'seuilAlerteTaux', label: 'Situation préoccupante dès', aide: 'Taux de boîtes consommées ou de pièges avec capture', unite: '%', min: 1, max: 100 },
  { cle: 'visitesPointChaud', label: 'Point chaud après', aide: 'Visites de suite avec activité dans une même zone', unite: 'visites', min: 2, max: 6 },
];

/** Réglages de l'analyse des tendances automatique (rapport d'opération et feuille Synthèse de l'Excel). */
export function ReglagesAnalyseTendances() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['reglages-analyse'],
    queryFn: async () => (await api.get('/settings/analyse-tendances')).data as { reglages: Reglages; defaut: Reglages },
  });
  const { data: etats = [] } = useQuery({ queryKey: ['control-statuses'], queryFn: zoningApi.listControlStatuses });
  const [form, setForm] = useState<Reglages | null>(null);
  useEffect(() => { if (data && !form) setForm(data.reglages); }, [data, form]);

  const sauver = useMutation({
    mutationFn: async (r: Reglages) => (await api.put('/settings/analyse-tendances', { reglages: r })).data,
    onSuccess: (d) => { setForm(d.reglages); qc.setQueryData(['reglages-analyse'], (o: any) => ({ ...o, reglages: d.reglages })); toast.success('Réglages de l\'analyse enregistrés'); },
    onError: () => toast.error('Enregistrement impossible'),
  });

  if (!form) return null;
  const basculer = (liste: 'codesActivite' | 'codesAnomalie', code: string) => {
    const autre = liste === 'codesActivite' ? 'codesAnomalie' : 'codesActivite';
    const dedans = form[liste].includes(code);
    setForm({
      ...form,
      [liste]: dedans ? form[liste].filter((c) => c !== code) : [...form[liste], code],
      // un état est soit une activité, soit une anomalie
      [autre]: dedans ? form[autre] : form[autre].filter((c) => c !== code),
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><TrendingUp className="h-5 w-5" /> Analyse des tendances</CardTitle>
        <CardDescription>
          Texte rédigé automatiquement dans le rapport d'opération et dans la feuille « Synthèse » du rapport Excel,
          en comparant chaque visite aux précédentes. Ces réglages décident de ce qui compte et des seuils.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label>Rôle de chaque état de contrôle</Label>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-600">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">État</th>
                  <th className="px-3 py-2 text-center font-medium">Activité de nuisibles</th>
                  <th className="px-3 py-2 text-center font-medium">Anomalie du matériel</th>
                </tr>
              </thead>
              <tbody>
                {etats.filter((e: any) => e.actif !== false).map((e: any) => (
                  <tr key={e.code} className="border-t">
                    <td className="px-3 py-1.5"><span className="font-mono font-semibold">{e.code}</span> <span className="text-gray-600">{e.label}</span></td>
                    {(['codesActivite', 'codesAnomalie'] as const).map((l) => (
                      <td key={l} className="px-3 py-1.5 text-center">
                        <input type="checkbox" className="h-4 w-4 accent-green-600" checked={form[l].includes(e.code)} onChange={() => basculer(l, e.code)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">Les autres états (RAS, remplacé, inactif…) ne comptent ni comme activité ni comme anomalie.</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SEUILS.map((s) => (
            <div key={s.cle} className="space-y-1">
              <Label className="text-sm">{s.label}</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="number" min={s.min} max={s.max} className="w-24"
                  value={form[s.cle] as number}
                  onChange={(e) => setForm({ ...form, [s.cle]: Number(e.target.value) })}
                />
                <span className="text-sm text-gray-500">{s.unite}</span>
              </div>
              <p className="text-xs text-muted-foreground">{s.aide}</p>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Button onClick={() => sauver.mutate(form)} disabled={sauver.isPending}>Enregistrer</Button>
          {data?.defaut && (
            <Button variant="ghost" className={cn('text-gray-500')} onClick={() => setForm(data.defaut)}>Revenir aux valeurs par défaut</Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
