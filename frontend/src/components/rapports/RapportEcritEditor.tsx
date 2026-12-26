import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowDown, ArrowUp, Heading1, Heading2, List, MessageSquareQuote, Pilcrow, Plus, RefreshCw, Table2, Trash2, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { fieldInterventionsApi, fieldReportsApi } from '@/services/api';
import { cn, formatDate } from '@/lib/utils';
import type { BlocRapport, ContenuRapport, FieldIntervention } from '@/types';

const VIDE: ContenuRapport = { lieuDate: '', destinataire: '', objet: '', introduction: '', produits: [], blocs: [] };

const TYPES_BLOCS: Array<{ type: BlocRapport['type']; label: string; icone: React.ReactNode; aide: string }> = [
  { type: 'titre', label: 'Rubrique', icone: <Heading1 className="h-4 w-4" />, aide: '1. Dératisation' },
  { type: 'sousTitre', label: 'Sous-rubrique', icone: <Heading2 className="h-4 w-4" />, aide: '➢ Pièges mécaniques' },
  { type: 'texte', label: 'Paragraphe', icone: <Pilcrow className="h-4 w-4" />, aide: 'Texte libre' },
  { type: 'liste', label: 'Liste', icone: <List className="h-4 w-4" />, aide: 'Points à puces' },
  { type: 'tableau', label: 'Tableau', icone: <Table2 className="h-4 w-4" />, aide: 'Lignes et colonnes' },
  { type: 'conclusion', label: 'Conclusion', icone: <MessageSquareQuote className="h-4 w-4" />, aide: 'Conclusion : …' },
];

const nouveauBloc = (type: BlocRapport['type']): BlocRapport => {
  switch (type) {
    case 'liste': return { type, items: [''] };
    case 'tableau': return { type, titre: '', colonnes: ['Colonne 1', 'Colonne 2', 'Colonne 3'], lignes: [['', '', '']] };
    case 'conclusion': return { type, texte: '', items: [] };
    default: return { type, texte: '' };
  }
};

const zone = 'w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring leading-relaxed resize-y';

function Ajouter({ index, onAdd }: { index: number; onAdd: (i: number, t: BlocRapport['type']) => void }) {
  return (
    <div className="group relative flex items-center justify-center py-1">
      <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-transparent group-hover:border-gray-300" />
      <div className="relative flex flex-wrap justify-center gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
        {TYPES_BLOCS.map((t) => (
          <button
            key={t.type}
            type="button"
            title={`Ajouter : ${t.label} (${t.aide})`}
            onClick={() => onAdd(index, t.type)}
            className="flex items-center gap-1 rounded-full border bg-white px-2 py-0.5 text-[11px] text-gray-600 hover:border-blue-400 hover:text-blue-700"
          >
            <Plus className="h-3 w-3" />{t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function ListeEditable({ items, onChange, placeholder }: { items: string[]; onChange: (l: string[]) => void; placeholder: string }) {
  return (
    <div className="space-y-1.5" data-liste>
      {items.map((it, k) => (
        <div key={k} className="flex items-start gap-2">
          <span className="mt-2.5 h-1.5 w-1.5 rounded-full bg-gray-500 shrink-0" />
          <Input
            className="h-8 text-sm"
            value={it}
            placeholder={placeholder}
            onChange={(e) => onChange(items.map((x, j) => (j === k ? e.target.value : x)))}
            data-ligne={k}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                const conteneur = e.currentTarget.closest('[data-liste]');
                onChange([...items.slice(0, k + 1), '', ...items.slice(k + 1)]);
                // Le curseur passe sur la nouvelle ligne
                setTimeout(() => (conteneur?.querySelector(`[data-ligne="${k + 1}"]`) as HTMLInputElement | null)?.focus(), 0);
              }
            }}
          />
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => onChange(items.filter((_, j) => j !== k))}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => onChange([...items, ''])}>
        <Plus className="h-3 w-3 mr-1" /> Ajouter une ligne
      </Button>
    </div>
  );
}

/**
 * Rapport écrit sur le modèle du bureau (logo, date, destinataire, OBJET, produits, rubriques numérotées,
 * listes, tableaux, conclusions). Pré-rempli à partir d'une fiche terrain ; produit un Word et un PDF.
 */
export function RapportEcritEditor({
  siteId, open, onClose, rapport, onSaved,
}: {
  siteId: string;
  open: boolean;
  onClose: () => void;
  rapport?: any | null; // rapport existant à modifier
  onSaved: (report: any) => void;
}) {
  const [contenu, setContenu] = useState<ContenuRapport>(VIDE);
  const [ficheId, setFicheId] = useState<string>('');
  const [chargement, setChargement] = useState(false);
  const [enregistrement, setEnregistrement] = useState(false);

  // Fiches du site pour le pré-remplissage
  const { data: fichesData } = useQuery({
    queryKey: ['fiches-pour-rapport', siteId],
    queryFn: () => fieldInterventionsApi.list({ siteId, statut: 'VALIDATED,SUBMITTED,IN_PROGRESS', limit: 30 }),
    enabled: open,
  });
  const fiches: FieldIntervention[] = (fichesData as any)?.items ?? [];

  const preRemplir = async (fid?: string) => {
    setChargement(true);
    try {
      const { contenu: c, fieldInterventionId } = await fieldReportsApi.brouillon(siteId, fid || undefined);
      setContenu(c);
      setFicheId(fieldInterventionId ?? '');
    } catch (e: any) {
      toast.error(e?.response?.data?.error || 'Impossible de pré-remplir le rapport');
    } finally {
      setChargement(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    if (rapport?.contenuJson) {
      setContenu(rapport.contenuJson as ContenuRapport);
      setFicheId(rapport.fieldInterventionId ?? '');
    } else if (rapport) {
      // Ancien rapport en texte libre : on garde son texte dans un paragraphe, sous un en-tête pré-rempli
      (async () => {
        await preRemplir();
        setContenu((c) => ({ ...c, objet: rapport.titre || c.objet, blocs: [{ type: 'texte', texte: rapport.conclusion || '' }] }));
      })();
    } else {
      preRemplir();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rapport?.id]);

  const set = <K extends keyof ContenuRapport>(k: K, v: ContenuRapport[K]) => setContenu((c) => ({ ...c, [k]: v }));
  const majBloc = (i: number, b: BlocRapport) => setContenu((c) => ({ ...c, blocs: c.blocs.map((x, j) => (j === i ? b : x)) }));
  const supprimerBloc = (i: number) => setContenu((c) => ({ ...c, blocs: c.blocs.filter((_, j) => j !== i) }));
  const deplacerBloc = (i: number, d: -1 | 1) => setContenu((c) => {
    const blocs = [...c.blocs];
    const j = i + d;
    if (j < 0 || j >= blocs.length) return c;
    [blocs[i], blocs[j]] = [blocs[j], blocs[i]];
    return { ...c, blocs };
  });
  const insererBloc = (i: number, type: BlocRapport['type']) =>
    setContenu((c) => ({ ...c, blocs: [...c.blocs.slice(0, i), nouveauBloc(type), ...c.blocs.slice(i)] }));

  const enregistrer = async () => {
    if (!contenu.objet.trim()) { toast.error("Renseignez l'objet du rapport"); return; }
    setEnregistrement(true);
    try {
      const report = rapport
        ? await fieldReportsApi.updateWritten(rapport.id, { contenu })
        : await fieldReportsApi.generateWritten(siteId, { contenu, fieldInterventionId: ficheId || null });
      onSaved(report);
    } catch (e: any) {
      toast.error(e?.response?.data?.error || "Erreur lors de l'enregistrement du rapport");
    } finally {
      setEnregistrement(false);
    }
  };

  // Numérotation affichée comme dans le document (1., 2., …)
  let numero = 0;

  const renderBloc = (b: BlocRapport, i: number) => {
    const meta = TYPES_BLOCS.find((t) => t.type === b.type)!;
    if (b.type === 'titre') numero++;
    return (
      <div className={cn('rounded-lg border bg-white p-3', b.type === 'titre' && 'border-blue-200 bg-blue-50/40')}>
        <div className="flex items-center gap-2 mb-2">
          <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
            {meta.icone}{meta.label}{b.type === 'titre' ? ` ${numero}` : ''}
          </span>
          <div className="ml-auto flex items-center">
            <Button type="button" variant="ghost" size="icon" className="h-7 w-7" title="Monter" onClick={() => deplacerBloc(i, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
            <Button type="button" variant="ghost" size="icon" className="h-7 w-7" title="Descendre" onClick={() => deplacerBloc(i, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
            <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-red-500" title="Supprimer" onClick={() => supprimerBloc(i)}><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>
        </div>

        {(b.type === 'titre' || b.type === 'sousTitre') && (
          <Input
            className={cn('font-semibold', b.type === 'titre' ? 'text-base' : 'text-sm')}
            value={b.texte}
            placeholder={b.type === 'titre' ? 'ex : Dératisation' : 'ex : Pièges mécaniques'}
            onChange={(e) => majBloc(i, { ...b, texte: e.target.value })}
          />
        )}
        {b.type === 'texte' && (
          <textarea className={cn(zone, 'min-h-[72px]')} value={b.texte} onChange={(e) => majBloc(i, { ...b, texte: e.target.value })} />
        )}
        {b.type === 'liste' && (
          <ListeEditable items={b.items} placeholder="ex : Magasin de l'usine : Piège N° 01-02-03" onChange={(items) => majBloc(i, { ...b, items })} />
        )}
        {b.type === 'conclusion' && (
          <div className="space-y-2">
            <textarea className={cn(zone, 'min-h-[56px]')} value={b.texte} placeholder="Lors de cette opération l'équipe a constaté ce qui suit :" onChange={(e) => majBloc(i, { ...b, texte: e.target.value })} />
            <ListeEditable items={b.items ?? []} placeholder="Constat (facultatif)" onChange={(items) => majBloc(i, { ...b, items })} />
          </div>
        )}
        {b.type === 'tableau' && (
          <div className="space-y-2">
            <Input className="h-8 text-sm" value={b.titre ?? ''} placeholder="Titre du tableau (facultatif)" onChange={(e) => majBloc(i, { ...b, titre: e.target.value })} />
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    {b.colonnes.map((col, k) => (
                      <th key={k} className="border bg-blue-50 p-0.5 min-w-[110px]">
                        <div className="flex items-center">
                          <input
                            className="w-full bg-transparent px-1.5 py-1 text-xs font-semibold text-center focus:outline-none"
                            value={col}
                            onChange={(e) => majBloc(i, { ...b, colonnes: b.colonnes.map((x, j) => (j === k ? e.target.value : x)) })}
                          />
                          {b.colonnes.length > 1 && (
                            <button type="button" title="Supprimer la colonne" className="px-1 text-gray-400 hover:text-red-500"
                              onClick={() => majBloc(i, { ...b, colonnes: b.colonnes.filter((_, j) => j !== k), lignes: b.lignes.map((l) => l.filter((_, j) => j !== k)) })}>
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </th>
                    ))}
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {b.lignes.map((ligne, r) => (
                    <tr key={r}>
                      {ligne.map((cell, k) => (
                        <td key={k} className="border p-0">
                          <input
                            className="w-full bg-transparent px-1.5 py-1 text-xs focus:outline-none focus:bg-yellow-50"
                            value={cell}
                            onChange={(e) => majBloc(i, { ...b, lignes: b.lignes.map((l, rr) => (rr === r ? l.map((x, kk) => (kk === k ? e.target.value : x)) : l)) })}
                          />
                        </td>
                      ))}
                      <td className="text-center">
                        <button type="button" title="Supprimer la ligne" className="text-gray-400 hover:text-red-500"
                          onClick={() => majBloc(i, { ...b, lignes: b.lignes.filter((_, rr) => rr !== r) })}>
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex gap-1">
              <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => majBloc(i, { ...b, lignes: [...b.lignes, b.colonnes.map(() => '')] })}>
                <Plus className="h-3 w-3 mr-1" /> Ligne
              </Button>
              {b.colonnes.length < 12 && (
                <Button type="button" variant="ghost" size="sm" className="h-7 text-xs"
                  onClick={() => majBloc(i, { ...b, colonnes: [...b.colonnes, `Colonne ${b.colonnes.length + 1}`], lignes: b.lignes.map((l) => [...l, '']) })}>
                  <Plus className="h-3 w-3 mr-1" /> Colonne
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[94vh] overflow-y-auto grid-cols-[minmax(0,1fr)]">
        <DialogHeader>
          <DialogTitle>{rapport ? 'Modifier le rapport' : "Rapport d'opération"}</DialogTitle>
          <DialogDescription>
            Même présentation que vos rapports habituels : logo, destinataire, objet, produits, rubriques numérotées, tableaux.
            Le rapport est créé en Word (modifiable) et en PDF.
          </DialogDescription>
        </DialogHeader>

        {/* Pré-remplissage depuis une fiche terrain */}
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-blue-100 bg-blue-50/50 p-3">
          <div className="flex-1 min-w-[220px] space-y-1">
            <Label className="text-xs">Pré-remplir à partir de la fiche terrain du</Label>
            <select
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              value={ficheId}
              onChange={(e) => setFicheId(e.target.value)}
            >
              <option value="">Dernière fiche du site</option>
              {fiches.map((f) => (
                <option key={f.id} value={f.id}>
                  {formatDate(f.dateIntervention)} — {f.type === 'OPERATION' ? 'Opération' : 'Visite de contrôle'}{f.statut !== 'VALIDATED' ? ' (non validée)' : ''}
                </option>
              ))}
            </select>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={chargement}
            onClick={() => {
              if (contenu.blocs.length && !window.confirm('Remplacer le contenu actuel par celui de cette fiche ?')) return;
              preRemplir(ficheId);
            }}
          >
            <RefreshCw className={cn('h-4 w-4 mr-1.5', chargement && 'animate-spin')} /> Pré-remplir
          </Button>
        </div>

        <div className="space-y-4 py-1">
          {/* En-tête */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Lieu et date</Label>
              <Input value={contenu.lieuDate} onChange={(e) => set('lieuDate', e.target.value)} placeholder="Alger, le 23/12/2026" />
            </div>
            <div className="space-y-1 sm:row-span-2">
              <Label>Destinataire</Label>
              <textarea className={cn(zone, 'min-h-[84px] font-semibold text-center')} value={contenu.destinataire} onChange={(e) => set('destinataire', e.target.value)}
                placeholder={'A MONSIEUR LE RESPONSABLE HYGIENE SECURITE ENVIRONNEMENT\nNOM DU CLIENT'} />
            </div>
            <div className="space-y-1">
              <Label>Objet *</Label>
              <textarea className={cn(zone, 'min-h-[38px]')} rows={2} value={contenu.objet} onChange={(e) => set('objet', e.target.value)}
                placeholder="Rapport de l'opération de dératisation effectuée au niveau du site …" />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Introduction</Label>
            <textarea className={cn(zone, 'min-h-[64px]')} value={contenu.introduction} onChange={(e) => set('introduction', e.target.value)} />
          </div>

          {/* Produits */}
          <div className="space-y-1.5">
            <Label>Produits utilisés</Label>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-xs text-gray-600">
                  <tr>
                    <th className="px-2 py-1.5 text-left font-medium">Produit</th>
                    <th className="px-2 py-1.5 text-left font-medium">N° de lot</th>
                    <th className="px-2 py-1.5 text-left font-medium">Fabrication</th>
                    <th className="px-2 py-1.5 text-left font-medium">Péremption</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {contenu.produits.map((p, k) => (
                    <tr key={k} className="border-t">
                      {(['nom', 'lot', 'fabrication', 'peremption'] as const).map((champ) => (
                        <td key={champ} className="p-1">
                          <Input className="h-8 text-sm" value={p[champ]}
                            placeholder={champ === 'nom' ? 'GOLIATH GEL' : champ === 'lot' ? '24121M24' : '11/2024'}
                            onChange={(e) => set('produits', contenu.produits.map((x, j) => (j === k ? { ...x, [champ]: e.target.value } : x)))} />
                        </td>
                      ))}
                      <td className="text-center">
                        <button type="button" className="text-gray-400 hover:text-red-500" onClick={() => set('produits', contenu.produits.filter((_, j) => j !== k))}>
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button type="button" variant="ghost" size="sm" className="h-7 text-xs"
              onClick={() => set('produits', [...contenu.produits, { nom: '', lot: '', fabrication: '', peremption: '' }])}>
              <Plus className="h-3 w-3 mr-1" /> Ajouter un produit
            </Button>
          </div>

          {/* Corps du rapport */}
          <div className="space-y-1">
            <Label>Détail de l'opération</Label>
            <p className="text-xs text-muted-foreground">
              Rubriques numérotées automatiquement. Survolez l'espace entre deux éléments pour en insérer un (rubrique, liste, tableau…).
            </p>
            <div className="rounded-xl bg-gray-50 p-2">
              <Ajouter index={0} onAdd={insererBloc} />
              {contenu.blocs.map((b, i) => (
                <div key={i}>
                  {renderBloc(b, i)}
                  <Ajouter index={i + 1} onAdd={insererBloc} />
                </div>
              ))}
              {contenu.blocs.length === 0 && (
                <p className="py-6 text-center text-sm text-gray-400">Aucun élément — utilisez « Pré-remplir » ou les boutons ci-dessus.</p>
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="sticky -bottom-6 -mx-6 -mb-6 px-6 py-3 bg-white border-t z-10">
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={enregistrer} disabled={enregistrement || chargement}>
            {enregistrement ? 'Création des documents…' : rapport ? 'Enregistrer (Word + PDF)' : 'Créer le rapport (Word + PDF)'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
