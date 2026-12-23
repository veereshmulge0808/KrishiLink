import React, { useRef, useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';

interface ProfilePhotoProps {
  /** Until every screen has moved to the new look */
  emoji?: string;
  userId: string;
  name: string;
  isKn?: boolean;
}

const MAX_SIDE = 320;

/** Shrinks the picture so it fits in the browser's small storage. */
async function shrink(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** Profile picture kept on this device only, separately for each user. */
export const ProfilePhoto: React.FC<ProfilePhotoProps> = ({ userId, name, isKn }) => {
  const storageKey = `krishilink_photo_${userId}`;
  const input = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState(() => localStorage.getItem(storageKey) ?? '');
  const [failed, setFailed] = useState(false);

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const picture = await shrink(file);
      localStorage.setItem(storageKey, picture);
      setPhoto(picture);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };

  const remove = () => {
    localStorage.removeItem(storageKey);
    setPhoto('');
  };

  return (
    <div className="shrink-0 text-center">
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={handleFile} />
      <button
        type="button"
        onClick={() => input.current?.click()}
        aria-label={isKn ? 'ಫೋಟೋ ಬದಲಾಯಿಸಿ' : 'Change photo'}
        className="relative h-20 w-20 rounded-2xl bg-primary text-sign-400 flex items-center justify-center text-4xl"
      >
        {photo ? <img src={photo} alt={name} className="h-full w-full object-cover rounded-2xl" /> : <span className="lettered">{name.trim().charAt(0).toUpperCase()}</span>}
        <span className="absolute -bottom-1.5 -right-1.5 bg-slate-900 text-white p-1.5 rounded-full shadow">
          <Camera className="h-3.5 w-3.5" />
        </span>
      </button>
      {photo && (
        <button type="button" onClick={remove} className="mt-2 text-xs font-bold text-red-600 inline-flex items-center gap-1">
          <Trash2 className="h-3 w-3" />
          {isKn ? 'ತೆಗೆಯಿರಿ' : 'Remove'}
        </button>
      )}
      {failed && <p role="alert" className="mt-2 text-xs text-red-600 w-24">{isKn ? 'ಈ ಚಿತ್ರ ಬಳಸಲಾಗದು' : 'Could not use this picture'}</p>}
    </div>
  );
};
