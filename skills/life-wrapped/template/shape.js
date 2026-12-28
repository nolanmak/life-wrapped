"use strict";
/** The frame a picture gets. Very wide ones are banners: never cropped. */
function frameShape(width, height) {
  const ratio = width / height, banner = ratio > 2.4;
  return { ratio: banner ? ratio : Math.max(0.5625, Math.min(1.6, ratio)), banner };
}
