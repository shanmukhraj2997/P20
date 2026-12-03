export const ALLOWED_SLIP_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png'];
export const ALLOWED_SLIP_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
export const MAX_SLIP_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

export function validateSlipFile(file) {
  if (!file) {
    return { valid: false, error: 'Official signed permission document (PDF, JPG, PNG) is mandatory.' };
  }
  if (typeof file.size === 'number' && file.size <= 0) {
    return { valid: false, error: 'Selected file is empty.' };
  }
  if (typeof file.size === 'number' && file.size > MAX_SLIP_FILE_SIZE_BYTES) {
    return { valid: false, error: 'File size exceeds the 10MB maximum limit.' };
  }
  const fileName = (file.name || '').toLowerCase();
  const hasValidExt = ALLOWED_SLIP_EXTENSIONS.some((ext) => fileName.endsWith(ext));
  const mime = (file.type || '').toLowerCase();
  const hasValidMime = !mime || ALLOWED_SLIP_MIME_TYPES.includes(mime);

  if (!hasValidExt || !hasValidMime) {
    return {
      valid: false,
      error: 'Unsupported document format. Allowed formats: PDF, JPG, JPEG, PNG.',
    };
  }
  return { valid: true };
}

export function formatCameraError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera permission was denied. Please allow camera access in your browser settings or upload a document file below.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No accessible camera device was detected on this device. Please upload a scanned image or PDF instead.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Camera is currently in use by another application. Close the other app or use normal file upload.';
  }
  return err?.message || 'Unable to access device camera. Please use file upload instead.';
}
