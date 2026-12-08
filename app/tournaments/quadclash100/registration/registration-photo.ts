export const PHOTO_CROP_SIZE = 176;

export type PhotoDimensions = { width: number; height: number };
export type CropOffset = { x: number; y: number };

export function getCropGeometry(
  dimensions: PhotoDimensions,
  zoom: number,
  offset: CropOffset
) {
  const scale =
    Math.max(
      PHOTO_CROP_SIZE / dimensions.width,
      PHOTO_CROP_SIZE / dimensions.height
    ) * zoom;
  const width = dimensions.width * scale;
  const height = dimensions.height * scale;
  const maxOffsetX = Math.max(0, (width - PHOTO_CROP_SIZE) / 2);
  const maxOffsetY = Math.max(0, (height - PHOTO_CROP_SIZE) / 2);
  const x = Math.min(maxOffsetX, Math.max(-maxOffsetX, offset.x));
  const y = Math.min(maxOffsetY, Math.max(-maxOffsetY, offset.y));

  return {
    scale,
    width,
    height,
    maxOffsetX,
    maxOffsetY,
    left: (PHOTO_CROP_SIZE - width) / 2 + x,
    top: (PHOTO_CROP_SIZE - height) / 2 + y,
  };
}

export async function createCroppedPhoto(
  image: HTMLImageElement,
  originalFile: File,
  dimensions: PhotoDimensions,
  zoom: number,
  offset: CropOffset,
  maxBytes: number
) {
  if (!image.complete || image.naturalWidth === 0) {
    await image.decode();
  }
  if (maxBytes <= 0) {
    throw new Error("Your registration details are too large to submit. Please check the form.");
  }

  const geometry = getCropGeometry(dimensions, zoom, offset);
  const sourceX = -geometry.left / geometry.scale;
  const sourceY = -geometry.top / geometry.scale;
  const sourceSize = PHOTO_CROP_SIZE / geometry.scale;
  const canvas = document.createElement("canvas");
  let outputSize = Math.max(1, Math.round(sourceSize));

  while (true) {
    canvas.width = outputSize;
    canvas.height = outputSize;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Your browser could not prepare the cropped photo.");
    }
    context.drawImage(
      image, sourceX, sourceY, sourceSize, sourceSize,
      0, 0, outputSize, outputSize
    );

    const qualities = originalFile.type === "image/jpeg"
      ? [1, 0.92, 0.82, 0.72, 0.62]
      : [undefined];
    let blob: Blob | undefined;
    for (const quality of qualities) {
      blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => {
          if (!result || result.size === 0 || result.type !== originalFile.type) {
            reject(new Error("Could not prepare this photo. Please choose another JPG or PNG."));
            return;
          }
          resolve(result);
        }, originalFile.type, quality);
      });
      if (blob.size <= maxBytes) {
        return new File([blob], originalFile.name, { type: blob.type });
      }
    }

    if (!blob || outputSize === 1) {
      throw new Error("Your photo could not be made small enough to submit. Please choose another.");
    }
    outputSize = Math.max(1, Math.floor(
      outputSize * Math.min(0.85, Math.sqrt(maxBytes / blob.size) * 0.9)
    ));
  }
}
