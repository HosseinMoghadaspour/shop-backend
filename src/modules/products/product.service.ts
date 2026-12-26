import {
  findProductByCode,
  findSimilarProducts,
  findProductById,
  findProducts,
  getAmazingProducts as findAmazingProducts,
  getNewProducts as findNewProducts,
  findBestSellingProductIds,
  type ProductFilters,
} from "./product.repository.js";
import { resolveStorefrontBranchId } from "../pricing/price.service.js";

type PriceOptions = Pick<ProductFilters, "branchId" | "salePriceTypeId">;

async function withStorefrontBranch(
  options: PriceOptions = {},
): Promise<PriceOptions> {
  const branchId = await resolveStorefrontBranchId(options.branchId);
  return { ...options, branchId };
}

export async function getProducts(filters: ProductFilters) {
  const branchId = await resolveStorefrontBranchId(filters.branchId);
  const result = await findProducts({ ...filters, branchId });
  return {
    items: result.items,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total: result.total,
      totalPages: Math.ceil(result.total / filters.limit),
    },
  };
}

export async function getProductById(id: number, options: PriceOptions = {}) {
  return findProductById(id, await withStorefrontBranch(options));
}

export async function getSimilarProducts(
  id: number,
  limit = 10,
  options: PriceOptions = {},
) {
  return findSimilarProducts(id, limit, await withStorefrontBranch(options));
}

export async function getProductByCode(
  code: string,
  options: PriceOptions = {},
) {
  return findProductByCode(code, await withStorefrontBranch(options));
}

export async function getAmazingProducts(
  limit = 12,
  options: PriceOptions = {},
) {
  return findAmazingProducts(limit, await withStorefrontBranch(options));
}

export async function getNewProducts(limit = 12, options: PriceOptions = {}) {
  return findNewProducts(limit, await withStorefrontBranch(options));
}

export async function getBestSellingProducts(
  limit = 12,
  options: PriceOptions = {},
) {
  const resolvedOptions = await withStorefrontBranch(options);
  const ids = await findBestSellingProductIds(limit);
  const products = await Promise.all(
    ids.map((id) => findProductById(id, resolvedOptions)),
  );
  return products.filter((product) => product !== null);
}
