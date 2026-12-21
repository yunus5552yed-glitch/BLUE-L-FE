import React, { useMemo, useRef, useState } from 'react';
import { Camera, FileText, Pin, Plus, Trash2, X } from 'lucide-react';
import {
  NOTE_CATEGORIES,
  NoteCategory,
  SITE_MAP,
  SiteFilter,
  SiteId,
  SiteNote,
  SITES,
} from '../lib/types';
import { CollapsibleSection } from './CollapsibleSection';
import { PhotoStrip } from './PhotoStrip';

interface SiteNotebookSectionProps {
  activeSite: SiteFilter;
  notes: SiteNote[];
  uploadingTargetId: string | null;
  isOpen: boolean;
  onToggle: () => void;
  onAddNote: (note: Omit<SiteNote, 'id' | 'createdAt' | 'photos'>, initialPhotoFile?: File | null) => Promise<void>;
  onTogglePin: (noteId: string) => void;
  onDeleteNote: (noteId: string) => void;
  onUploadNotePhoto: (noteId: string, site: SiteId, file: File) => Promise<void>;
  onRemoveNotePhoto: (noteId: string, photoId: string) => void;
}

export const SiteNotebookSection: React.FC<SiteNotebookSectionProps> = ({
  activeSite,
  notes,
  uploadingTargetId,
  isOpen,
  onToggle,
  onAddNote,
  onTogglePin,
  onDeleteNote,
  onUploadNotePhoto,
  onRemoveNotePhoto,
}) => {
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [site, setSite] = useState<SiteId>(activeSite === 'all' ? 'prime-ofis' : activeSite);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<NoteCategory>('Normal');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const formFileRef = useRef<HTMLInputElement | null>(null);
  const cardFileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Sort: Acil first, then pinned, then newest date
  const sortedNotes = useMemo(() => {
    const filtered =
      activeSite === 'all' ? notes : notes.filter((n) => n.site === activeSite);
    return [...filtered].sort((a, b) => {
      const aUrgent = a.category === 'Acil' ? 1 : 0;
      const bUrgent = b.category === 'Acil' ? 1 : 0;
      if (aUrgent !== bUrgent) return bUrgent - aUrgent;
      const aPin = a.pinned ? 1 : 0;
      const bPin = b.pinned ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [notes, activeSite]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !body.trim()) return;
    setIsAdding(true);
    try {
      const chosenSite: SiteId = activeSite === 'all' ? site : activeSite;
      await onAddNote(
        {
          site: chosenSite,
          date,
          category,
          title: title.trim() || `${SITE_MAP[chosenSite].label} Saha Notu`,
          body: body.trim(),
          pinned,
        },
        pendingPhoto
      );
      setTitle('');
      setBody('');
      setPinned(false);
      setCategory('Normal');
      setPendingPhoto(null);
      if (formFileRef.current) formFileRef.current.value = '';
      setShowNoteForm(false);
    } finally {
      setIsAdding(false);
    }
  };

  const urgentCount = useMemo(
    () => sortedNotes.filter((n) => n.category === 'Acil').length,
    [sortedNotes]
  );

  const siteLabel =
    activeSite === 'all'
      ? 'Tüm Şantiyeler'
      : `${SITE_MAP[activeSite].label} (${SITE_MAP[activeSite].tag})`;

  return (
    <CollapsibleSection
      id="bolum-4"
      kicker={`Bölüm 4 · ${siteLabel} · Acil Notlar Kırmızı Vurgulu ve En Üstte`}
      title="Notlar"
      icon={<FileText className="h-5 w-5 text-[#d97706] shrink-0" />}
      summaryText={`${sortedNotes.length} kayıtlı not · ${urgentCount} acil not`}
      isOpen={isOpen}
      onToggle={onToggle}
      headerRight={
        isOpen ? (
          <button
            type="button"
            onClick={() => setShowNoteForm((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#d97706] px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap cursor-pointer"
          >
            {showNoteForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {showNoteForm ? 'Formu Kapat' : 'Yeni Not Ekle'}
          </button>
        ) : undefined
      }
    >
      {/* Quick Note Form (Collapsible) */}
      {showNoteForm && (
        <form
          onSubmit={handleSubmit}
          className="no-print mb-5 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
        >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          {activeSite === 'all' && (
            <div className="lg:col-span-2">
              <label htmlFor="note-site" className="block text-xs font-medium text-slate-600">
                Şantiye
              </label>
              <select
                id="note-site"
                value={site}
                onChange={(e) => setSite(e.target.value as SiteId)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-[#d97706] focus:outline-none"
              >
                {SITES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.tag})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="lg:col-span-2">
            <label htmlFor="note-date" className="block text-xs font-medium text-slate-600">
              Tarih
            </label>
            <input
              id="note-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="note-cat" className="block text-xs font-medium text-slate-600">
              Kategori
            </label>
            <select
              id="note-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as NoteCategory)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-[#d97706] focus:outline-none"
            >
              {NOTE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className={activeSite === 'all' ? 'lg:col-span-6' : 'lg:col-span-8'}>
            <label htmlFor="note-title" className="block text-xs font-medium text-slate-600">
              Başlık
            </label>
            <input
              id="note-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Kısa ve net saha başlığı..."
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0f172a] placeholder:text-slate-400 focus:border-[#d97706] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="note-body" className="block text-xs font-medium text-slate-600">
            Not Metni
          </label>
          <textarea
            id="note-body"
            rows={2}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Talimat, malzeme ihtiyacı, acil revizyon veya günlük saha kaydı..."
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0f172a] placeholder:text-slate-400 focus:border-[#d97706] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPinned((p) => !p)}
              className={`inline-flex min-h-[42px] sm:min-h-[34px] items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                pinned
                  ? 'border-[#d97706] bg-amber-50 text-amber-900'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Pin className="h-3.5 w-3.5" />
              {pinned ? 'Sabitlenecek' : 'Sabitle'}
            </button>

            <button
              type="button"
              onClick={() => formFileRef.current?.click()}
              className="inline-flex min-h-[42px] sm:min-h-[34px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-slate-50 cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5 text-[#d97706]" />
              {pendingPhoto ? `Seçili: ${pendingPhoto.name.slice(0, 22)}` : '+ Foto Ekle'}
            </button>
            <input
              ref={formFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setPendingPhoto(e.target.files?.[0] ?? null)}
            />
          </div>

          <button
            type="submit"
            disabled={isAdding || (!title.trim() && !body.trim())}
            className="inline-flex min-h-[42px] sm:min-h-[36px] items-center gap-1.5 rounded-md bg-[#d97706] px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {isAdding ? 'Kaydediliyor...' : 'Notu Kaydet'}
          </button>
        </div>
      </form>
      )}

      {/* Notes Card List */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {sortedNotes.length === 0 ? (
          <div className="col-span-full rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            Bu şantiye için kayıtlı not bulunmuyor.
          </div>
        ) : (
          sortedNotes.map((note) => {
            const isUrgent = note.category === 'Acil';
            const isUploading = uploadingTargetId === note.id;

            return (
              <article
                key={note.id}
                className={`flex flex-col justify-between rounded-lg border p-4 ${
                  isUrgent
                    ? 'border-red-300 bg-red-50/40'
                    : note.pinned
                    ? 'border-amber-300 bg-amber-50/25'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[11px] font-medium text-slate-600">
                      <span className={isUrgent ? 'font-bold text-red-700' : 'text-[#0f172a]'}>
                        {note.category}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{SITE_MAP[note.site].label}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{note.date}</span>
                      {note.pinned && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-semibold text-[#d97706]">Sabitli</span>
                        </>
                      )}
                    </div>

                    <div className="no-print flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onTogglePin(note.id)}
                        title={note.pinned ? 'Sabitlemeyi kaldır' : 'Üste sabitle'}
                        className={`p-1.5 rounded hover:bg-white/80 cursor-pointer ${
                          note.pinned ? 'text-[#d97706]' : 'text-slate-400 hover:text-[#0f172a]'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteNote(note.id)}
                        aria-label="Notu sil"
                        className="p-1.5 rounded text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <h3 className={`mt-1.5 text-sm font-bold ${isUrgent ? 'text-red-900' : 'text-[#0f172a]'}`}>
                    {note.title}
                  </h3>
                  {note.body && (
                    <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                      {note.body}
                    </p>
                  )}
                </div>

                <div className="mt-3 border-t border-slate-200/70 pt-2.5">
                  <div className="no-print flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={() => cardFileRefs.current[note.id]?.click()}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-[#0f172a] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      <Camera className="h-3 w-3 text-[#d97706]" />
                      {isUploading ? 'Yükleniyor...' : '+ Foto'}
                    </button>
                    <input
                      ref={(el) => {
                        cardFileRefs.current[note.id] = el;
                      }}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          await onUploadNotePhoto(note.id, note.site, file);
                          e.target.value = '';
                        }
                      }}
                    />
                    <span className="font-mono text-[11px] text-slate-400">
                      {note.photos.length} ek
                    </span>
                  </div>

                  <PhotoStrip
                    photos={note.photos}
                    onRemove={(pid) => onRemoveNotePhoto(note.id, pid)}
                  />
                </div>
              </article>
            );
          })
        )}
      </div>
    </CollapsibleSection>
  );
};
