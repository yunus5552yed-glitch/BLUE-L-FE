import React, { useEffect, useState } from 'react';
import { Camera, ExternalLink, X } from 'lucide-react';
import { isSafeHttpUrl } from '../lib/cloudSync';
import { fetchDrivePhotoObjectUrl, getDriveAccessToken } from '../lib/googleDrive';
import { loadAttachmentBytes } from '../lib/storage';
import { PhotoAttachment } from '../lib/types';

interface PhotoStripProps {
  photos: PhotoAttachment[];
  onRemove?: (photoId: string) => void;
  compact?: boolean;
}

export const PhotoStrip: React.FC<PhotoStripProps> = ({ photos, onRemove, compact = false }) => {
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});
  const [lightboxPhoto, setLightboxPhoto] = useState<{ url: string; title: string; viewUrl?: string } | null>(null);

  useEffect(() => {
    let mounted = true;
    const createdObjectUrls: string[] = [];

    async function loadUrls() {
      const next: Record<string, string> = {};
      const token = getDriveAccessToken();
      for (const p of photos) {
        // Prefer local cached bytes first for instant zero-latency thumbnails
        try {
          const loaded = await loadAttachmentBytes(p);
          if (loaded && loaded.bytes.byteLength > 0) {
            const copy = new Uint8Array(loaded.bytes.byteLength);
            copy.set(loaded.bytes);
            const url = URL.createObjectURL(new Blob([copy], { type: loaded.mimeType || 'image/jpeg' }));
            createdObjectUrls.push(url);
            next[p.id] = url;
            continue;
          }
        } catch {
          // try Drive next
        }

        if (p.driveFileId && token) {
          try {
            const driveBlobUrl = await fetchDrivePhotoObjectUrl(token, p.driveFileId);
            createdObjectUrls.push(driveBlobUrl);
            next[p.id] = driveBlobUrl;
            continue;
          } catch {
            // fallback to thumbUrl
          }
        }

        if (p.thumbUrl && isSafeHttpUrl(p.thumbUrl)) {
          next[p.id] = p.thumbUrl;
        }
      }
      if (mounted) {
        setResolvedUrls(next);
      } else {
        createdObjectUrls.forEach((u) => URL.revokeObjectURL(u));
      }
    }

    if (photos.length > 0) {
      void loadUrls();
    } else {
      setResolvedUrls({});
    }

    return () => {
      mounted = false;
      createdObjectUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [photos]);

  if (photos.length === 0) return null;

  return (
    <>
      <div className={`flex flex-wrap items-center gap-2 ${compact ? 'mt-1.5' : 'mt-3'}`}>
        {photos.map((photo) => {
          const src = resolvedUrls[photo.id];
          const safeView = photo.viewUrl && isSafeHttpUrl(photo.viewUrl) ? photo.viewUrl : src;
          return (
            <div
              key={photo.id}
              className={`group relative overflow-hidden rounded-md border border-slate-200 bg-slate-100 ${
                compact ? 'h-11 w-14' : 'h-16 w-20'
              }`}
            >
              <button
                type="button"
                onClick={() =>
                  src &&
                  setLightboxPhoto({
                    url: src,
                    title: `${photo.fileName} (${photo.date})`,
                    viewUrl: safeView,
                  })
                }
                className="block h-full w-full cursor-pointer"
                title={`${photo.fileName} — önizlemek için tıklayın`}
              >
                {src ? (
                  <img
                    src={src}
                    alt={photo.fileName}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-slate-400">
                    <Camera className="h-4 w-4" />
                  </div>
                )}
              </button>
              {onRemove && (
                <button
                  type="button"
                  onClick={() => onRemove(photo.id)}
                  aria-label={`${photo.fileName} fotoğrafını kaldır`}
                  className="no-print absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded bg-[#0f172a]/80 text-white opacity-90 hover:bg-red-600 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {lightboxPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="max-h-[90vh] max-w-3xl overflow-hidden rounded-xl border border-slate-700 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-3">
              <span className="truncate text-xs font-medium text-[#0f172a]">{lightboxPhoto.title}</span>
              <div className="flex items-center gap-2">
                {lightboxPhoto.viewUrl && lightboxPhoto.viewUrl.startsWith('http') && (
                  <a
                    href={lightboxPhoto.viewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-[#0f172a] hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Drive'da Aç
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxPhoto(null)}
                  className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                  aria-label="Önizlemeyi kapat"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="bg-slate-900">
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.title}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
