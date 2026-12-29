import { useEffect, useState } from 'react';
import { getDefaultPhoneImage, getIphoneImage } from '../config/phoneImages';
import { getOptimizedCloudinaryUrl } from '../utils/cloudinaryUrl';

// Older catalog rows reference root-level Cloudinary copies of our bundled
// iPhone artwork (e.g. iphone-11_abcd12.avif). Use the canonical local asset
// directly. Images inside folders, including managed admin uploads, are kept.
function isLegacyModelCopy(source, localImage) {
  if (!localImage || !source) return false;
  try {
    const url = new URL(source);
    if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com') return false;
    const marker = '/image/upload/';
    const markerIndex = url.pathname.indexOf(marker);
    if (markerIndex === -1) return false;
    const segments = url.pathname.slice(markerIndex + marker.length).split('/');
    const versionIndex = segments.findIndex((segment) => /^v[0-9]+$/.test(segment));
    // Only recognize root-level public IDs. A folder following the version
    // means the image may be an intentional custom upload.
    if (versionIndex >= 0 ? versionIndex !== segments.length - 2 : segments.length !== 1) return false;
    const filename = segments.at(-1);
    const suffixIndex = filename.indexOf('_');
    if (suffixIndex <= 0 || !filename.slice(suffixIndex + 1).includes('.')) return false;
    const normalize = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
    const localName = localImage.split('/').at(-1).split('.')[0];
    return normalize(filename.slice(0, suffixIndex)) === normalize(localName);
  } catch {
    return false;
  }
}

export function getPhoneImageCandidates({ coverImage, model } = {}, width = 900) {
  const cloudinaryImage = typeof coverImage === 'string' ? coverImage.trim() : '';
  const localImage = getIphoneImage(model);
  const candidates = [
    cloudinaryImage && cloudinaryImage !== getDefaultPhoneImage() && !isLegacyModelCopy(cloudinaryImage, localImage)
      ? getOptimizedCloudinaryUrl(cloudinaryImage, width) : null,
    localImage,
  ];
  return [...new Set(candidates.filter((source) => typeof source === 'string' && source.trim()))];
}

// A deleted/unavailable Cloudinary asset can appear on many rows. Avoid
// requesting the same failed URL on every navigation or component remount.
// Expiration allows a repaired asset (or a temporary outage) to recover.
const failedRemoteImages = new Map();
const REMOTE_FAILURE_TTL_MS = 5 * 60 * 1000;
const MAX_FAILED_REMOTE_IMAGES = 256;

export function rememberPhoneImageFailure(source, now = Date.now()) {
  if (typeof source !== 'string' || !source.startsWith('https://res.cloudinary.com/')) return;
  failedRemoteImages.delete(source);
  failedRemoteImages.set(source, now + REMOTE_FAILURE_TTL_MS);
  if (failedRemoteImages.size > MAX_FAILED_REMOTE_IMAGES) {
    failedRemoteImages.delete(failedRemoteImages.keys().next().value);
  }
}

export function getNextPhoneImageSource(candidates, failedSources = [], now = Date.now()) {
  return candidates.find((source) => {
    const retryAt = failedRemoteImages.get(source);
    return !failedSources.includes(source) && !(retryAt > now);
  }) || null;
}

export default function PhoneCatalogImage({ model, coverImage, label, width = 900, className = 'h-16 w-14 object-contain', showUnavailableLabel = false }) {
  const candidates = getPhoneImageCandidates({ coverImage, model }, width);
  const candidateKey = `${coverImage || ''}\u0000${model || ''}`;
  const [failedSources, setFailedSources] = useState([]);
  const source = getNextPhoneImageSource(candidates, failedSources);
  const alt = label || model || 'Phone';

  useEffect(() => {
    setFailedSources([]);
  }, [candidateKey]);

  if (!source) {
    const placeholder = (
      <svg className={showUnavailableLabel ? 'h-20 w-16 text-gray-400' : className} viewBox="0 0 48 64" fill="none" role="img" aria-label={`${alt} image unavailable`}>
        <rect x="10" y="3" width="28" height="58" rx="5" stroke="currentColor" strokeWidth="3" />
        <rect x="14" y="10" width="20" height="40" rx="2" fill="currentColor" opacity="0.2" />
        <circle cx="24" cy="55" r="2" fill="currentColor" />
      </svg>
    );
    return showUnavailableLabel ? (
      <div className="flex flex-col items-center justify-center gap-2 text-sm font-medium text-gray-600">
        {placeholder}
        <span>Image unavailable</span>
      </div>
    ) : placeholder;
  }

  return (
    <img
      src={source}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      onError={() => {
        rememberPhoneImageFailure(source);
        setFailedSources((current) => current.includes(source) ? current : [...current, source]);
      }}
    />
  );
}
