import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { History, Pencil, Plus, Trash2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { clientsApi, encaissementsAnterieursApi, type EncaissementAnterieur } from '@/services/api';
import { calculerDroitTimbre } from '@/lib/droit-timbre';
import { cn } from '@/lib/utils';

const fmt = (n: number) => `${(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DA`;
const MODES: Record<string, string> = { ESPECES: 'Espèces', CHEQUE: 'Chèque', VIREMENT: 'Virement', CARTE: 'Carte', EFFET: 'Effet' };

type Form = {
  clientId: string | null;
  clientRecherche: string;
  referenceFacture: string;
  dateFacture: string;
  dateEncaissement: string;
  nature: 'PRESTATION' | 'PRODUIT';
  mode: string;
  montantTTC: string;
  tauxTVA: string;
  notes: string;
};

const vide = (): Form => ({
  clientId: null, clientRecherche: '', referenceFacture: '', dateFacture: '',
  dateEncaissement: new Date().toISOString().slice(0, 10), nature: 'PRESTATION', mode: 'VIREMENT',
  montantTTC: '', tauxTVA: '19', notes: '',
});

/**
 * Encaissements de factures des années précédentes (faites hors du logiciel) :
 * une prestation encaissée compte dans la G50 du mois de l'encaissement.
 */
export function EncaissementsAnterieurs({ annee }: { annee: number }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EncaissementAnterieur | null>(null);
  const [form, setForm] = useState<Form>(vide);
  const [suppr, setSuppr] = useState<EncaissementAnterieur | null>(null);

  const { data: liste = [] } = useQuery({
    queryKey: ['encaissements-anterieurs', annee],
    queryFn: () => encaissementsAnterieursApi.list(annee),
  });

  const recherche = form.clientRecherche.trim();
  const { data: clientsTrouves } = useQuery({
    queryKey: ['clients-recherche', recherche],
    queryFn: () => clientsApi.list({ search: recherche, limit: 8 }),
    enabled: open && !form.clientId && recherche.length >= 2,
  });

  useEffect(() => { if (!open) { setEditing(null); setForm(vide()); } }, [open]);

  const invalider = () => {
    qc.invalidateQueries({ queryKey: ['encaissements-anterieurs'] });
    qc.invalidateQueries({ queryKey: ['finance'] });
  };

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        clientId: form.clientId,
        clientNom: form.clientId ? null : form.clientRecherche.trim(),
        referenceFacture: form.referenceFacture.trim(),
        dateFacture: form.dateFacture || null,
        dateEncaissement: form.dateEncaissement,
        nature: form.nature,
        mode: form.mode,
        montantTTC: parseFloat(form.montantTTC.replace(',', '.')),
        tauxTVA: parseFloat(form.tauxTVA),
        notes: form.notes.trim() || null,
      } as Partial<EncaissementAnterieur>;
      return editing ? encaissementsAnterieursApi.update(editing.id, payload) : encaissementsAnterieursApi.create(payload);
    },
    onSuccess: () => {
      invalider();
      setOpen(false);
      toast.success(editing ? 'Encaissement modifié' : 'Encaissement ajouté — pris en compte dans la G50 du mois');
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || "Erreur lors de l'enregistrement"),
  });

  const del = useMutation({
    mutationFn: (id: string) => encaissementsAnterieursApi.delete(id),
    onSuccess: () => { invalider(); setSuppr(null); toast.success('Encaissement supprimé'); },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Erreur lors de la suppression'),
  });

  const ouvrirEdition = (e: EncaissementAnterieur) => {
    setEditing(e);
    setForm({
      clientId: e.clientId ?? null,
      clientRecherche: e.client?.nomEntreprise ?? e.clientNom ?? '',
      referenceFacture: e.referenceFacture,
      dateFacture: e.dateFacture?.slice(0, 10) ?? '',
      dateEncaissement: e.dateEncaissement.slice(0, 10),
      nature: e.nature,
      mode: e.mode ?? 'VIREMENT',
      montantTTC: String(e.montantTTC),
      tauxTVA: String(e.tauxTVA),
      notes: e.notes ?? '',
    });
    setOpen(true);
  };

  const ttc = parseFloat(form.montantTTC.replace(',', '.')) || 0;
  const taux = parseFloat(form.tauxTVA) || 0;
  const tva = ttc - ttc / (1 + taux / 100);
  const timbre = form.mode === 'ESPECES' ? calculerDroitTimbre(ttc) : 0;
  const valide = (form.clientId || form.clientRecherche.trim()) && form.referenceFacture.trim() && form.dateEncaissement && ttc > 0;
  const totalTVA = liste.filter((e) => e.nature === 'PRESTATION').reduce((s, e) => s + e.montantTVA, 0);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <History className="h-4 w-4 text-gray-500" /> Encaissements de factures des années précédentes
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              Factures faites avant le logiciel (ou une année précédente) et payées en {annee}. Une prestation encaissée compte
              dans la G50 du mois de l'encaissement ; un produit (TVA déjà déclarée à la facture) compte seulement en trésorerie.
            </CardDescription>
          </div>
          <Button size="sm" onClick={() => setOpen(true)} className="shrink-0">
            <Plus className="h-3.5 w-3.5 mr-1" /> Ajouter
          </Button>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        {liste.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun encaissement de facture antérieure en {annee}.</p>
        ) : (
          <div className="divide-y">
            {liste.map((e) => (
              <div key={e.id} className="flex items-center gap-3 py-2 text-sm">
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">
                    {e.referenceFacture} · {e.client?.nomEntreprise ?? e.clientNom}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Encaissé le {new Date(e.dateEncaissement).toLocaleDateString('fr-FR')}
                    {e.mode && ` · ${MODES[e.mode] ?? e.mode}`}
                    {' · '}{e.nature === 'PRESTATION' ? `Prestation — TVA ${fmt(e.montantTVA)} dans la G50` : 'Produit — hors G50'}
                    {e.droitTimbre > 0 && ` · timbre ${fmt(e.droitTimbre)}`}
                  </p>
                </div>
                <span className="font-semibold tabular-nums">{fmt(e.montantTTC)}</span>
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => ouvrirEdition(e)}><Pencil className="h-3.5 w-3.5" /></Button>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500" onClick={() => setSuppr(e)}><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            ))}
            <p className="pt-2 text-xs text-muted-foreground text-right">
              TVA ajoutée à la G50 {annee} : <strong className="text-foreground">{fmt(totalTVA)}</strong>
            </p>
          </div>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Modifier l'encaissement" : 'Encaissement d\'une facture antérieure'}</DialogTitle>
            <DialogDescription>La TVA d'une prestation est due le mois où l'argent est encaissé.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1 relative">
              <Label>Client *</Label>
              <Input
                placeholder="Rechercher un client, ou saisir son nom"
                value={form.clientRecherche}
                onChange={(e) => setForm((f) => ({ ...f, clientRecherche: e.target.value, clientId: null }))}
              />
              {form.clientId && <p className="text-[11px] text-green-700">Client du logiciel sélectionné</p>}
              {!form.clientId && recherche.length >= 2 && (clientsTrouves?.clients?.length ?? 0) > 0 && (
                <div className="absolute z-10 mt-1 w-full rounded-md border bg-white shadow-md max-h-48 overflow-y-auto">
                  {clientsTrouves!.clients.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="block w-full px-3 py-1.5 text-left text-sm hover:bg-gray-50"
                      onClick={() => setForm((f) => ({ ...f, clientId: c.id, clientRecherche: c.nomEntreprise }))}
                    >
                      {c.nomEntreprise}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>N° de facture *</Label>
                <Input value={form.referenceFacture} onChange={(e) => setForm((f) => ({ ...f, referenceFacture: e.target.value }))} placeholder="ex: FA2025-0142" />
              </div>
              <div className="space-y-1">
                <Label>Date de la facture</Label>
                <Input type="date" value={form.dateFacture} onChange={(e) => setForm((f) => ({ ...f, dateFacture: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Nature *</Label>
              <div className="grid grid-cols-2 gap-2">
                {(['PRESTATION', 'PRODUIT'] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, nature: n }))}
                    className={cn('rounded-md border px-3 py-2 text-sm text-left', form.nature === n ? 'border-blue-500 bg-blue-50' : 'border-gray-200')}
                  >
                    <span className="font-medium">{n === 'PRESTATION' ? 'Prestation' : 'Vente de produits'}</span>
                    <span className="block text-[11px] text-muted-foreground">{n === 'PRESTATION' ? 'TVA comptée dans la G50 du mois' : 'TVA déjà déclarée : hors G50'}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1 col-span-1">
                <Label>Encaissé le *</Label>
                <Input type="date" value={form.dateEncaissement} onChange={(e) => setForm((f) => ({ ...f, dateEncaissement: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label>Montant TTC *</Label>
                <Input inputMode="decimal" value={form.montantTTC} onChange={(e) => setForm((f) => ({ ...f, montantTTC: e.target.value }))} placeholder="0,00" />
              </div>
              <div className="space-y-1">
                <Label>Taux TVA</Label>
                <select className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={form.tauxTVA} onChange={(e) => setForm((f) => ({ ...f, tauxTVA: e.target.value }))}>
                  <option value="19">19 %</option>
                  <option value="9">9 %</option>
                  <option value="0">0 %</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Mode de paiement</Label>
              <select className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={form.mode} onChange={(e) => setForm((f) => ({ ...f, mode: e.target.value }))}>
                {Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            {ttc > 0 && (
              <p className="text-xs rounded-md bg-gray-50 border px-3 py-2">
                Dont TVA : <strong>{fmt(tva)}</strong>
                {form.nature === 'PRESTATION' ? ` → ajoutée à la G50 de ${new Date(form.dateEncaissement || Date.now()).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}` : ' (hors G50)'}
                {timbre > 0 && <> · droit de timbre : <strong>{fmt(timbre)}</strong></>}
              </p>
            )}
            <div className="space-y-1">
              <Label>Notes</Label>
              <Textarea rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Annuler</Button>
            <Button onClick={() => save.mutate()} disabled={!valide || save.isPending}>{save.isPending ? 'Enregistrement…' : 'Enregistrer'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!suppr} onOpenChange={(o) => !o && setSuppr(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Supprimer cet encaissement ?</DialogTitle>
            <DialogDescription>{suppr?.referenceFacture} — {suppr && fmt(suppr.montantTTC)}. La G50 et la trésorerie seront recalculées.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuppr(null)}>Annuler</Button>
            <Button variant="destructive" onClick={() => suppr && del.mutate(suppr.id)} disabled={del.isPending}>Supprimer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
