import { prisma } from "../../lib/prisma.js";
import type { ProductImage } from "./product-image.types.js";

const productImageSelect = {
  RowID: true,
  Good_ID: true,
  ImageUrl: true,
  Alt: true,
  DefaultImage: true,
} as const;

function mapImage(image: {
  RowID: bigint;
  ImageUrl: string | null;
  Alt: string | null;
  DefaultImage: boolean | null;
}): ProductImage {
  return {
    id: Number(image.RowID),
    url: image.ImageUrl,
    alt: image.Alt,
    isDefault: image.DefaultImage ?? false,
  };
}

export async function findProductImages(
  goodId: number,
): Promise<ProductImage[]> {
  const images = await prisma.goodImagesWeb.findMany({
    where: {
      Good_ID: goodId,
    },
    select: productImageSelect,
    orderBy: [
      { DefaultImage: "desc" },
      { RowID: "asc" },
    ],
  });

  return images.map(mapImage);
}

/**
 * Loads images for many products in a single query to avoid N+1 requests.
 */
export async function findProductImagesMap(
  goodIds: number[],
): Promise<Map<number, ProductImage[]>> {
  const imagesByProduct = new Map<number, ProductImage[]>();
  if (goodIds.length === 0) return imagesByProduct;

  const images = await prisma.goodImagesWeb.findMany({
    where: {
      Good_ID: { in: goodIds },
    },
    select: productImageSelect,
    orderBy: [
      { DefaultImage: "desc" },
      { RowID: "asc" },
    ],
  });

  for (const image of images) {
    if (image.Good_ID == null) continue;
    const list = imagesByProduct.get(image.Good_ID) ?? [];
    list.push(mapImage(image));
    imagesByProduct.set(image.Good_ID, list);
  }

  return imagesByProduct;
}
