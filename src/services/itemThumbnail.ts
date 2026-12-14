// Only build-generated public catalogue artwork has a thumbnail.
// Private media and URLs from the campaign retain their existing access checks.
const thumbnails: Record<string,string> = typeof import.meta.env === 'undefined' ? {} : import.meta.env.ITEM_THUMBNAILS ?? {};
export function itemThumbnail(src: string) {
  return Object.hasOwn(thumbnails, src) ? thumbnails[src] : src;
}
