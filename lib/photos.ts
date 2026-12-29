// Every photo has a large copy (product page) and a small one (lists and cards).
// Suppliers' photos: "<name>-large.jpg" and "<name>-small.jpg" in Supabase Storage.
// Sample photos: public/samples/<name>.jpg and public/samples/small/<name>.webp.
// To move photos to another host (Cloudflare R2, say), change this file, preparePhotoUpload
// and saveProduct in app/actions/supplier.ts, then copy the files over.
export const PHOTO_BUCKET = "product-images";
export const largeFile = (name: string) => `${name}-large.jpg`;
export const smallFile = (name: string) => `${name}-small.jpg`;

export function smallPhoto(src: string) {
  return src.replace(/^\/samples\/([\w-]+)\.jpg$/, "/samples/small/$1.webp").replace(/-large\.jpg$/, "-small.jpg");
}
