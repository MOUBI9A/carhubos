const MAX_SIDE = 1600;

/**
 * Makes a phone photo small enough to send and to load fast. Drawing it again also removes
 * what phones hide in a photo, for example the place where it was taken.
 */
export async function shrinkPhoto(file: File, side = MAX_SIDE): Promise<File> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This photo cannot be opened. Use a JPG or PNG photo.');
  }
  const k = Math.min(1, side / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * k);
  canvas.height = Math.round(picture.height * k);
  const ctx = canvas.getContext('2d')!;
  // A logo without a background stays clean on white.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.86));
  if (!blob) throw new Error('This photo cannot be opened. Use a JPG or PNG photo.');
  return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
}

export function photoForm(file: File): FormData {
  const form = new FormData();
  form.append('file', file);
  return form;
}
