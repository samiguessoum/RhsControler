import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle, CheckCircle2, Download, Eye, FileText, FolderOpen, Image as ImageIcon, Pencil, Plus, Search,
  Trash2, Upload, UserRound, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { dossiersApi, type DocumentEmploye, type ResumeDossierEmploye } from '@/services/api';
import { CATEGORIES_DOCUMENT_EMPLOYE, TYPES_DOCUMENT_EMPLOYE } from '@/lib/documents-employe';
import { cn, formatDate } from '@/lib/utils';

const labelType = (code: string) => TYPES_DOCUMENT_EMPLOYE.find((t) => t.code === code)?.label ?? code;
const estEssentiel = (code: string) => TYPES_DOCUMENT_EMPLOYE.some((t) => t.code === code && 'essentiel' in t && t.essentiel);

const taille = (o?: number | null) =>
  !o ? '' : o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} Ko` : `${(o / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;

/** Échéance : rouge si dépassée, orange dans les 30 jours */
function etatExpiration(date?: string | null): 'expire' | 'bientot' | null {
  if (!date) return null;
  const j = (new Date(date).getTime() - Date.now()) / 86400000;
  if (j < 0) return 'expire';
  if (j <= 30) return 'bientot';
  return null;
}

async function ouvrir(doc: DocumentEmploye, telecharger = false) {
  try {
    const blob = await dossiersApi.download(doc.id);
    const url = URL.createObjectURL(blob);
    const visible = !telecharger && /^(application\/pdf|image\/)/.test(doc.mimeType ?? '');
    if (visible) {
      window.open(url, '_blank', 'noopener');
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.filename;
      a.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    toast.error('Impossible de récupérer le document');
  }
}

// ─────────────────────────────────────────────────────────────────────────────

export function DossiersPersonnel({ canManage }: { canManage: boolean }) {
  const [recherche, setRecherche] = useState('');
  const [filtre, setFiltre] = useState<'tous' | 'incomplets'>('tous');
  const [selectionId, setSelectionId] = useState<string | null>(null);

  const { data: employes = [], isLoading } = useQuery({ queryKey: ['dossiers-resume'], queryFn: dossiersApi.resume });

  const liste = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return employes
      .filter((e) => !q || `${e.prenom} ${e.nom} ${e.nom} ${e.prenom} ${e.postes.join(' ')}`.toLowerCase().includes(q))
      .filter((e) => filtre === 'tous' || e.manquants.length > 0);
  }, [employes, recherche, filtre]);

  const nbIncomplets = employes.filter((e) => e.manquants.length > 0).length;
  const selection = employes.find((e) => e.id === selectionId) ?? null;

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      {/* ── Liste des employés ── */}
      <div className="rounded-xl border bg-white shadow-sm overflow-hidden flex flex-col lg:max-h-[calc(100vh-220px)]">
        <div className="p-3 border-b space-y-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
            <Input className="pl-8" placeholder="Rechercher un employé…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
          </div>
          <div className="flex gap-1 text-xs">
            <button type="button" onClick={() => setFiltre('tous')}
              className={cn('rounded-full px-3 py-1 border', filtre === 'tous' ? 'bg-green-600 text-white border-green-600' : 'bg-white text-gray-600')}>
              Tous ({employes.length})
            </button>
            <button type="button" onClick={() => setFiltre('incomplets')}
              className={cn('rounded-full px-3 py-1 border', filtre === 'incomplets' ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-gray-600')}>
              Dossiers incomplets ({nbIncomplets})
            </button>
          </div>
        </div>
        <div className="overflow-y-auto divide-y">
          {isLoading && <p className="p-4 text-sm text-gray-400">Chargement…</p>}
          {!isLoading && liste.length === 0 && <p className="p-4 text-sm text-gray-400">Aucun employé.</p>}
          {liste.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => {
                setSelectionId(e.id);
                // Écran étroit : le dossier s'affiche sous la liste, on l'amène à l'écran
                if (window.innerWidth < 1024) {
                  setTimeout(() => document.getElementById('dossier-employe')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
                }
              }}
              className={cn('w-full text-left px-3 py-2.5 hover:bg-gray-50 flex items-center gap-3', selectionId === e.id && 'bg-green-50 hover:bg-green-50')}
            >
              <div className={cn('h-9 w-9 shrink-0 rounded-full flex items-center justify-center text-xs font-bold',
                e.actif ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400')}>
                {(e.prenom[0] ?? '').toUpperCase()}{(e.nom[0] ?? '').toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className={cn('text-sm font-medium truncate', !e.actif && 'text-gray-400')}>{e.nom} {e.prenom}</p>
                <p className="text-xs text-gray-500 truncate">{e.postes.join(', ') || '—'}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs text-gray-500">{e.nbDocuments} doc.</p>
                {e.manquants.length > 0
                  ? <p className="text-[11px] font-medium text-orange-600">{e.manquants.length} manquant{e.manquants.length > 1 ? 's' : ''}</p>
                  : <p className="text-[11px] font-medium text-green-600">Complet</p>}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* ── Dossier de l'employé ── */}
      {selection ? (
        <DossierEmploye key={selection.id} employe={selection} canManage={canManage} />
      ) : (
        <div className="rounded-xl border border-dashed bg-white p-10 text-center text-gray-500 flex flex-col items-center justify-center gap-2">
          <FolderOpen className="h-10 w-10 text-gray-300" />
          <p className="font-medium">Choisissez un employé pour ouvrir son dossier</p>
          <p className="text-sm">Contrat, fiche de poste, attestations, EPI, discipline, documents de départ… tout au même endroit.</p>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function DossierEmploye({ employe, canManage }: { employe: ResumeDossierEmploye; canManage: boolean }) {
  const qc = useQueryClient();
  const [ajout, setAjout] = useState<{ type?: string } | null>(null);
  const [edition, setEdition] = useState<DocumentEmploye | null>(null);
  const [aSupprimer, setASupprimer] = useState<DocumentEmploye | null>(null);
  const [vue, setVue] = useState<'rubriques' | 'tous'>('rubriques');

  const { data: documents = [], isLoading } = useQuery({
    queryKey: ['employe-documents', employe.id],
    queryFn: () => dossiersApi.list(employe.id),
  });

  const rafraichir = () => {
    qc.invalidateQueries({ queryKey: ['employe-documents', employe.id] });
    qc.invalidateQueries({ queryKey: ['dossiers-resume'] });
  };

  const suppression = useMutation({
    mutationFn: (id: string) => dossiersApi.remove(id),
    onSuccess: () => { toast.success('Document supprimé'); setASupprimer(null); rafraichir(); },
    onError: () => toast.error('Suppression impossible'),
  });

  const parType = useMemo(() => {
    const m = new Map<string, DocumentEmploye[]>();
    for (const d of documents) m.set(d.type, [...(m.get(d.type) ?? []), d]);
    return m;
  }, [documents]);

  const ligneDocument = (d: DocumentEmploye, avecType = false) => {
    const exp = etatExpiration(d.dateExpiration);
    const image = (d.mimeType ?? '').startsWith('image/');
    return (
      <div key={d.id} className="flex items-center gap-3 rounded-lg border bg-white px-3 py-2">
        {image ? <ImageIcon className="h-4 w-4 text-purple-500 shrink-0" /> : <FileText className="h-4 w-4 text-blue-500 shrink-0" />}
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => ouvrir(d)} className="text-sm font-medium text-left hover:underline truncate block max-w-full">
            {d.titre}
          </button>
          <p className="text-xs text-gray-500 truncate">
            {avecType && <span className="text-gray-700">{labelType(d.type)} · </span>}
            {d.dateDocument ? `Du ${formatDate(d.dateDocument)}` : `Ajouté le ${formatDate(d.createdAt)}`}
            {d.uploadedBy ? ` · par ${d.uploadedBy.prenom} ${d.uploadedBy.nom}` : ''}
            {d.size ? ` · ${taille(d.size)}` : ''}
          </p>
          {d.commentaire && <p className="text-xs text-gray-600 mt-0.5 line-clamp-2">{d.commentaire}</p>}
        </div>
        {d.dateExpiration && (
          <span className={cn('text-[11px] rounded-full px-2 py-0.5 shrink-0',
            exp === 'expire' ? 'bg-red-100 text-red-700' : exp === 'bientot' ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-600')}>
            {exp === 'expire' ? 'Expiré le ' : "Valable jusqu'au "}{formatDate(d.dateExpiration)}
          </span>
        )}
        <div className="flex shrink-0">
          <Button variant="ghost" size="icon" className="h-8 w-8" title="Voir" onClick={() => ouvrir(d)}><Eye className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" title="Télécharger" onClick={() => ouvrir(d, true)}><Download className="h-4 w-4" /></Button>
          {canManage && (
            <>
              <Button variant="ghost" size="icon" className="h-8 w-8" title="Modifier les informations" onClick={() => setEdition(d)}><Pencil className="h-4 w-4" /></Button>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500" title="Supprimer" onClick={() => setASupprimer(d)}><Trash2 className="h-4 w-4" /></Button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div id="dossier-employe" className="space-y-4 min-w-0 scroll-mt-16">
      {/* En-tête */}
      <div className="rounded-xl border bg-white p-4 shadow-sm flex flex-wrap items-center gap-4">
        <div className="h-12 w-12 rounded-full bg-green-100 text-green-700 flex items-center justify-center">
          <UserRound className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{employe.nom} {employe.prenom}</h2>
          <p className="text-sm text-gray-500">
            {employe.postes.join(', ') || 'Aucun poste'}
            {employe.dateEntree ? ` · Entré(e) le ${formatDate(employe.dateEntree)}` : ''}
            {!employe.actif ? ' · Compte désactivé' : ''}
          </p>
        </div>
        {canManage && (
          <Button onClick={() => setAjout({})} className="bg-green-600 hover:bg-green-700">
            <Upload className="h-4 w-4 mr-1.5" /> Ajouter un document
          </Button>
        )}
      </div>

      {/* Pièces essentielles */}
      <div className={cn('rounded-xl border p-3 flex flex-wrap items-center gap-2 text-sm',
        employe.manquants.length ? 'bg-orange-50 border-orange-200' : 'bg-green-50 border-green-200')}>
        {employe.manquants.length ? (
          <>
            <AlertTriangle className="h-4 w-4 text-orange-500" />
            <span className="font-medium text-orange-800">Pièces essentielles manquantes :</span>
            {employe.manquants.map((m) => {
              const code = TYPES_DOCUMENT_EMPLOYE.find((t) => t.label === m)?.code;
              return canManage && code ? (
                <button key={m} type="button" onClick={() => setAjout({ type: code })}
                  className="rounded-full border border-orange-300 bg-white px-2.5 py-0.5 text-orange-700 hover:bg-orange-100">
                  + {m}
                </button>
              ) : <span key={m} className="rounded-full bg-white px-2.5 py-0.5 text-orange-700">{m}</span>;
            })}
          </>
        ) : (
          <><CheckCircle2 className="h-4 w-4 text-green-600" /><span className="text-green-800">Contrat, fiche de poste et fiche des EPI présents.</span></>
        )}
        {employe.expires > 0 && (
          <span className="ml-auto rounded-full bg-red-100 px-2.5 py-0.5 text-red-700">
            {employe.expires} document{employe.expires > 1 ? 's' : ''} expiré{employe.expires > 1 ? 's' : ''}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1 text-xs">
        <button type="button" onClick={() => setVue('rubriques')}
          className={cn('rounded-full px-3 py-1 border', vue === 'rubriques' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600')}>
          Par rubrique
        </button>
        <button type="button" onClick={() => setVue('tous')}
          className={cn('rounded-full px-3 py-1 border', vue === 'tous' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600')}>
          Tous les documents ({documents.length})
        </button>
      </div>

      {isLoading && <p className="text-sm text-gray-400">Chargement…</p>}

      {!isLoading && vue === 'tous' && (
        <div className="space-y-2">
          {documents.length === 0 && <p className="text-sm text-gray-400">Aucun document dans ce dossier.</p>}
          {documents.map((d) => ligneDocument(d, true))}
        </div>
      )}

      {!isLoading && vue === 'rubriques' && (
        <div className="grid gap-3 xl:grid-cols-2">
          {CATEGORIES_DOCUMENT_EMPLOYE.map((cat) => {
            const types = TYPES_DOCUMENT_EMPLOYE.filter((t) => t.categorie === cat.code);
            const nb = types.reduce((n, t) => n + (parType.get(t.code)?.length ?? 0), 0);
            if (cat.code === 'AUTRE' && nb === 0 && !canManage) return null;
            return (
              <div key={cat.code} className="rounded-xl border bg-gray-50/60 p-3">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-gray-800">{cat.label}</h3>
                  <span className="text-xs text-gray-500">{nb ? `${nb} document${nb > 1 ? 's' : ''}` : 'Vide'}</span>
                </div>
                <div className="space-y-2">
                  {types.map((t) => {
                    const docs = parType.get(t.code) ?? [];
                    return (
                      <div key={t.code}>
                        <div className="flex items-center gap-2">
                          <p className={cn('text-xs font-medium', docs.length ? 'text-gray-700' : 'text-gray-400')}>
                            {t.label}
                            {estEssentiel(t.code) && <span className="ml-1 text-orange-500" title="Pièce essentielle">*</span>}
                            {docs.length > 1 && <span className="ml-1 text-gray-400">({docs.length})</span>}
                          </p>
                          {canManage && (
                            <button type="button" onClick={() => setAjout({ type: t.code })}
                              className="ml-auto text-[11px] text-green-700 hover:underline flex items-center gap-0.5">
                              <Plus className="h-3 w-3" /> Ajouter
                            </button>
                          )}
                        </div>
                        {docs.length > 0 && <div className="mt-1 space-y-1.5">{docs.map((d) => ligneDocument(d))}</div>}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {ajout && (
        <AjoutDocumentDialog
          employe={employe}
          typeInitial={ajout.type}
          onClose={() => setAjout(null)}
          onDone={() => { setAjout(null); rafraichir(); }}
        />
      )}
      {edition && (
        <EditionDocumentDialog doc={edition} onClose={() => setEdition(null)} onDone={() => { setEdition(null); rafraichir(); }} />
      )}

      <Dialog open={!!aSupprimer} onOpenChange={(o) => !o && setASupprimer(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Supprimer ce document ?</DialogTitle>
            <DialogDescription>
              « {aSupprimer?.titre} » sera retiré du dossier de {employe.prenom} {employe.nom} et le fichier effacé du serveur.
              Cette action est définitive.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setASupprimer(null)}>Annuler</Button>
            <Button variant="destructive" disabled={suppression.isPending} onClick={() => aSupprimer && suppression.mutate(aSupprimer.id)}>
              Supprimer définitivement
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function ChoixType({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger><SelectValue placeholder="Choisir le type de document" /></SelectTrigger>
      <SelectContent className="max-h-80">
        {CATEGORIES_DOCUMENT_EMPLOYE.map((cat) => (
          <SelectGroup key={cat.code}>
            <SelectLabel className="text-xs text-gray-500">{cat.label}</SelectLabel>
            {TYPES_DOCUMENT_EMPLOYE.filter((t) => t.categorie === cat.code).map((t) => (
              <SelectItem key={t.code} value={t.code}>{t.label}</SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

function AjoutDocumentDialog({
  employe, typeInitial, onClose, onDone,
}: { employe: ResumeDossierEmploye; typeInitial?: string; onClose: () => void; onDone: () => void }) {
  const [type, setType] = useState(typeInitial ?? '');
  const [titre, setTitre] = useState('');
  const [dateDocument, setDateDocument] = useState('');
  const [dateExpiration, setDateExpiration] = useState('');
  const [commentaire, setCommentaire] = useState('');
  const [fichiers, setFichiers] = useState<File[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const [survol, setSurvol] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const ajouterFichiers = (liste: FileList | null) => {
    if (!liste) return;
    const trop = Array.from(liste).filter((f) => f.size > 20 * 1024 * 1024);
    if (trop.length) toast.error(`Fichier trop lourd (20 Mo maximum) : ${trop.map((f) => f.name).join(', ')}`);
    setFichiers((l) => [...l, ...Array.from(liste).filter((f) => f.size <= 20 * 1024 * 1024)]);
  };

  const envoyer = async () => {
    if (!type) { toast.error('Choisissez le type de document'); return; }
    if (!fichiers.length) { toast.error('Ajoutez au moins un fichier'); return; }
    setEnvoi(true);
    let ok = 0;
    for (const [i, f] of fichiers.entries()) {
      try {
        await dossiersApi.upload(employe.id, {
          fichier: f,
          type,
          // Plusieurs fichiers sans titre saisi : chacun prend le nom de son fichier
          titre: titre.trim()
            ? titre.trim() + (fichiers.length > 1 ? ` (${i + 1})` : '')
            : fichiers.length > 1 ? f.name.replace(/\.[^.]+$/, '') : labelType(type),
          dateDocument: dateDocument || undefined,
          dateExpiration: dateExpiration || undefined,
          commentaire: commentaire || undefined,
        });
        ok++;
      } catch (e: any) {
        toast.error(`${f.name} : ${e?.response?.data?.error || e?.response?.data?.message || "échec de l'envoi"}`);
      }
    }
    setEnvoi(false);
    if (ok) {
      toast.success(ok > 1 ? `${ok} documents ajoutés au dossier` : 'Document ajouté au dossier');
      onDone();
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Ajouter un document</DialogTitle>
          <DialogDescription>Dossier de {employe.prenom} {employe.nom}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Type de document *</Label>
            <ChoixType value={type} onChange={setType} />
          </div>
          <div className="space-y-1">
            <Label>Titre</Label>
            <Input value={titre} onChange={(e) => setTitre(e.target.value)} placeholder={type ? labelType(type) : 'Par défaut : le type du document'} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Date du document</Label>
              <Input type="date" value={dateDocument} onChange={(e) => setDateDocument(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Valable jusqu'au <span className="text-gray-400 font-normal">(facultatif)</span></Label>
              <Input type="date" value={dateExpiration} onChange={(e) => setDateExpiration(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Commentaire</Label>
            <Textarea rows={2} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} placeholder="Ex : formation SST, avertissement pour retard répété…" />
          </div>

          <div
            onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
            onDragLeave={() => setSurvol(false)}
            onDrop={(e) => { e.preventDefault(); setSurvol(false); ajouterFichiers(e.dataTransfer.files); }}
            onClick={() => input.current?.click()}
            className={cn('cursor-pointer rounded-lg border-2 border-dashed p-4 text-center text-sm transition-colors',
              survol ? 'border-green-500 bg-green-50' : 'border-gray-300 hover:border-green-400')}
          >
            <Upload className="h-6 w-6 mx-auto text-gray-400 mb-1" />
            <p className="font-medium">Glissez le fichier ici ou cliquez pour le choisir</p>
            <p className="text-xs text-gray-500">PDF, photo (JPG, PNG), Word ou Excel — 20 Mo maximum. Plusieurs fichiers possibles.</p>
            <input ref={input} type="file" multiple className="hidden"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx"
              onChange={(e) => { ajouterFichiers(e.target.files); e.target.value = ''; }} />
          </div>
          {fichiers.length > 0 && (
            <div className="space-y-1">
              {fichiers.map((f, i) => (
                <div key={i} className="flex items-center gap-2 rounded-md bg-gray-50 px-2 py-1 text-sm">
                  <FileText className="h-4 w-4 text-blue-500 shrink-0" />
                  <span className="truncate flex-1">{f.name}</span>
                  <span className="text-xs text-gray-500">{taille(f.size)}</span>
                  <button type="button" onClick={() => setFichiers((l) => l.filter((_, j) => j !== i))} className="text-gray-400 hover:text-red-500">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={envoyer} disabled={envoi} className="bg-green-600 hover:bg-green-700">
            {envoi ? 'Envoi…' : fichiers.length > 1 ? `Ajouter les ${fichiers.length} fichiers` : 'Ajouter au dossier'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditionDocumentDialog({ doc, onClose, onDone }: { doc: DocumentEmploye; onClose: () => void; onDone: () => void }) {
  const [type, setType] = useState(doc.type);
  const [titre, setTitre] = useState(doc.titre);
  const [dateDocument, setDateDocument] = useState(doc.dateDocument?.slice(0, 10) ?? '');
  const [dateExpiration, setDateExpiration] = useState(doc.dateExpiration?.slice(0, 10) ?? '');
  const [commentaire, setCommentaire] = useState(doc.commentaire ?? '');
  const maj = useMutation({
    mutationFn: () => dossiersApi.update(doc.id, {
      type, titre, dateDocument: dateDocument || null, dateExpiration: dateExpiration || null, commentaire: commentaire || null,
    }),
    onSuccess: () => { toast.success('Document modifié'); onDone(); },
    onError: () => toast.error('Modification impossible'),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Modifier le document</DialogTitle>
          <DialogDescription>{doc.filename}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><Label>Type de document</Label><ChoixType value={type} onChange={setType} /></div>
          <div className="space-y-1"><Label>Titre</Label><Input value={titre} onChange={(e) => setTitre(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label>Date du document</Label><Input type="date" value={dateDocument} onChange={(e) => setDateDocument(e.target.value)} /></div>
            <div className="space-y-1"><Label>Valable jusqu'au</Label><Input type="date" value={dateExpiration} onChange={(e) => setDateExpiration(e.target.value)} /></div>
          </div>
          <div className="space-y-1"><Label>Commentaire</Label><Textarea rows={2} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={() => maj.mutate()} disabled={maj.isPending}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
