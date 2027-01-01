import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, MoreVertical, Building2, Hash, Users, Briefcase, Wrench, Save, Upload, FlaskConical, Pencil, Trash2, Mail, CheckCircle, XCircle, Loader2, Eye, EyeOff, Bug, ArrowUp, ArrowDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import api, { zoningApi, prestationsApi, usersApi, employesApi, postesApi, settingsApi, rhApi, produitsServicesApi, emailApi } from '@/services/api';
import { useAuthStore } from '@/store/auth.store';
import type { Prestation, User, Role, Employe, Poste, CompanySettings, UpdateCompanySettingsInput, ProduitService, EmailProfile, EmailProfileType, DeviceTypeConfig, DeviceTypeMode } from '@/types';
import { DEVICE_TYPE_MODE_LABELS } from '@/lib/deviceTypes';
import { DeletionUsages } from '@/components/DeletionUsages';
import { ReglagesAnalyseTendances } from '@/components/parametres/ReglagesAnalyseTendances';

// ── Profils SMTP / Email ──────────────────────────────────────

const EMAIL_PROFILE_LABELS: Record<EmailProfileType, string> = {
  DEVIS: 'Devis',
  FACTURATION: 'Facturation',
  RAPPORT: 'Rapports',
  INTERVENTION: 'Interventions',
  COMMANDE_FOURNISSEUR: 'Commandes fournisseur',
};

const EMAIL_PROFILE_ADDRESSES: Record<EmailProfileType, string> = {
  DEVIS: 'commercial@',
  FACTURATION: 'finance@',
  RAPPORT: 'rapports@',
  INTERVENTION: 'prestations@',
  COMMANDE_FOURNISSEUR: 'achats@',
};

const PROFILE_TYPES: EmailProfileType[] = ['DEVIS', 'FACTURATION', 'RAPPORT', 'INTERVENTION', 'COMMANDE_FOURNISSEUR'];

const EMPTY_FORM = { nom: '', emailFrom: '', nomFrom: '', smtpHost: '', smtpPort: '587', smtpSecure: false, smtpUser: '', smtpPass: '', imapHost: '', imapPort: '993', imapSecure: true };

function EmailProfilesTab() {
  const qc = useQueryClient();
  const [editingType, setEditingType] = useState<EmailProfileType | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [showPass, setShowPass] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  const { data: profiles = [], isLoading } = useQuery<EmailProfile[]>({
    queryKey: ['email-profiles'],
    queryFn: () => emailApi.listProfiles(),
  });

  const profileByType = (type: EmailProfileType) => profiles.find((p) => p.type === type);

  const saveMutation = useMutation({
    mutationFn: (payload: any) => emailApi.upsertProfile(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['email-profiles'] });
      toast.success('Profil email enregistré');
      setEditingType(null);
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Erreur lors de la sauvegarde'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => emailApi.deleteProfile(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['email-profiles'] });
      toast.success('Profil supprimé');
    },
    onError: (err: any) => toast.error(err.response?.data?.error || 'Erreur'),
  });

  const handleEdit = (type: EmailProfileType) => {
    const existing = profileByType(type);
    setForm(existing
      ? { nom: existing.nom, emailFrom: existing.emailFrom, nomFrom: existing.nomFrom || '', smtpHost: existing.smtpHost, smtpPort: String(existing.smtpPort), smtpSecure: existing.smtpSecure, smtpUser: existing.smtpUser, smtpPass: '', imapHost: (existing as any).imapHost || '', imapPort: String((existing as any).imapPort || 993), imapSecure: (existing as any).imapSecure ?? true }
      : { ...EMPTY_FORM, nom: EMAIL_PROFILE_LABELS[type], emailFrom: EMAIL_PROFILE_ADDRESSES[type] }
    );
    setShowPass(false);
    setEditingType(type);
  };

  const handleSave = () => {
    if (!form.smtpHost || !form.emailFrom || !form.smtpUser || !form.smtpPass) {
      toast.error('Remplissez tous les champs requis (*)');
      return;
    }
    saveMutation.mutate({ type: editingType, ...form, smtpPort: Number(form.smtpPort), imapPort: Number((form as any).imapPort || 993) });
  };

  const handleTest = async (id: string) => {
    setTestingId(id);
    try {
      const res = await emailApi.testProfile(id);
      const lines: string[] = [];
      lines.push(res.smtpOk ? '✓ SMTP OK' : `✗ SMTP : ${res.smtpError}`);
      if (res.imapOk !== null && res.imapOk !== undefined) {
        lines.push(res.imapOk ? '✓ IMAP OK' : `✗ IMAP : ${res.imapError}`);
      }
      const allOk = res.smtpOk && (res.imapOk === null || res.imapOk === undefined || res.imapOk === true);
      if (allOk) {
        toast.success(lines.join('\n'));
      } else {
        toast.error(lines.join('\n'));
      }
    } catch (err: any) {
      const data = err.response?.data;
      if (data?.smtpError || data?.imapError) {
        const lines: string[] = [];
        if (data.smtpOk !== undefined) lines.push(data.smtpOk ? '✓ SMTP OK' : `✗ SMTP : ${data.smtpError}`);
        if (data.imapOk !== null && data.imapOk !== undefined) {
          lines.push(data.imapOk ? '✓ IMAP OK' : `✗ IMAP : ${data.imapError}`);
        }
        toast.error(lines.join('\n'));
      } else {
        toast.error(data?.error || 'Connexion échouée');
      }
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Mail className="h-5 w-5 text-blue-600" />
          Profils email sortants
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Configurez un compte SMTP par type de communication. Ces profils seront utilisés pour l'envoi des emails depuis la plateforme.
        </p>
      </div>

      <div className="grid gap-4">
        {PROFILE_TYPES.map((type) => {
          const profile = profileByType(type);
          return (
            <Card key={type} className="border">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${profile?.actif ? 'bg-blue-50' : 'bg-gray-100'}`}>
                      <Mail className={`h-4 w-4 ${profile?.actif ? 'text-blue-600' : 'text-gray-400'}`} />
                    </div>
                    <div>
                      <p className="font-medium text-sm">{EMAIL_PROFILE_LABELS[type]}</p>
                      <p className="text-xs text-muted-foreground">
                        {profile ? profile.emailFrom : <span className="text-orange-500">Non configuré</span>}
                      </p>
                      {profile && (profile as any).imapHost && (
                        <p className="text-xs text-blue-500">IMAP : {(profile as any).imapHost}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {profile && (
                      <>
                        {profile.actif
                          ? <span className="flex items-center gap-1 text-xs text-green-600"><CheckCircle className="h-3.5 w-3.5" />Actif</span>
                          : <span className="flex items-center gap-1 text-xs text-gray-400"><XCircle className="h-3.5 w-3.5" />Inactif</span>
                        }
                        <Button
                          size="sm" variant="outline"
                          onClick={() => handleTest(profile.id)}
                          disabled={testingId === profile.id}
                        >
                          {testingId === profile.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Tester'}
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => handleEdit(type)}>
                          <Pencil className="h-3.5 w-3.5 mr-1" />Modifier
                        </Button>
                        <Button size="sm" variant="ghost" className="text-red-500"
                          onClick={() => deleteMutation.mutate(profile.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                    {!profile && (
                      <Button size="sm" onClick={() => handleEdit(type)}>
                        <Plus className="h-3.5 w-3.5 mr-1" />Configurer
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Dialog édition profil */}
      <Dialog open={!!editingType} onOpenChange={(v) => !v && setEditingType(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5 text-blue-600" />
              {editingType ? `Profil — ${EMAIL_PROFILE_LABELS[editingType]}` : ''}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Nom affiché *</Label>
                <Input placeholder="RHS Commercial" value={form.nom} onChange={(e) => setForm({ ...form, nom: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Email expéditeur *</Label>
                <Input type="email" placeholder="commercial@rhs.dz" value={form.emailFrom} onChange={(e) => setForm({ ...form, emailFrom: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Nom affiché dans l'email <span className="text-muted-foreground text-xs">(optionnel)</span></Label>
              <Input placeholder="RHS Controler" value={form.nomFrom} onChange={(e) => setForm({ ...form, nomFrom: e.target.value })} />
            </div>
            <div className="border-t pt-3 space-y-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Configuration SMTP</p>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2 space-y-1.5">
                  <Label>Serveur SMTP *</Label>
                  <Input placeholder="smtp.gmail.com" value={form.smtpHost} onChange={(e) => setForm({ ...form, smtpHost: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Port *</Label>
                  <Input type="number" placeholder="587" value={form.smtpPort} onChange={(e) => setForm({ ...form, smtpPort: e.target.value })} />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="smtpSecure" checked={form.smtpSecure}
                  onChange={(e) => setForm({ ...form, smtpSecure: e.target.checked })} className="h-4 w-4" />
                <label htmlFor="smtpSecure" className="text-sm">Connexion SSL/TLS (port 465)</label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Login SMTP *</Label>
                  <Input placeholder="utilisateur@smtp" value={form.smtpUser} onChange={(e) => setForm({ ...form, smtpUser: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Mot de passe *</Label>
                  <div className="relative">
                    <Input
                      type={showPass ? 'text' : 'password'}
                      placeholder="••••••••"
                      value={form.smtpPass}
                      onChange={(e) => setForm({ ...form, smtpPass: e.target.value })}
                    />
                    <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      onClick={() => setShowPass(!showPass)}>
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div className="border-t pt-3 space-y-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Configuration IMAP <span className="font-normal normal-case text-gray-400">(réception emails)</span></p>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2 space-y-1.5">
                  <Label>Serveur IMAP</Label>
                  <Input placeholder="mail.rhs.dz" value={(form as any).imapHost || ''} onChange={(e) => setForm({ ...form, imapHost: e.target.value } as any)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Port</Label>
                  <Input type="number" placeholder="993" value={(form as any).imapPort || '993'} onChange={(e) => setForm({ ...form, imapPort: e.target.value } as any)} />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="imapSecure" checked={(form as any).imapSecure ?? true}
                  onChange={(e) => setForm({ ...form, imapSecure: e.target.checked } as any)} className="h-4 w-4" />
                <label htmlFor="imapSecure" className="text-sm">Connexion SSL/TLS (recommandé, port 993)</label>
              </div>
              <p className="text-xs text-muted-foreground">Les identifiants IMAP sont les mêmes que SMTP. Laisser le serveur vide pour désactiver la réception.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingType(null)}>Annuler</Button>
            <Button onClick={handleSave} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
              Enregistrer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ProduitsTerrain() {
  const qc = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<{ id: string; nom: string; unite: string; stockMinimum: number } | null>(null);
  const [form, setForm] = useState({ nom: '', unite: '', stockMinimum: '0' });
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; nom: string } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['produits-terrain'],
    queryFn: () => produitsServicesApi.list({ nature: 'CONSOMMABLE' as any, limit: 200 }),
  });
  const produits = data?.produits ?? [];

  const openCreate = () => {
    setEditing(null);
    setForm({ nom: '', unite: '', stockMinimum: '0' });
    setDialogOpen(true);
  };

  const openEdit = (p: { id: string; nom: string; unite: string; stockMinimum: number }) => {
    setEditing(p);
    setForm({ nom: p.nom, unite: p.unite, stockMinimum: String(p.stockMinimum) });
    setDialogOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!form.nom.trim() || !form.unite.trim()) throw new Error('Champs requis');
      const minimum = parseFloat(form.stockMinimum) || 0;
      if (editing) {
        return produitsServicesApi.update(editing.id, { nom: form.nom.trim(), unite: form.unite.trim(), stockMinimum: minimum });
      } else {
        return produitsServicesApi.create({
          nom: form.nom.trim(),
          reference: form.nom.trim().toLowerCase().replace(/\s+/g, '-').slice(0, 30),
          unite: form.unite.trim(),
          type: 'PRODUIT' as any,
          nature: 'CONSOMMABLE' as any,
          aStock: true,
          quantite: 0,
          stockMinimum: minimum,
          lotSuivi: false,
          dlcSuivi: false,
        } as any);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['produits-terrain'] });
      qc.invalidateQueries({ queryKey: ['produits-services'] });
      setDialogOpen(false);
      toast.success(editing ? 'Produit mis à jour' : 'Produit ajouté');
    },
    onError: (err: any) => toast.error(err?.message || 'Erreur'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => produitsServicesApi.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['produits-terrain'] });
      qc.invalidateQueries({ queryKey: ['produits-services'] });
      setDeleteTarget(null);
      toast.success('Produit supprimé');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erreur'),
  });

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FlaskConical className="h-5 w-5 text-green-600" />
                Produits terrain
              </CardTitle>
              <CardDescription>Produits consommables utilisés lors des opérations</CardDescription>
            </div>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4 mr-1" /> Ajouter
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-sm text-gray-500">Chargement…</div>
          ) : produits.length === 0 ? (
            <div className="text-sm text-gray-400 text-center py-6">Aucun produit terrain. Cliquez sur Ajouter.</div>
          ) : (
            <div className="divide-y">
              {produits.map((p: ProduitService) => {
                const stockBas = p.aStock && p.quantite <= p.stockMinimum;
                return (
                  <div key={p.id} className="flex items-center justify-between py-2.5 gap-3">
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-medium text-gray-800">{p.nom}</span>
                      <span className="ml-2 text-xs text-gray-500">({p.unite})</span>
                    </div>
                    {p.aStock && (
                      <div className="text-right shrink-0">
                        <span className={`text-sm font-semibold ${stockBas ? 'text-red-600' : 'text-gray-700'}`}>
                          {p.quantite} {p.unite}
                        </span>
                        {stockBas && (
                          <div className="text-xs text-red-500 leading-none mt-0.5">Stock bas</div>
                        )}
                      </div>
                    )}
                    <div className="flex items-center gap-1 shrink-0">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit({ id: p.id, nom: p.nom, unite: p.unite, stockMinimum: p.stockMinimum })}>
                        <Pencil className="h-3.5 w-3.5 text-gray-500" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setDeleteTarget({ id: p.id, nom: p.nom })}>
                        <Trash2 className="h-3.5 w-3.5 text-red-400" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Modifier le produit' : 'Nouveau produit terrain'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label htmlFor="pt-nom">Nom *</Label>
              <Input
                id="pt-nom"
                value={form.nom}
                onChange={(e) => setForm((f) => ({ ...f, nom: e.target.value }))}
                placeholder="ex: Brodifacoum 50 ppm"
              />
            </div>
            <div>
              <Label htmlFor="pt-unite">Unité *</Label>
              <Input
                id="pt-unite"
                value={form.unite}
                onChange={(e) => setForm((f) => ({ ...f, unite: e.target.value }))}
                placeholder="ex: kg, L, g"
              />
            </div>
            <div>
              <Label htmlFor="pt-stock-min">Seuil d'alerte stock</Label>
              <Input
                id="pt-stock-min"
                type="number"
                min="0"
                step="0.1"
                value={form.stockMinimum}
                onChange={(e) => setForm((f) => ({ ...f, stockMinimum: e.target.value }))}
                placeholder="0"
              />
              <p className="text-xs text-gray-400 mt-1">Affiche une alerte si le stock passe en dessous de ce seuil</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Annuler</Button>
            <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !form.nom.trim() || !form.unite.trim()}>
              {saveMutation.isPending ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer le produit ?</AlertDialogTitle>
            <AlertDialogDescription>
              « {deleteTarget?.nom} » sera supprimé. Les interventions existantes ne sont pas affectées.
            </AlertDialogDescription>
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
    </>
  );
}

// ── Types de dispositifs du zoning ────────────────────────────

const EMPTY_DEVICE_TYPE_FORM = { label: '', code: '', abreviation: '', emoji: '', color: '#2563eb', mode: 'APPATAGE' as DeviceTypeMode, inclureTendances: true, numerote: true, designationExcel: '' };

function DispositifsZoning() {
  const qc = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<DeviceTypeConfig | null>(null);
  const [form, setForm] = useState(EMPTY_DEVICE_TYPE_FORM);
  const [deleteTarget, setDeleteTarget] = useState<DeviceTypeConfig | null>(null);

  const { data: types = [], isLoading } = useQuery<DeviceTypeConfig[]>({
    queryKey: ['device-types', 'all'],
    queryFn: () => zoningApi.listDeviceTypes(true),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['device-types'] });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_DEVICE_TYPE_FORM);
    setDialogOpen(true);
  };

  const openEdit = (t: DeviceTypeConfig) => {
    setEditing(t);
    setForm({ label: t.label, code: t.code, abreviation: t.abreviation, emoji: t.emoji ?? '', color: t.color, mode: t.mode, inclureTendances: t.inclureTendances, numerote: t.numerote !== false, designationExcel: t.designationExcel ?? '' });
    setDialogOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = { label: form.label.trim(), abreviation: form.abreviation.trim(), emoji: form.emoji.trim(), color: form.color, mode: form.mode, inclureTendances: form.inclureTendances, numerote: form.numerote, designationExcel: form.designationExcel.trim() || null };
      return editing
        ? zoningApi.updateDeviceType(editing.id, payload)
        : zoningApi.createDeviceType({ ...payload, code: form.code.trim() || undefined });
    },
    onSuccess: () => {
      invalidate();
      setDialogOpen(false);
      toast.success(editing ? 'Type de dispositif mis à jour' : 'Type de dispositif ajouté');
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erreur'),
  });

  const patchMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<DeviceTypeConfig> }) => zoningApi.updateDeviceType(id, data),
    onSuccess: invalidate,
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erreur'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => zoningApi.deleteDeviceType(id),
    onSuccess: () => {
      invalidate();
      setDeleteTarget(null);
      toast.success('Type de dispositif supprimé');
    },
    onError: (err: any) => {
      setDeleteTarget(null);
      toast.error(err?.response?.data?.error || 'Erreur');
    },
  });

  // Échange l'ordre avec le voisin (les ordres sont renumérotés pour éviter les doublons)
  const move = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= types.length) return;
    const reordered = [...types];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    try {
      await Promise.all(
        reordered.map((t, i) => (t.ordre !== i + 1 ? zoningApi.updateDeviceType(t.id, { ordre: i + 1 }) : null))
      );
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Erreur');
    }
    invalidate();
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Bug className="h-5 w-5 text-orange-600" />
                Dispositifs du zoning
              </CardTitle>
              <CardDescription>Types de dispositifs proposés lors de la création du zoning d'un site et sur les fiches terrain</CardDescription>
            </div>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4 mr-1" /> Ajouter
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-sm text-gray-500">Chargement…</div>
          ) : types.length === 0 ? (
            <div className="text-sm text-gray-400 text-center py-6">Aucun type de dispositif. Cliquez sur Ajouter.</div>
          ) : (
            <div className="divide-y">
              {types.map((t, i) => (
                <div key={t.id} className={`flex items-center gap-3 py-2.5 ${t.actif ? '' : 'opacity-50'}`}>
                  <div
                    className="w-10 h-10 rounded-xl flex flex-col items-center justify-center shrink-0 text-white"
                    style={{ backgroundColor: t.color }}
                  >
                    {t.emoji && <span className="text-sm leading-none">{t.emoji}</span>}
                    <span className="text-[10px] font-bold leading-tight">{t.abreviation}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-gray-800 truncate">{t.label}</span>
                      {!t.actif && <Badge variant="outline" className="text-xs">Inactif</Badge>}
                      {!t.inclureTendances && <Badge variant="outline" className="text-xs">Hors tendances</Badge>}
                      {t.numerote === false && <Badge variant="outline" className="text-xs">Sans numéro</Badge>}
                      {t.designationExcel && <Badge variant="outline" className="text-xs">Excel : {t.designationExcel}</Badge>}
                    </div>
                    <div className="text-xs text-gray-500 truncate">
                      <span className="font-mono">{t.code}</span> · {DEVICE_TYPE_MODE_LABELS[t.mode]} · {t.devicesCount ?? 0} dispositif{(t.devicesCount ?? 0) > 1 ? 's' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="icon" className="h-7 w-7" disabled={i === 0} onClick={() => move(i, -1)}>
                      <ArrowUp className="h-3.5 w-3.5 text-gray-500" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7" disabled={i === types.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDown className="h-3.5 w-3.5 text-gray-500" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => patchMutation.mutate({ id: t.id, data: { actif: !t.actif } })}
                    >
                      {t.actif ? 'Désactiver' : 'Activer'}
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(t)}>
                      <Pencil className="h-3.5 w-3.5 text-gray-500" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      disabled={(t.devicesCount ?? 0) > 0}
                      title={(t.devicesCount ?? 0) > 0 ? 'Utilisé par des dispositifs : désactivez-le plutôt' : undefined}
                      onClick={() => setDeleteTarget(t)}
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

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Modifier le type de dispositif' : 'Nouveau type de dispositif'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label htmlFor="dt-label">Libellé *</Label>
              <Input
                id="dt-label"
                value={form.label}
                onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
                placeholder="ex: Piège à phéromones"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="dt-abrev">Abréviation *</Label>
                <Input
                  id="dt-abrev"
                  maxLength={4}
                  value={form.abreviation}
                  onChange={(e) => setForm((f) => ({ ...f, abreviation: e.target.value.toUpperCase() }))}
                  placeholder="ex: PH"
                />
              </div>
              <div>
                <Label htmlFor="dt-emoji">Emoji</Label>
                <Input
                  id="dt-emoji"
                  value={form.emoji}
                  onChange={(e) => setForm((f) => ({ ...f, emoji: e.target.value }))}
                  placeholder="ex: 🦋"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="dt-color">Couleur</Label>
                <div className="flex items-center gap-2">
                  <input
                    id="dt-color"
                    type="color"
                    value={form.color}
                    onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))}
                    className="h-9 w-12 rounded border cursor-pointer"
                  />
                  <span className="font-mono text-xs text-gray-500">{form.color}</span>
                </div>
              </div>
              <div>
                <Label>Contrôle terrain</Label>
                <Select
                  value={form.mode}
                  onValueChange={(v) =>
                    // À la création, un type Goliath est proposé hors tendances par défaut
                    setForm((f) => ({ ...f, mode: v as DeviceTypeMode, ...(editing ? {} : { inclureTendances: v !== 'GOLIATH', numerote: v !== 'GOLIATH' }) }))
                  }
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.entries(DEVICE_TYPE_MODE_LABELS) as [DeviceTypeMode, string][]).map(([k, label]) => (
                      <SelectItem key={k} value={k}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Checkbox
                id="dt-tendances"
                checked={form.inclureTendances}
                onCheckedChange={(v) => setForm((f) => ({ ...f, inclureTendances: v === true }))}
              />
              <div>
                <Label htmlFor="dt-tendances" className="cursor-pointer">Compter dans les rapports de tendances</Label>
                <p className="text-xs text-gray-400 mt-0.5">
                  Décoché : le type reste dans le zoning et la fiche terrain, mais n'entre pas dans les statistiques ni les graphes.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Checkbox
                id="dt-numerote"
                checked={form.numerote}
                onCheckedChange={(v) => setForm((f) => ({ ...f, numerote: v === true }))}
              />
              <div>
                <Label htmlFor="dt-numerote" className="cursor-pointer">Dispositifs numérotés</Label>
                <p className="text-xs text-gray-400 mt-0.5">
                  Décoché (ex. Goliath, Tornado) : aucun numéro n'est demandé ni affiché ; le dispositif est repéré par sa zone.
                </p>
              </div>
            </div>
            <div>
              <Label htmlFor="dt-excel">Désignation Excel</Label>
              <Input
                id="dt-excel"
                value={form.designationExcel}
                onChange={(e) => setForm((f) => ({ ...f, designationExcel: e.target.value }))}
                placeholder={form.label || 'ex: Boite'}
              />
              <p className="text-xs text-gray-400 mt-1">Nom écrit dans les rapports Excel (colonne « Type », nom de feuille). Vide : le libellé est utilisé.</p>
            </div>
            <div>
              <Label htmlFor="dt-code">Code {editing ? '' : '(optionnel)'}</Label>
              <Input
                id="dt-code"
                value={form.code}
                disabled={!!editing}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                placeholder="Généré à partir du libellé"
                className="font-mono"
              />
              <p className="text-xs text-gray-400 mt-1">
                {editing ? 'Le code ne peut pas être modifié.' : "Utilisé dans le fichier d'import du zoning. Non modifiable ensuite."}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Annuler</Button>
            <Button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || !form.label.trim() || !form.abreviation.trim()}
            >
              {saveMutation.isPending ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer le type de dispositif ?</AlertDialogTitle>
            <AlertDialogDescription>
              « {deleteTarget?.label} » ne sera plus proposé dans le zoning.
            </AlertDialogDescription>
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
    </>
  );
}

export function ParametresPage() {
  const queryClient = useQueryClient();
  const { canDo, user: currentUser } = useAuthStore();

  const [isCreatePrestationOpen, setIsCreatePrestationOpen] = useState(false);
  const [editingPrestation, setEditingPrestation] = useState<Prestation | null>(null);
  const [pendingPrestation, setPendingPrestation] = useState<{ nom: string; ordre?: number; description?: string } | null>(null);
  const [confirmPrestationCreateOpen, setConfirmPrestationCreateOpen] = useState(false);
  const [deletePrestationTarget, setDeletePrestationTarget] = useState<Prestation | null>(null);
  const [isCreateUserOpen, setIsCreateUserOpen] = useState(false);
  const [viewingUser, setViewingUser] = useState<User | null>(null);
  const [viewingUserEmployeId, setViewingUserEmployeId] = useState<string>('');
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deletingUser, setDeletingUser] = useState<User | null>(null);
  const [newUserRole, setNewUserRole] = useState<Role>('COORDINATEUR');
  const [newUserEmployeId, setNewUserEmployeId] = useState<string>('');
  const [newUserCreateEmploye, setNewUserCreateEmploye] = useState(false);
  const [newUserPosteIds, setNewUserPosteIds] = useState<string[]>([]);
  const [newUserDateEntree, setNewUserDateEntree] = useState<string>('');
  const [editUserRole, setEditUserRole] = useState<Role>('COORDINATEUR');
  const [editUserEmployeId, setEditUserEmployeId] = useState<string>('');
  const [isCreateEmployeOpen, setIsCreateEmployeOpen] = useState(false);
  const [editingEmploye, setEditingEmploye] = useState<Employe | null>(null);
  const [viewingEmploye, setViewingEmploye] = useState<Employe | null>(null);
  const [deleteEmployeTarget, setDeleteEmployeTarget] = useState<Employe | null>(null);
  const [newEmployePosteIds, setNewEmployePosteIds] = useState<string[]>([]);
  const [newEmployeSalaire, setNewEmployeSalaire] = useState<string>('');
  const [newEmployeDateEntree, setNewEmployeDateEntree] = useState<string>('');
  const [editEmployePosteIds, setEditEmployePosteIds] = useState<string[]>([]);
  const [editEmployeSalaire, setEditEmployeSalaire] = useState<string>('');
  const [editEmployeDateEntree, setEditEmployeDateEntree] = useState<string>('');
  const [employeSearch, setEmployeSearch] = useState('');
  const [isCreatePosteOpen, setIsCreatePosteOpen] = useState(false);
  const [editingPoste, setEditingPoste] = useState<Poste | null>(null);
  const [deletePosteTarget, setDeletePosteTarget] = useState<Poste | null>(null);

  // Settings state
  const [settingsForm, setSettingsForm] = useState<UpdateCompanySettingsInput>({});
  const [activeTab, setActiveTab] = useState('entreprise');

  // Conges state
  const [cloturAnnee, setCloturAnnee] = useState(new Date().getFullYear());
  const [cloturAction, setCloturAction] = useState<string | null>(null); // confirmation pending
  const [soldesAnnee, setSoldesAnnee] = useState(new Date().getFullYear());
  // Recap employé
  const [recapEmployeId, setRecapEmployeId] = useState('');
  // Ajustement manuel
  const [ajustEmployeId, setAjustEmployeId] = useState('');
  const [ajustAnnee, setAjustAnnee] = useState(new Date().getFullYear());
  const [ajustJours, setAjustJours] = useState('');
  const [ajustSens, setAjustSens] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [ajustMotif, setAjustMotif] = useState('');

  // Query for settings
  const { data: settings, isLoading: isLoadingSettings } = useQuery({
    queryKey: ['settings'],
    queryFn: settingsApi.getSettings,
    enabled: canDo('manageSettings'),
  });

  // Update settingsForm when settings are loaded
  useEffect(() => {
    if (settings) {
      setSettingsForm({
        nomEntreprise: settings.nomEntreprise,
        formeJuridique: settings.formeJuridique || '',
        adresse: settings.adresse || '',
        codePostal: settings.codePostal || '',
        ville: settings.ville || '',
        villeDocuments: settings.villeDocuments || 'Alger',
        pays: settings.pays || '',
        telephone: settings.telephone || '',
        fax: settings.fax || '',
        email: settings.email || '',
        siteWeb: settings.siteWeb || '',
        rc: settings.rc || '',
        capitalSocial: settings.capitalSocial || '',
        nif: settings.nif || '',
        ai: settings.ai || '',
        nis: settings.nis || '',
        nin: settings.nin || '',
        bp: settings.bp || '',
        compteBancaire: settings.compteBancaire || '',
        rib: settings.rib || '',
        banque: settings.banque || '',
        devisePrincipale: settings.devisePrincipale,
        tauxTVADefaut: settings.tauxTVADefaut,
        prefixDevis: settings.prefixDevis,
        prefixCommande: settings.prefixCommande,
        prefixFacture: settings.prefixFacture,
        prefixAvoir: settings.prefixAvoir,
        prefixCommandeFournisseur: settings.prefixCommandeFournisseur,
        prefixFactureFournisseur: settings.prefixFactureFournisseur,
        prefixCharge: settings.prefixCharge,
        prefixClient: settings.prefixClient,
        prefixFournisseur: settings.prefixFournisseur,
        prefixProspect: settings.prefixProspect,
        prefixProduit: settings.prefixProduit,
        prefixService: settings.prefixService,
        longueurNumero: settings.longueurNumero,
        inclureAnnee: settings.inclureAnnee,
        separateur: settings.separateur,
        // Décalages de numérotation
        offsetDevis: settings.offsetDevis || 0,
        offsetCommande: settings.offsetCommande || 0,
        offsetFacture: settings.offsetFacture || 0,
        offsetAvoir: settings.offsetAvoir || 0,
        offsetCommandeFournisseur: settings.offsetCommandeFournisseur || 0,
        offsetFactureFournisseur: settings.offsetFactureFournisseur || 0,
        offsetCharge: settings.offsetCharge || 0,
        offsetClient: settings.offsetClient || 0,
        offsetFournisseur: settings.offsetFournisseur || 0,
        offsetProspect: settings.offsetProspect || 0,
      });
    }
  }, [settings]);

  // Mutation for updating settings
  const updateSettingsMutation = useMutation({
    mutationFn: (data: UpdateCompanySettingsInput) => settingsApi.updateSettings(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      toast.success('Paramètres mis à jour avec succès');
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour');
    },
  });

  // Mutation for uploading logo
  const uploadLogoMutation = useMutation({
    mutationFn: (file: File) => settingsApi.uploadLogo(file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      toast.success('Logo mis à jour avec succès');
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de l\'upload du logo');
    },
  });

  // Mutation for uploading logo carré
  const uploadLogoCarreMutation = useMutation({
    mutationFn: (file: File) => settingsApi.uploadLogoCarre(file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      toast.success('Logo carré mis à jour avec succès');
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de l\'upload du logo carré');
    },
  });

  const cloturerAnneeMutation = useMutation({
    mutationFn: (payload: { annee: number; action: string }) =>
      api.post('/rh/soldes/cloture-annee', payload),
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['soldes', soldesAnnee] });
      toast.success(res.data?.message || 'Cloture effectuee');
      setCloturAction(null);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la cloture');
      setCloturAction(null);
    },
  });

  const ajusterSoldeMutation = useMutation({
    mutationFn: (payload: { employeId: string; jours: string; sens: string; motif: string; annee: number }) =>
      api.post(`/rh/soldes/${payload.employeId}/ajuster`, payload),
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['soldes', soldesAnnee] });
      toast.success(`Solde ajuste. Nouveau solde : ${res.data?.soldeApres} j`);
      setAjustJours('');
      setAjustMotif('');
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || "Erreur lors de l'ajustement");
    },
  });

  const handleSettingsChange = (field: keyof UpdateCompanySettingsInput, value: any) => {
    setSettingsForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSaveSettings = () => {
    updateSettingsMutation.mutate(settingsForm);
  };

  // Gérer la touche Entrée pour sauvegarder
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSaveSettings();
    }
  };

  const handleLogoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      uploadLogoMutation.mutate(file);
    }
  };

  const handleLogoCarreUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      uploadLogoCarreMutation.mutate(file);
    }
  };

  // Generate preview reference - Format: PRÉFIXE0000/2026
  // Génère un aperçu de référence. Le paramètre `numeroBase` permet de montrer le prochain numéro attendu.
  const generatePreviewRef = (prefix: string, numeroBase: number = 1) => {
    const annee = new Date().getFullYear();
    const numero = String(numeroBase).padStart(settingsForm.longueurNumero || 4, '0');
    const sep = settingsForm.separateur !== undefined ? settingsForm.separateur : '/';
    if (settingsForm.inclureAnnee) {
      return `${prefix}${numero}${sep}${annee}`;
    }
    return `${prefix}${numero}`;
  };

  const { data: prestations = [] } = useQuery({
    queryKey: ['prestations'],
    queryFn: () => prestationsApi.list(),
    enabled: canDo('managePrestations'),
  });

  const { data: users = [] } = useQuery({
    queryKey: ['users'],
    queryFn: usersApi.list,
    enabled: canDo('manageUsers'),
  });

  const { data: employes = [] } = useQuery({
    queryKey: ['employes'],
    queryFn: employesApi.list,
    enabled: canDo('manageEmployes'),
  });

  const { data: postes = [] } = useQuery({
    queryKey: ['postes'],
    queryFn: () => postesApi.list(),
    enabled: canDo('viewPostes') || canDo('managePostes') || canDo('manageEmployes'),
  });

  const { data: soldesData } = useQuery({
    queryKey: ['soldes', soldesAnnee],
    queryFn: () => rhApi.getSoldes({ annee: soldesAnnee }),
    enabled: canDo('manageRH'),
  });
  // Cet écran gère les congés annuels (les récupérations sont dans RH)
  const soldes = (soldesData?.soldes ?? []).filter((s) => s.type === 'ANNUEL');

  const { data: mouvementsData, isLoading: isLoadingMouvements } = useQuery({
    queryKey: ['mouvements-recap', recapEmployeId],
    queryFn: () => rhApi.listMouvements({ employeId: recapEmployeId }),
    enabled: canDo('manageRH') && !!recapEmployeId,
  });
  const mouvements = mouvementsData?.mouvements ?? [];

  const createPrestationMutation = useMutation({
    mutationFn: ({ nom, ordre, description }: { nom: string; ordre?: number; description?: string }) =>
      prestationsApi.create({ nom, ordre, description }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['prestations'] });
      toast.success('Prestation créée');
      setIsCreatePrestationOpen(false);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la création');
    },
  });

  const updatePrestationMutation = useMutation({
    mutationFn: ({ id, updates }: { id: string; updates: { nom?: string; ordre?: number; description?: string; actif?: boolean } }) =>
      prestationsApi.update(id, updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['prestations'] });
      toast.success('Prestation mise à jour');
      setEditingPrestation(null);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour');
    },
  });

  const deletePrestationMutation = useMutation({
    mutationFn: (id: string) => prestationsApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['prestations'] });
      toast.success('Prestation supprimée');
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la suppression');
    },
  });
  // Un employé ne peut être lié qu'à un seul compte : on masque ceux déjà pris par un autre utilisateur
  const employesLiables = (userId?: string) =>
    employes.filter((e) => !users.some((u) => u.employeId === e.id && u.id !== userId));

  const ROLES_WITH_EMPLOYE: Role[] = ['SUPER_ADMIN', 'DIRECTION', 'COORDINATEUR', 'SUPER_CHEF_EQUIPE', 'EQUIPE'];

  const createUserMutation = useMutation({
    // Le compte et la fiche employé éventuelle sont créés ensemble côté serveur (tout ou rien)
    mutationFn: (userData: Parameters<typeof usersApi.create>[0]) => usersApi.create(userData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['employes'] });
      toast.success('Utilisateur créé');
      setIsCreateUserOpen(false);
      setNewUserCreateEmploye(false);
      setNewUserPosteIds([]);
      setNewUserDateEntree('');
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la création');
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<User> }) => usersApi.update(id, data),
    onSuccess: (updatedUser) => {
      // Mise à jour immédiate du cache avec la réponse fraîche (inclut employeId)
      queryClient.setQueryData<User[]>(['users'], (old) =>
        old ? old.map((u) => (u.id === updatedUser.id ? { ...u, ...updatedUser } : u)) : old
      );
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Utilisateur mis à jour');
      setEditingUser(null);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour');
    },
  });

  const linkEmployeMutation = useMutation({
    mutationFn: ({ userId, employeId }: { userId: string; employeId: string | null }) =>
      usersApi.update(userId, { employeId }),
    onSuccess: (_updatedUser, variables) => {
      // On utilise variables.employeId (ce qu'on a envoyé) — plus fiable que la réponse backend
      const newEmployeId = variables.employeId ?? null;
      queryClient.setQueryData<User[]>(['users'], (old) =>
        old ? old.map((u) => (u.id === variables.userId ? { ...u, employeId: newEmployeId } : u)) : old
      );
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setViewingUser((prev) => prev ? { ...prev, employeId: newEmployeId } : prev);
      setViewingUserEmployeId(newEmployeId || '');
      toast.success(newEmployeId ? 'Employé lié avec succès' : 'Lien supprimé');
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour');
    },
  });

  const { data: deletingUserUsages, isLoading: isLoadingUserUsages } = useQuery({
    queryKey: ['users', deletingUser?.id, 'usages'],
    queryFn: () => usersApi.usages(deletingUser!.id),
    enabled: !!deletingUser,
  });

  const { data: deleteEmployeUsages, isLoading: isLoadingEmployeUsages } = useQuery({
    queryKey: ['employes', deleteEmployeTarget?.id, 'usages'],
    queryFn: () => employesApi.usages(deleteEmployeTarget!.id),
    enabled: !!deleteEmployeTarget,
  });

  const permanentDeleteUserMutation = useMutation({
    mutationFn: (id: string) => usersApi.permanentDelete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Utilisateur supprimé définitivement');
      setDeletingUser(null);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la suppression');
    },
  });

  const createEmployeMutation = useMutation({
    mutationFn: (payload: { prenom: string; nom: string; posteIds: string[]; salaireBase?: number; dateEntree?: string }) => employesApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employes'] });
      toast.success('Employé créé');
      setIsCreateEmployeOpen(false);
      setNewEmployePosteIds([]);
      setNewEmployeSalaire('');
      setNewEmployeDateEntree('');
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la création');
    },
  });

  const updateEmployeMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { prenom?: string; nom?: string; posteIds?: string[]; salaireBase?: number | null; dateEntree?: string | null } }) =>
      employesApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employes'] });
      toast.success('Employé mis à jour');
      setEditingEmploye(null);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour');
    },
  });

  const deleteEmployeMutation = useMutation({
    mutationFn: (id: string) => employesApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['employes'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Employé supprimé');
      setDeleteEmployeTarget(null);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la suppression');
    },
  });

  const createPosteMutation = useMutation({
    mutationFn: (payload: { nom: string }) => postesApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['postes'] });
      toast.success('Poste créé');
      setIsCreatePosteOpen(false);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la création');
    },
  });

  const updatePosteMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { nom?: string; actif?: boolean } }) => postesApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['postes'] });
      toast.success('Poste mis à jour');
      setEditingPoste(null);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour');
    },
  });

  const deletePosteMutation = useMutation({
    mutationFn: (id: string) => postesApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['postes'] });
      toast.success('Poste supprimé');
      setDeletePosteTarget(null);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la suppression');
    },
  });


  useEffect(() => {
    if (editingEmploye) {
      setEditEmployePosteIds((editingEmploye.postes || []).map((p) => p.id));
      setEditEmployeSalaire(editingEmploye.salaireBase != null ? String(editingEmploye.salaireBase) : '');
      setEditEmployeDateEntree(editingEmploye.dateEntree ? editingEmploye.dateEntree.slice(0, 10) : '');
    }
  }, [editingEmploye]);

  const togglePoste = (current: string[], value: string, setValue: (next: string[]) => void) => {
    if (current.includes(value)) {
      setValue(current.filter((p) => p !== value));
    } else {
      setValue([...current, value]);
    }
  };

  const PosteMultiSelect = ({
    value,
    onChange,
    postesList,
    required,
  }: {
    value: string[];
    onChange: (next: string[]) => void;
    postesList: typeof postes;
    required?: boolean;
  }) => {
    const actifs = postesList.filter((p) => p.actif);
    const toggle = (id: string) =>
      onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

    if (actifs.length === 0) {
      return <p className="text-xs text-muted-foreground">Aucun poste disponible. Creez-en un d'abord.</p>;
    }

    return (
      <div className="space-y-2">
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
          {actifs.map((p) => {
            const selected = value.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggle(p.id)}
                className={`relative flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm transition-all ${
                  selected
                    ? 'border-primary bg-primary/5 text-primary font-medium shadow-sm'
                    : 'border-border bg-background text-foreground hover:border-primary/40 hover:bg-accent'
                }`}
              >
                <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                  selected ? 'border-primary bg-primary text-white' : 'border-input'
                }`}>
                  {selected && (
                    <svg viewBox="0 0 12 12" fill="none" className="h-3 w-3" stroke="currentColor" strokeWidth="2">
                      <polyline points="2,6 5,9 10,3" />
                    </svg>
                  )}
                </span>
                <span className="truncate">{p.nom}</span>
              </button>
            );
          })}
        </div>
        {required && value.length === 0 && (
          <p className="text-xs text-amber-600">Selectionnez au moins un poste</p>
        )}
      </div>
    );
  };

  const filteredEmployes = employeSearch.trim()
    ? employes.filter((e) => {
        const postesLabel = e.postes.map((p) => p.nom).join(' ');
        const haystack = `${e.prenom} ${e.nom} ${postesLabel}`.toLowerCase();
        return haystack.includes(employeSearch.trim().toLowerCase());
      })
    : employes;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Paramètres</h1>
        <p className="text-muted-foreground">
          Configuration de l'entreprise et gestion des utilisateurs
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid w-full grid-cols-10 lg:w-auto lg:inline-flex">
          {canDo('manageSettings') && (
            <TabsTrigger value="entreprise" className="flex items-center gap-2">
              <Building2 className="h-4 w-4" />
              <span className="hidden sm:inline">Entreprise</span>
            </TabsTrigger>
          )}
          {canDo('manageSettings') && (
            <TabsTrigger value="numerotation" className="flex items-center gap-2">
              <Hash className="h-4 w-4" />
              <span className="hidden sm:inline">Numérotation</span>
            </TabsTrigger>
          )}
          {canDo('manageUsers') && (
            <TabsTrigger value="utilisateurs" className="flex items-center gap-2">
              <Users className="h-4 w-4" />
              <span className="hidden sm:inline">Utilisateurs</span>
            </TabsTrigger>
          )}
          {canDo('manageEmployes') && (
            <TabsTrigger value="employes" className="flex items-center gap-2">
              <Briefcase className="h-4 w-4" />
              <span className="hidden sm:inline">Employés</span>
            </TabsTrigger>
          )}
          {canDo('managePostes') && (
            <TabsTrigger value="postes" className="flex items-center gap-2">
              <Briefcase className="h-4 w-4" />
              <span className="hidden sm:inline">Postes</span>
            </TabsTrigger>
          )}
          {canDo('managePrestations') && (
            <TabsTrigger value="prestations" className="flex items-center gap-2">
              <Wrench className="h-4 w-4" />
              <span className="hidden sm:inline">Prestations</span>
            </TabsTrigger>
          )}
          <TabsTrigger value="produits-terrain" className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4" />
            <span className="hidden sm:inline">Produits terrain</span>
          </TabsTrigger>
          {canDo('manageSettings') && (
            <TabsTrigger value="dispositifs" className="flex items-center gap-2">
              <Bug className="h-4 w-4" />
              <span className="hidden sm:inline">Dispositifs</span>
            </TabsTrigger>
          )}
          {canDo('manageRH') && (
            <TabsTrigger value="conges" className="flex items-center gap-2">
              <span className="hidden sm:inline">Conges</span>
            </TabsTrigger>
          )}
          {canDo('manageSettings') && (
            <TabsTrigger value="email" className="flex items-center gap-2">
              <Mail className="h-4 w-4" />
              <span className="hidden sm:inline">Email</span>
            </TabsTrigger>
          )}
        </TabsList>

        {/* Onglet Entreprise */}
        {canDo('manageSettings') && (
          <TabsContent value="entreprise" className="space-y-6" onKeyDown={handleKeyDown}>
            {isLoadingSettings ? (
              <div className="text-center py-8 text-muted-foreground">Chargement...</div>
            ) : (
              <>
                {/* Identité */}
                <Card>
                  <CardHeader>
                    <CardTitle>Identité de l'entreprise</CardTitle>
                    <CardDescription>Informations générales de votre société</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="nomEntreprise">Nom de l'entreprise *</Label>
                        <Input
                          id="nomEntreprise"
                          value={settingsForm.nomEntreprise || ''}
                          onChange={(e) => handleSettingsChange('nomEntreprise', e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="formeJuridique">Forme juridique</Label>
                        <Select
                          value={settingsForm.formeJuridique || ''}
                          onValueChange={(v) => handleSettingsChange('formeJuridique', v)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Sélectionner" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="SARL">SARL</SelectItem>
                            <SelectItem value="EURL">EURL</SelectItem>
                            <SelectItem value="SPA">SPA</SelectItem>
                            <SelectItem value="SNC">SNC</SelectItem>
                            <SelectItem value="AUTO_ENTREPRENEUR">Auto-entrepreneur</SelectItem>
                            <SelectItem value="ASSOCIATION">Association</SelectItem>
                            <SelectItem value="AUTRE">Autre</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="space-y-2">
                        <Label>Logo principal (rectangulaire)</Label>
                        <p className="text-xs text-muted-foreground">Utilisé sur les documents PDF</p>
                        <div className="flex items-center gap-4">
                          {settings?.logoPath && (
                            <img
                              src={`${import.meta.env.VITE_API_URL?.replace('/api', '')}/${settings.logoPath}`}
                              alt="Logo"
                              className="h-16 w-auto object-contain border rounded"
                            />
                          )}
                          <div>
                            <Input
                              type="file"
                              accept="image/*"
                              onChange={handleLogoUpload}
                              className="max-w-xs"
                            />
                            <p className="text-xs text-muted-foreground mt-1">
                              JPG, PNG ou WebP. Max 5 Mo.
                            </p>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label>Logo carré</Label>
                        <p className="text-xs text-muted-foreground">Utilisé pour les icônes et favicons</p>
                        <div className="flex items-center gap-4">
                          {settings?.logoCarrePath && (
                            <img
                              src={`${import.meta.env.VITE_API_URL?.replace('/api', '')}/${settings.logoCarrePath}`}
                              alt="Logo carré"
                              className="h-16 w-16 object-contain border rounded"
                            />
                          )}
                          <div>
                            <Input
                              type="file"
                              accept="image/*"
                              onChange={handleLogoCarreUpload}
                              className="max-w-xs"
                            />
                            <p className="text-xs text-muted-foreground mt-1">
                              Format carré recommandé. Max 5 Mo.
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Coordonnées */}
                <Card>
                  <CardHeader>
                    <CardTitle>Coordonnées</CardTitle>
                    <CardDescription>Adresse et moyens de contact</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="adresse">Adresse</Label>
                      <Input
                        id="adresse"
                        value={settingsForm.adresse || ''}
                        onChange={(e) => handleSettingsChange('adresse', e.target.value)}
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="codePostal">Code postal</Label>
                        <Input
                          id="codePostal"
                          value={settingsForm.codePostal || ''}
                          onChange={(e) => handleSettingsChange('codePostal', e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="ville">Ville</Label>
                        <Input
                          id="ville"
                          value={settingsForm.ville || ''}
                          onChange={(e) => handleSettingsChange('ville', e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="villeDocuments">Ville des documents</Label>
                        <Input
                          id="villeDocuments"
                          placeholder="Alger"
                          value={settingsForm.villeDocuments || ''}
                          onChange={(e) => handleSettingsChange('villeDocuments', e.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">
                          Écrite dans « Alger, le … » des rapports, attestations et fiches prévisionnelles. L'adresse du siège ne change pas.
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="pays">Pays</Label>
                        <Input
                          id="pays"
                          value={settingsForm.pays || ''}
                          onChange={(e) => handleSettingsChange('pays', e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="telephone">Téléphone</Label>
                        <Input
                          id="telephone"
                          value={settingsForm.telephone || ''}
                          onChange={(e) => handleSettingsChange('telephone', e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="fax">Fax</Label>
                        <Input
                          id="fax"
                          value={settingsForm.fax || ''}
                          onChange={(e) => handleSettingsChange('fax', e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="email">Email</Label>
                        <Input
                          id="email"
                          type="email"
                          value={settingsForm.email || ''}
                          onChange={(e) => handleSettingsChange('email', e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="siteWeb">Site web</Label>
                        <Input
                          id="siteWeb"
                          value={settingsForm.siteWeb || ''}
                          onChange={(e) => handleSettingsChange('siteWeb', e.target.value)}
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Informations légales */}
                <Card>
                  <CardHeader>
                    <CardTitle>Informations légales</CardTitle>
                    <CardDescription>Numéros d'identification officiels</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="rc">Registre du commerce (RC)</Label>
                        <Input
                          id="rc"
                          value={settingsForm.rc || ''}
                          onChange={(e) => handleSettingsChange('rc', e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="nif">NIF</Label>
                        <Input
                          id="nif"
                          value={settingsForm.nif || ''}
                          onChange={(e) => handleSettingsChange('nif', e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="ai">Article d'imposition (AI)</Label>
                        <Input
                          id="ai"
                          value={settingsForm.ai || ''}
                          onChange={(e) => handleSettingsChange('ai', e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="nis">NIS</Label>
                        <Input
                          id="nis"
                          value={settingsForm.nis || ''}
                          onChange={(e) => handleSettingsChange('nis', e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="nin">Numéro d'Identification Nationale (NIN)</Label>
                        <Input
                          id="nin"
                          value={settingsForm.nin || ''}
                          onChange={(e) => handleSettingsChange('nin', e.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">NIN du gérant</p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="bp">BP</Label>
                        <Input
                          id="bp"
                          placeholder="Ex : 2000073546"
                          value={settingsForm.bp || ''}
                          onChange={(e) => handleSettingsChange('bp', e.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">Affiché « BP : … » dans le bloc Émetteur des documents</p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="capitalSocial">Capital social</Label>
                        <Input
                          id="capitalSocial"
                          placeholder="Ex : 1 000 000 DZD"
                          value={settingsForm.capitalSocial || ''}
                          onChange={(e) => handleSettingsChange('capitalSocial', e.target.value)}
                        />
                        <p className="text-xs text-muted-foreground">Affiché sur les documents légaux</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Coordonnées bancaires */}
                <Card>
                  <CardHeader>
                    <CardTitle>Coordonnées bancaires</CardTitle>
                    <CardDescription>Informations de compte pour les paiements</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="banque">Banque</Label>
                      <Input
                        id="banque"
                        value={settingsForm.banque || ''}
                        onChange={(e) => handleSettingsChange('banque', e.target.value)}
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="compteBancaire">N° de compte</Label>
                        <Input
                          id="compteBancaire"
                          value={settingsForm.compteBancaire || ''}
                          onChange={(e) => handleSettingsChange('compteBancaire', e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="rib">RIB</Label>
                        <Input
                          id="rib"
                          value={settingsForm.rib || ''}
                          onChange={(e) => handleSettingsChange('rib', e.target.value)}
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Paramètres commerciaux */}
                <Card>
                  <CardHeader>
                    <CardTitle>Paramètres commerciaux</CardTitle>
                    <CardDescription>Devise et TVA par défaut</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="devisePrincipale">Devise principale</Label>
                        <Select
                          value={settingsForm.devisePrincipale || 'DZD'}
                          onValueChange={(v) => handleSettingsChange('devisePrincipale', v)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="DZD">DZD - Dinar algérien</SelectItem>
                            <SelectItem value="EUR">EUR - Euro</SelectItem>
                            <SelectItem value="USD">USD - Dollar américain</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="tauxTVADefaut">Taux TVA par défaut (%)</Label>
                        <Input
                          id="tauxTVADefaut"
                          type="number"
                          step="0.01"
                          value={settingsForm.tauxTVADefaut || 19}
                          onChange={(e) => handleSettingsChange('tauxTVADefaut', parseFloat(e.target.value))}
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <div className="flex justify-end">
                  <Button onClick={handleSaveSettings} disabled={updateSettingsMutation.isPending}>
                    <Save className="h-4 w-4 mr-2" />
                    Enregistrer les paramètres
                  </Button>
                </div>
              </>
            )}
          </TabsContent>
        )}

        {/* Onglet Numérotation */}
        {canDo('manageSettings') && (
          <TabsContent value="numerotation" className="space-y-6" onKeyDown={handleKeyDown}>
            {isLoadingSettings ? (
              <div className="text-center py-8 text-muted-foreground">Chargement...</div>
            ) : (
              <>
                {/* Options générales */}
                <Card>
                  <CardHeader>
                    <CardTitle>Options de numérotation</CardTitle>
                    <CardDescription>Format : PRÉFIXE + numéro + séparateur + année (ex: DV0001/2026)</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="longueurNumero">Longueur du numéro</Label>
                        <Select
                          value={String(settingsForm.longueurNumero || 4)}
                          onValueChange={(v) => handleSettingsChange('longueurNumero', parseInt(v))}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="3">3 chiffres (001/2026)</SelectItem>
                            <SelectItem value="4">4 chiffres (0001/2026)</SelectItem>
                            <SelectItem value="5">5 chiffres (00001/2026)</SelectItem>
                            <SelectItem value="6">6 chiffres (000001/2026)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="separateur">Séparateur</Label>
                        <Select
                          value={settingsForm.separateur === '' ? 'NONE' : (settingsForm.separateur || '/')}
                          onValueChange={(v) => handleSettingsChange('separateur', v === 'NONE' ? '' : v)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="/">Slash (/) (Recommandé)</SelectItem>
                            <SelectItem value="-">Tiret (-)</SelectItem>
                            <SelectItem value="NONE">Aucun</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Inclure l'année</Label>
                        <div className="flex items-center space-x-2 pt-2">
                          <Checkbox
                            id="inclureAnnee"
                            checked={settingsForm.inclureAnnee ?? true}
                            onCheckedChange={(checked) => handleSettingsChange('inclureAnnee', checked)}
                          />
                          <label htmlFor="inclureAnnee" className="text-sm">
                            Ajouter l'année dans la référence
                          </label>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Documents de vente */}
                <Card>
                  <CardHeader>
                    <CardTitle>Documents de vente</CardTitle>
                    <CardDescription>Préfixes et décalages pour les documents commerciaux sortants. Le décalage permet de reprendre une numérotation en cours (ex: +839 pour que la prochaine soit 840).</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="grid grid-cols-4 gap-4 text-sm font-medium text-muted-foreground border-b pb-2">
                        <span>Document</span>
                        <span>Préfixe</span>
                        <span>Décalage</span>
                        <span>Aperçu</span>
                      </div>
                      {[
                        { label: 'Devis', field: 'prefixDevis' as const, offsetField: 'offsetDevis' as const },
                        { label: 'Commandes', field: 'prefixCommande' as const, offsetField: 'offsetCommande' as const },
                        { label: 'Factures', field: 'prefixFacture' as const, offsetField: 'offsetFacture' as const },
                        { label: 'Avoirs', field: 'prefixAvoir' as const, offsetField: 'offsetAvoir' as const },
                      ].map((item) => (
                        <div key={item.field} className="grid grid-cols-4 gap-4 items-center">
                          <span className="text-sm">{item.label}</span>
                          <Input
                            value={settingsForm[item.field] || ''}
                            onChange={(e) => handleSettingsChange(item.field, e.target.value.toUpperCase())}
                            className="w-24"
                            maxLength={5}
                          />
                          <Input
                            type="number"
                            min={0}
                            value={settingsForm[item.offsetField] || 0}
                            onChange={(e) => handleSettingsChange(item.offsetField, parseInt(e.target.value) || 0)}
                            className="w-24"
                            placeholder="+0"
                          />
                          <span className="text-sm text-muted-foreground font-mono">
                            {generatePreviewRef(settingsForm[item.field] || '', (settingsForm[item.offsetField] || 0) + 1)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* Documents d'achat */}
                <Card>
                  <CardHeader>
                    <CardTitle>Documents d'achat</CardTitle>
                    <CardDescription>Préfixes et décalages pour les documents fournisseurs</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="grid grid-cols-4 gap-4 text-sm font-medium text-muted-foreground border-b pb-2">
                        <span>Document</span>
                        <span>Préfixe</span>
                        <span>Décalage</span>
                        <span>Aperçu</span>
                      </div>
                      {[
                        { label: 'Commandes fournisseur', field: 'prefixCommandeFournisseur' as const, offsetField: 'offsetCommandeFournisseur' as const },
                        { label: 'Factures fournisseur', field: 'prefixFactureFournisseur' as const, offsetField: 'offsetFactureFournisseur' as const },
                        { label: 'Charges', field: 'prefixCharge' as const, offsetField: 'offsetCharge' as const },
                      ].map((item) => (
                        <div key={item.field} className="grid grid-cols-4 gap-4 items-center">
                          <span className="text-sm">{item.label}</span>
                          <Input
                            value={settingsForm[item.field] || ''}
                            onChange={(e) => handleSettingsChange(item.field, e.target.value.toUpperCase())}
                            className="w-24"
                            maxLength={5}
                          />
                          <Input
                            type="number"
                            min={0}
                            value={settingsForm[item.offsetField] || 0}
                            onChange={(e) => handleSettingsChange(item.offsetField, parseInt(e.target.value) || 0)}
                            className="w-24"
                            placeholder="+0"
                          />
                          <span className="text-sm text-muted-foreground font-mono">
                            {generatePreviewRef(settingsForm[item.field] || '', (settingsForm[item.offsetField] || 0) + 1)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* Tiers */}
                <Card>
                  <CardHeader>
                    <CardTitle>Tiers</CardTitle>
                    <CardDescription>Préfixes et décalages pour les codes clients et fournisseurs</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="grid grid-cols-4 gap-4 text-sm font-medium text-muted-foreground border-b pb-2">
                        <span>Type</span>
                        <span>Préfixe</span>
                        <span>Décalage</span>
                        <span>Aperçu</span>
                      </div>
                      {[
                        { label: 'Clients', field: 'prefixClient' as const, offsetField: 'offsetClient' as const },
                        { label: 'Fournisseurs', field: 'prefixFournisseur' as const, offsetField: 'offsetFournisseur' as const },
                        { label: 'Prospects', field: 'prefixProspect' as const, offsetField: 'offsetProspect' as const },
                      ].map((item) => (
                        <div key={item.field} className="grid grid-cols-4 gap-4 items-center">
                          <span className="text-sm">{item.label}</span>
                          <Input
                            value={settingsForm[item.field] || ''}
                            onChange={(e) => handleSettingsChange(item.field, e.target.value.toUpperCase())}
                            className="w-24"
                            maxLength={5}
                          />
                          <Input
                            type="number"
                            min={0}
                            value={settingsForm[item.offsetField] || 0}
                            onChange={(e) => handleSettingsChange(item.offsetField, parseInt(e.target.value) || 0)}
                            className="w-24"
                            placeholder="+0"
                          />
                          <span className="text-sm text-muted-foreground font-mono">
                            {generatePreviewRef(settingsForm[item.field] || '', (settingsForm[item.offsetField] || 0) + 1)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* Produits/Services */}
                <Card>
                  <CardHeader>
                    <CardTitle>Produits & Services</CardTitle>
                    <CardDescription>Préfixes pour les références produits</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div className="grid grid-cols-3 gap-4 text-sm font-medium text-muted-foreground border-b pb-2">
                        <span>Type</span>
                        <span>Préfixe</span>
                        <span>Aperçu</span>
                      </div>
                      {[
                        { label: 'Produits', field: 'prefixProduit' as const },
                        { label: 'Services', field: 'prefixService' as const },
                      ].map((item) => (
                        <div key={item.field} className="grid grid-cols-3 gap-4 items-center">
                          <span className="text-sm">{item.label}</span>
                          <Input
                            value={settingsForm[item.field] || ''}
                            onChange={(e) => handleSettingsChange(item.field, e.target.value.toUpperCase())}
                            className="w-24"
                            maxLength={5}
                          />
                          <span className="text-sm text-muted-foreground font-mono">
                            {generatePreviewRef(settingsForm[item.field] || '')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <div className="flex justify-end">
                  <Button onClick={handleSaveSettings} disabled={updateSettingsMutation.isPending}>
                    <Save className="h-4 w-4 mr-2" />
                    Enregistrer les paramètres
                  </Button>
                </div>
              </>
            )}
          </TabsContent>
        )}

        {/* Onglet Utilisateurs */}
        {canDo('manageUsers') && (
          <TabsContent value="utilisateurs">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Utilisateurs</CardTitle>
                <Button onClick={() => setIsCreateUserOpen(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Nouvel utilisateur
                </Button>
              </CardHeader>
              <CardContent className="space-y-2">
                {users.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucun utilisateur</p>
                ) : (
                  users.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between p-3 border rounded-lg hover:bg-gray-50 cursor-pointer transition-colors"
                      onClick={() => {
                        setViewingUser(u);
                        setViewingUserEmployeId(u.employeId || '');
                      }}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-sm font-bold text-primary shrink-0">
                          {u.prenom?.[0]}{u.nom?.[0]}
                        </div>
                        <div>
                          <p className="font-medium">{u.prenom} {u.nom}</p>
                          <p className="text-xs text-muted-foreground">
                            {u.email} • {u.actif ? 'Actif' : 'Inactif'}
                            {u.employeId && <span className="text-green-600"> • Lié à un employé</span>}
                          </p>
                        </div>
                      </div>
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                          <Button variant="ghost" size="icon">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        {/* Les clics du menu ne doivent pas ouvrir la fiche détail de la ligne */}
                        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                          <DropdownMenuItem onClick={(e) => {
                            e.stopPropagation();
                            setEditingUser(u);
                            setEditUserRole(u.role);
                            setEditUserEmployeId(u.employeId || '');
                          }}>
                            Modifier
                          </DropdownMenuItem>
                          {u.actif && (
                            <DropdownMenuItem
                              onClick={() => updateUserMutation.mutate({ id: u.id, data: { actif: false } })}
                            >
                              Désactiver
                            </DropdownMenuItem>
                          )}
                          {!u.actif && (
                            <DropdownMenuItem
                              onClick={() => updateUserMutation.mutate({ id: u.id, data: { actif: true } })}
                            >
                              Réactiver
                            </DropdownMenuItem>
                          )}
                          {currentUser?.role === 'SUPER_ADMIN' && u.id !== currentUser.id && (
                            <DropdownMenuItem
                              className="text-red-600 focus:text-red-600"
                              onClick={() => setDeletingUser(u)}
                            >
                              Supprimer définitivement
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* Onglet Employés */}
        {canDo('manageEmployes') && (
          <TabsContent value="employes">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Employés</CardTitle>
                <Button onClick={() => setIsCreateEmployeOpen(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Nouvel employé
                </Button>
              </CardHeader>
              <CardContent className="space-y-2">
                {employes.length > 0 && (
                  <div className="space-y-2">
                    <Label htmlFor="employeSearch">Recherche</Label>
                    <Input
                      id="employeSearch"
                      value={employeSearch}
                      onChange={(e) => setEmployeSearch(e.target.value)}
                      placeholder="Rechercher par nom ou poste"
                    />
                  </div>
                )}
                {filteredEmployes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucun employé</p>
                ) : (
                  filteredEmployes.map((e) => (
                    <div
                      key={e.id}
                      className="flex items-center justify-between p-3 border rounded-lg"
                    >
                      <div>
                        <p className="font-medium">
                          {e.prenom} {e.nom}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {e.postes.map((p) => p.nom).join(' • ')}
                        </p>
                      </div>
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setViewingEmploye(e)}>
                            Voir détails
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setEditingEmploye(e)}>
                            Modifier
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setDeleteEmployeTarget(e)}>
                            Supprimer
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* Onglet Postes */}
        {canDo('managePostes') && (
          <TabsContent value="postes">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Postes</CardTitle>
                <Button onClick={() => setIsCreatePosteOpen(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Nouveau poste
                </Button>
              </CardHeader>
              <CardContent className="space-y-2">
                {postes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucun poste</p>
                ) : (
                  postes.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between p-3 border rounded-lg"
                    >
                      <div>
                        <p className="font-medium">{p.nom}</p>
                        <p className="text-xs text-muted-foreground">{p.actif ? 'Actif' : 'Inactif'}</p>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setEditingPoste(p)}>
                            Modifier
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setDeletePosteTarget(p)}>
                            Supprimer
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* Onglet Prestations */}
        {canDo('managePrestations') && (
          <TabsContent value="prestations">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Prestations</CardTitle>
                <Button onClick={() => setIsCreatePrestationOpen(true)}>
                  <Plus className="h-4 w-4 mr-2" />
                  Nouvelle prestation
                </Button>
              </CardHeader>
              <CardContent className="space-y-2">
                {prestations.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucune prestation</p>
                ) : (
                  prestations.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between p-3 border rounded-lg"
                    >
                      <div className="space-y-1">
                        <p className="font-medium">{p.nom}</p>
                        {p.description && (
                          <p className="text-xs text-muted-foreground">{p.description}</p>
                        )}
                        <p className="text-xs text-muted-foreground">Ordre: {p.ordre}</p>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setEditingPrestation(p)}>
                            Modifier
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setDeletePrestationTarget(p)}>
                            Supprimer
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* ── Congés ── */}
        {canDo('manageRH') && (
          <TabsContent value="conges" className="space-y-6">

            <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
              Acquisition automatique : 2,5 jours par mois, crédités à chaque employé
              selon sa date d'entrée dans l'entreprise. Aucune action manuelle requise.
            </div>

            {/* Soldes employés */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Soldes congés</CardTitle>
                    <CardDescription>État des congés annuels de tous les employés</CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-sm">Année</Label>
                    <Input
                      type="number" min={2020} max={2099}
                      value={soldesAnnee}
                      onChange={(e) => setSoldesAnnee(parseInt(e.target.value) || new Date().getFullYear())}
                      className="w-24"
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {soldes.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">
                    Aucun solde enregistré pour {soldesAnnee}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-muted-foreground">
                          <th className="text-left py-2 pr-4 font-medium">Employé</th>
                          <th className="text-right py-2 px-3 font-medium">Acquis</th>
                          <th className="text-right py-2 px-3 font-medium">Reportés</th>
                          <th className="text-right py-2 px-3 font-medium">Pris</th>
                          <th className="text-right py-2 pl-3 font-medium">Restants</th>
                        </tr>
                      </thead>
                      <tbody>
                        {soldes.map((s: any) => (
                          <tr key={s.id} className="border-b last:border-0 hover:bg-muted/30">
                            <td className="py-2 pr-4 font-medium">
                              {s.employe?.prenom} {s.employe?.nom}
                            </td>
                            <td className="text-right py-2 px-3 tabular-nums">{s.joursAcquis}j</td>
                            <td className="text-right py-2 px-3 tabular-nums text-blue-600">
                              {s.joursReportes > 0 ? `+${s.joursReportes}j` : '—'}
                            </td>
                            <td className="text-right py-2 px-3 tabular-nums text-orange-600">
                              {s.joursPris > 0 ? `-${s.joursPris}j` : '—'}
                            </td>
                            <td className="text-right py-2 pl-3 tabular-nums font-semibold">
                              <span className={s.joursRestants <= 0 ? 'text-red-600' : s.joursRestants < 5 ? 'text-orange-600' : 'text-green-700'}>
                                {s.joursRestants}j
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Récapitulatif employé */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <div>
                    <CardTitle>Récapitulatif employé</CardTitle>
                    <CardDescription>Historique complet des mouvements de congés</CardDescription>
                  </div>
                  <select
                    value={recapEmployeId}
                    onChange={(e) => setRecapEmployeId(e.target.value)}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm min-w-[180px]"
                  >
                    <option value="">-- Sélectionner un employé --</option>
                    {employes.map((e) => (
                      <option key={e.id} value={e.id}>{e.prenom} {e.nom}</option>
                    ))}
                  </select>
                </div>
              </CardHeader>
              <CardContent>
                {!recapEmployeId ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">
                    Sélectionnez un employé pour voir son historique.
                  </p>
                ) : isLoadingMouvements ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">Chargement...</p>
                ) : mouvements.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">
                    Aucun mouvement enregistré pour cet employé.
                  </p>
                ) : (() => {
                  const totalCredite = mouvements.filter(m => m.sens === 'CREDIT').reduce((s, m) => s + m.jours, 0);
                  const totalDebite  = mouvements.filter(m => m.sens === 'DEBIT').reduce((s, m) => s + m.jours, 0);
                  const LABELS: Record<string, string> = {
                    ACQUISITION:   'Acquisition mensuelle',
                    CONSOMMATION:  'Congé consommé',
                    AJUSTEMENT:    'Ajustement manuel',
                    REPORT_ENTRANT:'Report entrant',
                    REPORT_SORTANT:'Report sortant',
                    PAIEMENT:      'Indemnisation',
                    PERTE:         'Perte fin d\'année',
                    ANNULATION:    'Congé annulé (recrédité)',
                  };
                  const COLORS: Record<string, string> = {
                    ACQUISITION:    'bg-green-100 text-green-800',
                    CONSOMMATION:   'bg-orange-100 text-orange-800',
                    AJUSTEMENT:     'bg-blue-100 text-blue-800',
                    REPORT_ENTRANT: 'bg-sky-100 text-sky-800',
                    REPORT_SORTANT: 'bg-purple-100 text-purple-800',
                    PAIEMENT:       'bg-emerald-100 text-emerald-800',
                    PERTE:          'bg-red-100 text-red-800',
                    ANNULATION:     'bg-teal-100 text-teal-800',
                  };
                  const annees = [...new Set(mouvements.map(m => m.annee))].sort((a, b) => b - a);
                  return (
                    <div className="space-y-5">
                      {/* Totaux */}
                      <div className="grid grid-cols-3 gap-3">
                        <div className="rounded-lg border bg-green-50 border-green-200 p-3 text-center">
                          <p className="text-xs text-muted-foreground mb-1">Total crédité</p>
                          <p className="text-xl font-bold text-green-700">+{totalCredite}j</p>
                        </div>
                        <div className="rounded-lg border bg-orange-50 border-orange-200 p-3 text-center">
                          <p className="text-xs text-muted-foreground mb-1">Total débité</p>
                          <p className="text-xl font-bold text-orange-700">-{totalDebite}j</p>
                        </div>
                        <div className="rounded-lg border bg-muted p-3 text-center">
                          <p className="text-xs text-muted-foreground mb-1">Solde net</p>
                          <p className={`text-xl font-bold ${totalCredite - totalDebite >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                            {totalCredite - totalDebite}j
                          </p>
                        </div>
                      </div>

                      {/* Mouvements par année */}
                      {annees.map(annee => {
                        const mvts = mouvements.filter(m => m.annee === annee);
                        return (
                          <div key={annee}>
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">{annee}</p>
                            <div className="space-y-1">
                              {mvts.map(m => (
                                <div key={m.id} className="flex items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-muted/40 text-sm">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${COLORS[m.typeOp] ?? 'bg-gray-100 text-gray-700'}`}>
                                      {LABELS[m.typeOp] ?? m.typeOp}
                                    </span>
                                    {m.motif && (
                                      <span className="text-muted-foreground truncate">{m.motif}</span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-4 shrink-0 tabular-nums">
                                    <span className={`font-semibold ${m.sens === 'CREDIT' ? 'text-green-700' : 'text-orange-700'}`}>
                                      {m.sens === 'CREDIT' ? '+' : '-'}{m.jours}j
                                    </span>
                                    <span className="text-muted-foreground text-xs w-16 text-right">
                                      solde {m.soldeApres}j
                                    </span>
                                    <span className="text-muted-foreground text-xs w-20 text-right">
                                      {new Date(m.createdAt).toLocaleDateString('fr-FR')}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </CardContent>
            </Card>

            {/* Ajustement manuel */}
            <Card>
              <CardHeader>
                <CardTitle>Ajustement manuel</CardTitle>
                <CardDescription>
                  Ajoutez ou déduisez des jours pour un employé (reprise de données, correction, congé exceptionnel...).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label>Employé</Label>
                    <select
                      value={ajustEmployeId}
                      onChange={(e) => setAjustEmployeId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="">-- choisir --</option>
                      {employes.map((e) => (
                        <option key={e.id} value={e.id}>{e.prenom} {e.nom}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label>Année</Label>
                    <Input
                      type="number" min={2020} max={2099}
                      value={ajustAnnee}
                      onChange={(e) => setAjustAnnee(parseInt(e.target.value) || new Date().getFullYear())}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Jours</Label>
                    <Input
                      type="number" min={0.5} step={0.5}
                      value={ajustJours}
                      onChange={(e) => setAjustJours(e.target.value)}
                      placeholder="Ex: 5"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Sens</Label>
                    <select
                      value={ajustSens}
                      onChange={(e) => setAjustSens(e.target.value as 'CREDIT' | 'DEBIT')}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="CREDIT">+ Crédit</option>
                      <option value="DEBIT">- Débit</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>Motif</Label>
                  <Input
                    value={ajustMotif}
                    onChange={(e) => setAjustMotif(e.target.value)}
                    placeholder="Ex: Reprise solde ancien système, congé exceptionnel..."
                  />
                </div>
                <Button
                  onClick={() => ajusterSoldeMutation.mutate({
                    employeId: ajustEmployeId,
                    jours: ajustJours,
                    sens: ajustSens,
                    motif: ajustMotif,
                    annee: ajustAnnee,
                  })}
                  disabled={ajusterSoldeMutation.isPending || !ajustEmployeId || !ajustJours}
                >
                  {ajusterSoldeMutation.isPending ? 'Ajustement...' : 'Appliquer'}
                </Button>
              </CardContent>
            </Card>

            {/* Clôture de fin d'année */}
            <Card>
              <CardHeader>
                <CardTitle>Clôture de fin d'année</CardTitle>
                <CardDescription>
                  À la fin de chaque année, choisissez ce qu'il advient des jours non consommés.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-3">
                  <Label>Année à clôturer</Label>
                  <Input
                    type="number" min={2020} max={2099}
                    value={cloturAnnee}
                    onChange={(e) => setCloturAnnee(parseInt(e.target.value) || new Date().getFullYear())}
                    className="w-24"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {[
                    {
                      action: 'REPORTER',
                      label: 'Reporter',
                      desc: `Transférer les jours restants vers ${cloturAnnee + 1}`,
                      color: 'border-blue-200 bg-blue-50 hover:bg-blue-100',
                    },
                    {
                      action: 'SUPPRIMER',
                      label: 'Supprimer',
                      desc: 'Les jours non consommés sont perdus (remis à zéro)',
                      color: 'border-red-200 bg-red-50 hover:bg-red-100',
                    },
                    {
                      action: 'PAYER',
                      label: 'Indemniser',
                      desc: 'Les jours restants sont convertis en compensation financière',
                      color: 'border-green-200 bg-green-50 hover:bg-green-100',
                    },
                  ].map(({ action, label, desc, color }) => (
                    <button
                      key={action}
                      type="button"
                      onClick={() => setCloturAction(action)}
                      disabled={cloturerAnneeMutation.isPending}
                      className={`rounded-lg border p-4 text-left transition-colors ${color} disabled:opacity-50`}
                    >
                      <p className="font-semibold text-sm">{label}</p>
                      <p className="text-xs text-muted-foreground mt-1">{desc}</p>
                    </button>
                  ))}
                </div>

                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                  Cette action s'applique à tous les employés ayant un solde positif pour {cloturAnnee}. Elle est irréversible.
                </div>
              </CardContent>
            </Card>

          </TabsContent>
        )}

        <TabsContent value="produits-terrain">
          <ProduitsTerrain />
        </TabsContent>

        {canDo('manageSettings') && (
          <TabsContent value="dispositifs" className="space-y-6">
            <DispositifsZoning />
            <ReglagesAnalyseTendances />
          </TabsContent>
        )}

        {canDo('manageSettings') && (
          <TabsContent value="email">
            <EmailProfilesTab />
          </TabsContent>
        )}

      </Tabs>

      {/* Dialogs */}
      <Dialog open={isCreatePrestationOpen} onOpenChange={setIsCreatePrestationOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvelle prestation</DialogTitle>
            <DialogDescription>Ajoutez une prestation disponible</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const formData = new FormData(e.currentTarget);
              const nom = formData.get('nom') as string;
              const ordreRaw = formData.get('ordre') as string;
              const ordre = ordreRaw ? Number(ordreRaw) : undefined;
              const description = (formData.get('description') as string) || undefined;
              setPendingPrestation({ nom, ordre, description });
              setConfirmPrestationCreateOpen(true);
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="nom">Nom *</Label>
              <Input name="nom" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Description</Label>
              <Textarea name="description" rows={3} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ordre">Ordre</Label>
              <Input name="ordre" type="number" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsCreatePrestationOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" disabled={createPrestationMutation.isPending}>
                Créer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingPrestation} onOpenChange={() => setEditingPrestation(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modifier la prestation</DialogTitle>
          </DialogHeader>
          {editingPrestation && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const nom = formData.get('nom') as string;
                const ordreRaw = formData.get('ordre') as string;
                const ordre = ordreRaw ? Number(ordreRaw) : undefined;
                const description = (formData.get('description') as string) || undefined;
                updatePrestationMutation.mutate({ id: editingPrestation.id, updates: { nom, ordre, description } });
              }}
              className="space-y-4"
            >
              <div className="space-y-2">
                <Label htmlFor="nom">Nom *</Label>
                <Input name="nom" defaultValue={editingPrestation.nom} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea name="description" defaultValue={editingPrestation.description || ''} rows={3} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ordre">Ordre</Label>
                <Input name="ordre" type="number" defaultValue={editingPrestation.ordre} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingPrestation(null)}>
                  Annuler
                </Button>
                <Button type="submit" disabled={updatePrestationMutation.isPending}>
                  Mettre à jour
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmPrestationCreateOpen} onOpenChange={setConfirmPrestationCreateOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmer la création</AlertDialogTitle>
            <AlertDialogDescription>
              Voulez-vous créer cette prestation ?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmPrestationCreateOpen(false)}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingPrestation) createPrestationMutation.mutate(pendingPrestation);
                setPendingPrestation(null);
                setConfirmPrestationCreateOpen(false);
              }}
            >
              Confirmer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirmation clôture congés */}
      <AlertDialog open={!!cloturAction} onOpenChange={(open) => { if (!open) setCloturAction(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmer la clôture {cloturAnnee} ?</AlertDialogTitle>
            <AlertDialogDescription>
              {cloturAction === 'REPORTER' && `Les jours restants de tous les employés seront transférés vers ${cloturAnnee + 1}.`}
              {cloturAction === 'SUPPRIMER' && `Les jours non consommés de tous les employés pour ${cloturAnnee} seront supprimés définitivement.`}
              {cloturAction === 'PAYER' && `Les jours restants de tous les employés pour ${cloturAnnee} seront marqués comme indemnisés.`}
              {' '}Cette action est irréversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (cloturAction) cloturerAnneeMutation.mutate({ annee: cloturAnnee, action: cloturAction });
              }}
            >
              {cloturerAnneeMutation.isPending ? 'En cours...' : 'Confirmer'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deletePrestationTarget} onOpenChange={(open) => !open && setDeletePrestationTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette prestation ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est définitive.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeletePrestationTarget(null)}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deletePrestationTarget) deletePrestationMutation.mutate(deletePrestationTarget.id);
                setDeletePrestationTarget(null);
              }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={isCreatePosteOpen} onOpenChange={setIsCreatePosteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouveau poste</DialogTitle>
            <DialogDescription>Ajoutez un poste</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const formData = new FormData(e.currentTarget);
              const nom = formData.get('nom') as string;
              createPosteMutation.mutate({ nom });
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="nom">Nom *</Label>
              <Input name="nom" required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsCreatePosteOpen(false)}>
                Annuler
              </Button>
              <Button type="submit" disabled={createPosteMutation.isPending}>
                Créer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingPoste} onOpenChange={() => setEditingPoste(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modifier le poste</DialogTitle>
          </DialogHeader>
          {editingPoste && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const nom = formData.get('nom') as string;
                updatePosteMutation.mutate({ id: editingPoste.id, data: { nom } });
              }}
              className="space-y-4"
            >
              <div className="space-y-2">
                <Label htmlFor="nom">Nom *</Label>
                <Input name="nom" defaultValue={editingPoste.nom} required />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingPoste(null)}>
                  Annuler
                </Button>
                <Button type="submit" disabled={updatePosteMutation.isPending}>
                  Mettre à jour
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deletePosteTarget} onOpenChange={(open) => !open && setDeletePosteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce poste ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est définitive.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeletePosteTarget(null)}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deletePosteTarget) deletePosteMutation.mutate(deletePosteTarget.id);
                setDeletePosteTarget(null);
              }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={isCreateEmployeOpen}
        onOpenChange={(open) => {
          setIsCreateEmployeOpen(open);
          if (!open) {
            setNewEmployePosteIds([]);
            setNewEmployeDateEntree('');
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvel employé</DialogTitle>
            <DialogDescription>Ajoutez un employé</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const formData = new FormData(e.currentTarget);
              const salaireRaw = newEmployeSalaire.trim();
              createEmployeMutation.mutate({
                prenom: formData.get('prenom') as string,
                nom: formData.get('nom') as string,
                posteIds: newEmployePosteIds,
                ...(canDo('viewDashboardFinance') && salaireRaw ? { salaireBase: parseFloat(salaireRaw) } : {}),
                ...(newEmployeDateEntree ? { dateEntree: newEmployeDateEntree } : {}),
              });
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Prenom *</Label>
                <Input name="prenom" required />
              </div>
              <div className="space-y-2">
                <Label>Nom *</Label>
                <Input name="nom" required />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Date d'entrée dans l'entreprise</Label>
              <Input
                type="date"
                value={newEmployeDateEntree}
                onChange={(e) => setNewEmployeDateEntree(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Sert au calcul des congés acquis (2,5 jours par mois depuis cette date).
              </p>
            </div>

            {canDo('viewDashboardFinance') && (
              <div className="space-y-2">
                <Label>Salaire mensuel brut (DZD)</Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    step="any"
                    placeholder="Ex: 45000"
                    value={newEmployeSalaire}
                    onChange={(e) => setNewEmployeSalaire(e.target.value)}
                    className="w-40"
                  />
                  <span className="text-sm text-muted-foreground">DZD / mois</span>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label>Postes *</Label>
              <PosteMultiSelect
                value={newEmployePosteIds}
                onChange={setNewEmployePosteIds}
                postesList={postes}
                required
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsCreateEmployeOpen(false)}>
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={createEmployeMutation.isPending || newEmployePosteIds.length === 0}
              >
                Creer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingEmploye} onOpenChange={() => setEditingEmploye(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modifier l'employé</DialogTitle>
          </DialogHeader>
          {editingEmploye && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const prenom = formData.get('prenom') as string;
                const nom = formData.get('nom') as string;
                const salaireRaw = editEmployeSalaire.trim();
                updateEmployeMutation.mutate({
                  id: editingEmploye.id,
                  data: {
                    prenom,
                    nom,
                    posteIds: editEmployePosteIds,
                    dateEntree: editEmployeDateEntree || null,
                    ...(canDo('viewDashboardFinance')
                      ? { salaireBase: salaireRaw ? parseFloat(salaireRaw) : null }
                      : {}),
                  },
                });
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Prenom *</Label>
                  <Input name="prenom" defaultValue={editingEmploye.prenom} required />
                </div>
                <div className="space-y-2">
                  <Label>Nom *</Label>
                  <Input name="nom" defaultValue={editingEmploye.nom} required />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Date d'entrée dans l'entreprise</Label>
                <Input
                  type="date"
                  value={editEmployeDateEntree}
                  onChange={(e) => setEditEmployeDateEntree(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Sert au calcul des congés acquis (2,5 jours par mois depuis cette date).
                </p>
              </div>

              {canDo('viewDashboardFinance') && (
                <div className="space-y-2">
                  <Label>Salaire mensuel brut (DZD)</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={0}
                      step="any"
                      placeholder="Ex: 45000"
                      value={editEmployeSalaire}
                      onChange={(e) => setEditEmployeSalaire(e.target.value)}
                      className="w-40"
                    />
                    <span className="text-sm text-muted-foreground">DZD / mois</span>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label>Postes *</Label>
                <PosteMultiSelect
                  value={editEmployePosteIds}
                  onChange={setEditEmployePosteIds}
                  postesList={postes}
                  required
                />
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingEmploye(null)}>
                  Annuler
                </Button>
                <Button
                  type="submit"
                  disabled={updateEmployeMutation.isPending || editEmployePosteIds.length === 0}
                >
                  Mettre a jour
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewingEmploye} onOpenChange={() => setViewingEmploye(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Détails employé</DialogTitle>
          </DialogHeader>
          {viewingEmploye && (
            <div className="space-y-4">
              <div>
                <p className="text-sm text-muted-foreground">Nom complet</p>
                <p className="font-medium">{viewingEmploye.prenom} {viewingEmploye.nom}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Postes</p>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {viewingEmploye.postes.map((p) => (
                    <span key={p.id} className="inline-flex items-center rounded-md border border-primary/30 bg-primary/5 px-2.5 py-1 text-xs font-medium text-primary">
                      {p.nom}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Date d'entrée</p>
                <p className="font-medium">
                  {viewingEmploye.dateEntree
                    ? new Date(viewingEmploye.dateEntree).toLocaleDateString('fr-FR')
                    : <span className="text-muted-foreground text-sm">Non renseignée</span>}
                </p>
              </div>
              {canDo('viewDashboardFinance') && (
                <div>
                  <p className="text-sm text-muted-foreground">Salaire mensuel brut</p>
                  <p className="font-medium">
                    {viewingEmploye.salaireBase != null
                      ? `${viewingEmploye.salaireBase.toLocaleString('fr-DZ')} DZD`
                      : <span className="text-muted-foreground text-sm">Non renseigne</span>}
                  </p>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteEmployeTarget} onOpenChange={(open) => !open && setDeleteEmployeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Supprimer {deleteEmployeTarget?.prenom} {deleteEmployeTarget?.nom} ?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <DeletionUsages
                  usages={deleteEmployeUsages}
                  isLoading={isLoadingEmployeUsages}
                  nom={`${deleteEmployeTarget?.prenom ?? ''} ${deleteEmployeTarget?.nom ?? ''}`.trim()}
                />
                <p className="text-sm text-muted-foreground">
                  Cette action est definitive et ne peut pas etre annulee.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteEmployeTarget(null)}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteEmployeTarget) deleteEmployeMutation.mutate(deleteEmployeTarget.id);
                setDeleteEmployeTarget(null);
              }}
            >
              Supprimer definitivement
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={isCreateUserOpen}
        onOpenChange={(open) => {
          setIsCreateUserOpen(open);
          if (!open) { setNewUserRole('COORDINATEUR'); setNewUserEmployeId(''); setNewUserCreateEmploye(false); setNewUserPosteIds([]); }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvel utilisateur</DialogTitle>
            <DialogDescription>Ajoutez un compte utilisateur</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const formData = new FormData(e.currentTarget);
              const data = {
                email: formData.get('email') as string,
                password: formData.get('password') as string,
                nom: formData.get('nom') as string,
                prenom: formData.get('prenom') as string,
                tel: (formData.get('tel') as string) || undefined,
                role: newUserRole,
                employeId: newUserEmployeId || undefined,
                ...(newUserCreateEmploye && ROLES_WITH_EMPLOYE.includes(newUserRole)
                  ? { createEmploye: { posteIds: newUserPosteIds, ...(newUserDateEntree ? { dateEntree: newUserDateEntree } : {}) } }
                  : {}),
              };
              createUserMutation.mutate(data);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="prenom">Prénom *</Label>
                <Input name="prenom" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="nom">Nom *</Label>
                <Input name="nom" required />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email *</Label>
              <Input name="email" type="email" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Mot de passe *</Label>
              <Input name="password" type="password" required />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="tel">Téléphone</Label>
                <Input name="tel" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="role">Rôle *</Label>
                <Select value={newUserRole} onValueChange={(v) => setNewUserRole(v as Role)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SUPER_ADMIN">Super Admin</SelectItem>
                    <SelectItem value="DIRECTION">Direction (admin + finance)</SelectItem>
                    <SelectItem value="COORDINATEUR">Coordinateur (admin sans finance)</SelectItem>
                    <SelectItem value="SUPER_CHEF_EQUIPE">Super Chef d'équipe</SelectItem>
                    <SelectItem value="EQUIPE">Équipe (ses interventions seulement)</SelectItem>
                    <SelectItem value="LECTURE">Lecture seule</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {/* Section fiche employé — proposée pour tous les rôles opérationnels */}
            {ROLES_WITH_EMPLOYE.includes(newUserRole) && (
              <div className="rounded-lg border p-4 space-y-3 bg-gray-50">
                <div className="flex items-center gap-3">
                  <Checkbox
                    id="createEmploye"
                    checked={newUserCreateEmploye}
                    onCheckedChange={(v) => {
                      setNewUserCreateEmploye(!!v);
                      setNewUserPosteIds([]);
                    }}
                  />
                  <Label htmlFor="createEmploye" className="cursor-pointer font-medium">
                    Créer aussi une fiche employé
                    <span className="block text-xs font-normal text-muted-foreground">
                      Permet d'affecter cet utilisateur à des interventions
                    </span>
                  </Label>
                </div>

                {newUserCreateEmploye && (
                  <div className="space-y-3 pt-1">
                    <div className="space-y-1">
                      <Label className="text-sm">Date d'entree <span className="text-red-500">*</span></Label>
                      <Input
                        type="date"
                        required={newUserCreateEmploye}
                        value={newUserDateEntree}
                        onChange={(e) => setNewUserDateEntree(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-sm">Poste(s) <span className="text-red-500">*</span></Label>
                      <PosteMultiSelect
                        value={newUserPosteIds}
                        onChange={setNewUserPosteIds}
                        postesList={postes}
                        required
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsCreateUserOpen(false)}>
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={createUserMutation.isPending || (newUserCreateEmploye && (newUserPosteIds.length === 0 || !newUserDateEntree))}
              >
                {createUserMutation.isPending ? 'Création...' : 'Créer'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── Fiche utilisateur (Sheet) ── */}
      <Sheet open={!!viewingUser} onOpenChange={(open) => !open && setViewingUser(null)}>
        <SheetContent className="w-full sm:max-w-md flex flex-col gap-0 p-0">
          {viewingUser && (() => {
            const linkedEmploye = employes.find((e) => e.id === viewingUser.employeId);
            const roleLabels: Record<string, string> = {
              SUPER_ADMIN: 'Super Admin',
              DIRECTION: 'Direction',
              COORDINATEUR: 'Coordinateur',
              SUPER_CHEF_EQUIPE: 'Super Chef d\'équipe',
              EQUIPE: 'Équipe',
              LECTURE: 'Lecture seule',
            };
            const roleColors: Record<string, string> = {
              SUPER_ADMIN: 'bg-purple-100 text-purple-700',
              DIRECTION: 'bg-blue-100 text-blue-700',
              COORDINATEUR: 'bg-cyan-100 text-cyan-700',
              SUPER_CHEF_EQUIPE: 'bg-green-100 text-green-700',
              EQUIPE: 'bg-amber-100 text-amber-700',
              LECTURE: 'bg-gray-100 text-gray-600',
            };
            return (
              <>
                {/* Header coloré */}
                <div className="bg-gradient-to-br from-primary/10 to-primary/5 px-6 pt-8 pb-6">
                  <div className="flex items-start gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-primary/20 flex items-center justify-center text-xl font-black text-primary shrink-0">
                      {viewingUser.prenom?.[0]}{viewingUser.nom?.[0]}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h2 className="text-lg font-bold text-gray-900 truncate">{viewingUser.prenom} {viewingUser.nom}</h2>
                      <p className="text-sm text-gray-500 truncate">{viewingUser.email}</p>
                      <div className="flex items-center gap-2 mt-2 flex-wrap">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${roleColors[viewingUser.role] || 'bg-gray-100 text-gray-600'}`}>
                          {roleLabels[viewingUser.role] || viewingUser.role}
                        </span>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${viewingUser.actif ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                          {viewingUser.actif ? 'Actif' : 'Inactif'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                  {/* Infos de base */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Informations</h3>
                    <div className="space-y-2">
                      {viewingUser.tel && (
                        <div className="flex justify-between text-sm">
                          <span className="text-gray-500">Téléphone</span>
                          <span className="font-medium">{viewingUser.tel}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-500">Rôle</span>
                        <span className="font-medium">{roleLabels[viewingUser.role] || viewingUser.role}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-gray-500">Statut</span>
                        <span className={`font-medium ${viewingUser.actif ? 'text-green-600' : 'text-red-500'}`}>
                          {viewingUser.actif ? 'Actif' : 'Inactif'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <Separator />

                  {/* Lien employé */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Fiche employé liée</h3>
                    {linkedEmploye ? (
                      <div className="flex items-center justify-between bg-green-50 border border-green-200 rounded-lg px-3 py-2.5">
                        <div>
                          <p className="text-sm font-semibold text-green-800">{linkedEmploye.prenom} {linkedEmploye.nom}</p>
                          {(linkedEmploye.postes || []).length > 0 && (
                            <p className="text-xs text-green-600 mt-0.5">
                              {linkedEmploye.postes.map((p: any) => p.nom).join(', ')}
                            </p>
                          )}
                        </div>
                        <button
                          onClick={() => linkEmployeMutation.mutate({ userId: viewingUser.id, employeId: null })}
                          className="text-xs text-red-500 hover:text-red-700 font-medium shrink-0 ml-2"
                          disabled={linkEmployeMutation.isPending}
                        >
                          Délier
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-sm text-gray-500 italic">Aucun employé lié</p>
                        <Select
                          value={viewingUserEmployeId || '__none__'}
                          onValueChange={(v) => setViewingUserEmployeId(v === '__none__' ? '' : v)}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Choisir un employé..." />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">— Choisir un employé —</SelectItem>
                            {employesLiables(viewingUser.id).map((e) => (
                              <SelectItem key={e.id} value={e.id}>{e.prenom} {e.nom}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {viewingUserEmployeId && (
                          <Button
                            size="sm"
                            className="w-full bg-green-600 hover:bg-green-700 text-white"
                            disabled={linkEmployeMutation.isPending}
                            onClick={() => linkEmployeMutation.mutate({ userId: viewingUser.id, employeId: viewingUserEmployeId })}
                          >
                            {linkEmployeMutation.isPending ? 'Enregistrement...' : 'Enregistrer le lien'}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <SheetFooter className="px-6 py-4 border-t flex flex-row gap-2">
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => setViewingUser(null)}
                  >
                    Fermer
                  </Button>
                  <Button
                    className="flex-1"
                    onClick={() => {
                      setEditingUser(viewingUser);
                      setEditUserRole(viewingUser.role);
                      setEditUserEmployeId(viewingUser.employeId || '');
                      setViewingUser(null);
                    }}
                  >
                    Modifier
                  </Button>
                </SheetFooter>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>

      <Dialog open={!!editingUser} onOpenChange={() => setEditingUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Modifier l'utilisateur</DialogTitle>
          </DialogHeader>
          {editingUser && (
            <form
            onSubmit={(e) => {
              e.preventDefault();
              const formData = new FormData(e.currentTarget);
              const data = {
                email: formData.get('email') as string,
                nom: formData.get('nom') as string,
                prenom: formData.get('prenom') as string,
                tel: (formData.get('tel') as string) || undefined,
                role: editUserRole,
                employeId: editUserEmployeId || null,
              };
              updateUserMutation.mutate({ id: editingUser.id, data });
            }}
            className="space-y-4"
          >
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="prenom">Prénom *</Label>
                  <Input name="prenom" defaultValue={editingUser.prenom} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="nom">Nom *</Label>
                  <Input name="nom" defaultValue={editingUser.nom} required />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email *</Label>
                <Input name="email" type="email" defaultValue={editingUser.email} required />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="tel">Téléphone</Label>
                  <Input name="tel" defaultValue={editingUser.tel || ''} />
                </div>
              <div className="space-y-2">
                <Label htmlFor="role">Rôle *</Label>
                <Select value={editUserRole} onValueChange={(v) => setEditUserRole(v as Role)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SUPER_ADMIN">Super Admin</SelectItem>
                    <SelectItem value="DIRECTION">Direction (admin + finance)</SelectItem>
                    <SelectItem value="COORDINATEUR">Coordinateur (admin sans finance)</SelectItem>
                    <SelectItem value="SUPER_CHEF_EQUIPE">Super Chef d'équipe</SelectItem>
                    <SelectItem value="EQUIPE">Équipe (ses interventions seulement)</SelectItem>
                    <SelectItem value="LECTURE">Lecture seule</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {editUserRole === 'EQUIPE' && (
              <div className="space-y-2">
                <Label>Lier à un employé <span className="text-xs text-muted-foreground">(pour filtrer ses interventions)</span></Label>
                <Select
                  value={editUserEmployeId || '__none__'}
                  onValueChange={(v) => setEditUserEmployeId(v === '__none__' ? '' : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choisir un employé..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— Aucun —</SelectItem>
                    {employesLiables(editingUser.id).map((e) => (
                      <SelectItem key={e.id} value={e.id}>{e.prenom} {e.nom}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingUser(null)}>
                  Annuler
                </Button>
                <Button type="submit" disabled={updateUserMutation.isPending}>
                  Mettre à jour
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog confirmation suppression définitive */}
      <AlertDialog open={!!deletingUser} onOpenChange={(open) => { if (!open) setDeletingUser(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer définitivement cet utilisateur ?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  <strong>{deletingUser?.prenom} {deletingUser?.nom}</strong> ({deletingUser?.email}) sera supprimé de façon irréversible.
                  Cette action ne peut pas être annulée.
                </p>
                <DeletionUsages
                  usages={deletingUserUsages}
                  isLoading={isLoadingUserUsages}
                  nom={`${deletingUser?.prenom ?? ''} ${deletingUser?.nom ?? ''}`.trim()}
                />
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={() => deletingUser && permanentDeleteUserMutation.mutate(deletingUser.id)}
              disabled={permanentDeleteUserMutation.isPending}
            >
              {permanentDeleteUserMutation.isPending ? 'Suppression...' : 'Supprimer définitivement'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
