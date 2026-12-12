import { useState } from 'react';
import { getAccessToken, api } from '../api/client';
import { Button } from './ui';

type Item = { file: File; preview: string; progress: number; state: 'ready' | 'uploading' | 'done' | 'error'; message: string };

export function MediaUploader({ listingId }: { listingId: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const uploadedCount = items.filter((item) => item.state === 'done').length;

  async function submitListing() {
    setSubmitting(true);
    setNote('');
    try {
      await api(`/listings/${listingId}/submit`, { method: 'POST' });
      setSubmitted(true);
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'The listing could not be submitted yet.');
    } finally {
      setSubmitting(false);
    }
  }

  function addFiles(files: FileList | File[]) {
    const next = Array.from(files).filter((file) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= 8 * 1024 * 1024);
    const rejected = Array.from(files).length - next.length;
    if (rejected) setNote('Choose JPEG, PNG or WebP photographs under 8 MB each.');
    setItems((current) => {
      const remaining = Math.max(0, 1 - current.length);
      if (next.length > remaining) setNote('A listing uses one photograph of this animal.');
      const accepted = next.slice(0, remaining);
      return [
        ...current,
        ...accepted.map((file) => ({ file, preview: URL.createObjectURL(file), progress: 0, state: 'ready' as const, message: '' })),
      ];
    });
    setSubmitted(false);
  }

  async function rotate(index: number) {
    const item = items[index];
    const image = await loadImage(item.preview);
    const canvas = document.createElement('canvas');
    canvas.width = image.height;
    canvas.height = image.width;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(Math.PI / 2);
    context.drawImage(image, -image.width / 2, -image.height / 2);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) return;
    const file = new File([blob], item.file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
    const preview = URL.createObjectURL(file);
    setItems((current) => current.map((entry, i) => i === index ? { ...entry, file, preview, state: 'ready', progress: 0 } : entry));
  }

  function upload(index: number) {
    if (items[index].state === 'uploading' || items[index].state === 'done') return;
    const item = items[index];
    const body = new FormData();
    body.append('file', item.file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/v1/listings/${listingId}/media`);
    xhr.setRequestHeader('x-petlov-client', 'web');
    const token = getAccessToken();
    if (token) xhr.setRequestHeader('authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      const progress = Math.round((event.loaded / event.total) * 100);
      setItems((current) => current.map((entry, i) => i === index ? { ...entry, progress, state: 'uploading' } : entry));
    };
    xhr.onload = () => {
      const ok = xhr.status >= 200 && xhr.status < 300;
      setItems((current) => current.map((entry, i) => i === index ? {
        ...entry,
        state: ok ? 'done' : 'error',
        progress: ok ? 100 : entry.progress,
        message: ok ? 'Received. Review is separate from this upload.' : 'The photograph was not stored.',
      } : entry));
    };
    xhr.onerror = () => {
      setItems((current) => current.map((entry, i) => i === index ? { ...entry, state: 'error', message: 'The upload stopped. You can try again.' } : entry));
    };
    setItems((current) => current.map((entry, i) => i === index ? { ...entry, state: 'uploading', progress: 0 } : entry));
    xhr.send(body);
  }

  return (
    <div
      className="uploader"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => { event.preventDefault(); addFiles(event.dataTransfer.files); }}
    >
      <h3>Photographs of this animal</h3>
      <p>Upload one clear, recent photograph of the actual animal in this listing. Do not use stock images, catalogue reference photographs or photographs of a different animal.</p>
      <p className="caption">{items.length}/1 photograph selected · {uploadedCount}/1 uploaded</p>
      <label className="btn ghost">
        Add photograph
        <input hidden type="file" accept="image/jpeg,image/png,image/webp" disabled={items.length >= 1} onChange={(event) => { if (event.target.files) addFiles(event.target.files); event.currentTarget.value = ''; }} />
      </label>
      {note ? <p className="error">{note}</p> : null}
      <div className="preview-row">
        {items.map((item, index) => (
          <div className="preview" key={item.preview}>
            <img src={item.preview} alt="" width={120} height={90} />
            <div className="bar"><span style={{ width: `${item.progress}%` }} /></div>
            <p className="caption">Animal photograph · {item.state} {item.message}</p>
            <Button type="button" tone="quiet" onClick={() => rotate(index)}>Rotate</Button>
            <Button type="button" tone="quiet" onClick={() => setItems((current) => current.filter((_, i) => i !== index))}>Remove</Button>
            <Button type="button" pending={item.state === 'uploading'} onClick={() => upload(index)}>{item.state === 'error' ? 'Retry' : 'Upload'}</Button>
          </div>
        ))}
      </div>
      <div className="uploader-submit">
        <Button type="button" pending={submitting} disabled={uploadedCount !== 1 || submitted || items.some((item) => item.state !== 'done')} onClick={submitListing}>
          {submitted ? 'Submitted for review' : 'Submit animal for review'}
        </Button>
        <p className="caption">Submit the listing when its single animal photograph has uploaded.</p>
      </div>
    </div>
  );
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image'));
    image.src = src;
  });
}
