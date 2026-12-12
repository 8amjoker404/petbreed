import { useEffect, useRef, useState } from 'react';
import { apiBlob } from '../api/client';

type Attachment = { id: string; name: string; size: number | null; mime: string };
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export function ChatAttachmentPreview({ conversationId, attachment, onDownload }: { conversationId: string; attachment: Attachment; onDownload: () => void }) {
  const isImage = IMAGE_TYPES.includes(attachment.mime as (typeof IMAGE_TYPES)[number]);
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [visible, setVisible] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!isImage) return;
    const el = holder.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '200px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [isImage]);

  useEffect(() => {
    if (!isImage || !visible) return;
    const controller = new AbortController();
    let objectUrl = '';
    setUrl('');
    setFailed(false);
    (async () => {
      try {
        const blob = await apiBlob(`/conversations/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(attachment.id)}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const mime = IMAGE_TYPES.includes(blob.type as (typeof IMAGE_TYPES)[number]) ? blob.type : attachment.mime;
        if (!IMAGE_TYPES.includes(mime as (typeof IMAGE_TYPES)[number])) throw new Error('Not an image');
        const typed = blob.type === mime ? blob : new Blob([blob], { type: mime });
        objectUrl = URL.createObjectURL(typed);
        setUrl(objectUrl);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    })();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [conversationId, attachment.id, attachment.mime, isImage, visible, attempt]);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (expanded && !el.open) el.showModal();
    else if (!expanded && el.open) el.close();
  }, [expanded]);

  if (!isImage) {
    return (
      <button className="chat-attachment" type="button" onClick={onDownload}>
        <span aria-hidden="true">↓</span>
        <span>
          <strong>{attachment.name}</strong>
          <small>{attachment.size ? `${Math.ceil(attachment.size / 1024)} KB · ` : ''}Download</small>
        </span>
      </button>
    );
  }

  return (
    <div ref={holder} className="chat-image-attachment">
      {url && !failed ? (
        <button type="button" className="chat-image-open" aria-label={'View ' + attachment.name} onClick={() => setExpanded(true)}>
          <img src={url} alt={attachment.name} loading="lazy" onError={() => setFailed(true)} />
        </button>
      ) : (
        <div className="chat-image-placeholder">
          {failed ? (
            <>
              <span>Preview unavailable</span>
              <button type="button" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
            </>
          ) : (
            <span role="status">Loading image…</span>
          )}
        </div>
      )}
      <div className="chat-image-meta">
        <span title={attachment.name}>{attachment.name}</span>
        <button type="button" onClick={onDownload} aria-label={'Download ' + attachment.name}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4" />
          </svg>
        </button>
      </div>
      <dialog ref={dialog} className="chat-image-lightbox" aria-label="Image preview" onCancel={(e) => { e.preventDefault(); setExpanded(false); }}>
        <header>
          <span>{attachment.name}</span>
          <button type="button" onClick={onDownload}>Download</button>
          <button type="button" aria-label="Close preview" onClick={() => setExpanded(false)}>×</button>
        </header>
        {expanded && url ? <img src={url} alt={attachment.name} /> : null}
      </dialog>
    </div>
  );
}
