import { useEffect, useState } from 'react';
import { getDefaultPhoneImage, getIphoneImage } from '../config/phoneImages';
import { getOptimizedCloudinaryUrl } from '../utils/cloudinaryUrl';

export function getPhoneImageCandidates({ coverImage, model } = {}, width = 900) {
  const cloudinaryImage = typeof coverImage === 'string' ? coverImage.trim() : '';
  const candidates = [
    cloudinaryImage && cloudinaryImage !== getDefaultPhoneImage() ? getOptimizedCloudinaryUrl(cloudinaryImage, width) : null,
    getIphoneImage(model),
  ];
  return [...new Set(candidates.filter((source) => typeof source === 'string' && source.trim()))];
}

export function getNextPhoneImageSource(candidates, failedSources = []) {
  return candidates.find((source) => !failedSources.includes(source)) || null;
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
      onError={() => setFailedSources((current) => current.includes(source) ? current : [...current, source])}
    />
  );
}
