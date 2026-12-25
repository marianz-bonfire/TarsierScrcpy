const clamp01 = (value) => Math.min(1, Math.max(0, value));

/**
 * Map a client position to normalized (0-1) content coordinates.
 *
 * Content such as a <video> may be letterboxed inside its element
 * (`object-fit: contain`), so the bars are removed before normalizing.
 */
export function clientToNormalized(clientX, clientY, rect, contentWidth, contentHeight) {
  let { left, top, width, height } = rect;
  if (contentWidth > 0 && contentHeight > 0 && width > 0 && height > 0) {
    const scale = Math.min(width / contentWidth, height / contentHeight);
    const shownWidth = contentWidth * scale;
    const shownHeight = contentHeight * scale;
    left += (width - shownWidth) / 2;
    top += (height - shownHeight) / 2;
    width = shownWidth;
    height = shownHeight;
  }
  return {
    x: width > 0 ? clamp01((clientX - left) / width) : 0,
    y: height > 0 ? clamp01((clientY - top) / height) : 0,
  };
}
