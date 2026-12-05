export function getOptimizedCloudinaryUrl(imageUrl, width = 900) {
  if (typeof imageUrl !== 'string') return imageUrl;
  let parsedUrl;
  try {
    parsedUrl = new URL(imageUrl);
  } catch {
    return imageUrl;
  }
  if (parsedUrl.hostname !== 'res.cloudinary.com' || parsedUrl.protocol !== 'https:') return imageUrl;

  const uploadMarker = '/image/upload/';
  const markerIndex = parsedUrl.pathname.indexOf(uploadMarker);
  if (markerIndex === -1) return imageUrl;

  const pathAfterUpload = parsedUrl.pathname.slice(markerIndex + uploadMarker.length);
  const firstSegment = pathAfterUpload.split('/')[0];
  if (/\b(?:f_auto|q_auto)\b/.test(firstSegment)) return imageUrl;

  parsedUrl.pathname = `${parsedUrl.pathname.slice(0, markerIndex + uploadMarker.length)}f_auto,q_auto,c_limit,w_${width}/${pathAfterUpload}`;
  return parsedUrl.toString();
}
