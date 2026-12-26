import type { ProductPricing } from "./price.types.js";
import {
  findBranchPrices,
  findDiscountGroupBranchPrices,
  findMainBranch,
  type DiscountGroupBranchPriceRecord,
} from "./price.repository.js";

type ProductPriceBase = {
  RowID: number;
  SalePrice: number;
  DiscountPrice: number | null;
  ConsumerPrice: number | null;
};

type PricingOptions = {
  branchId?: number;
  /** Retained for API compatibility; storefront pricing does not use price-type IDs. */
  salePriceTypeId?: number;
};

function normalizeDiscount(salePrice: number, discountPrice: number | null) {
  if (
    discountPrice == null ||
    !Number.isFinite(discountPrice) ||
    discountPrice <= 0 ||
    discountPrice >= salePrice
  ) {
    return null;
  }
  return discountPrice;
}

function roundMoney(value: number) {
  return Math.round(value * 10000) / 10000;
}

function toFiniteNumber(value: number | null) {
  return value != null && Number.isFinite(value) ? value : null;
}

/**
 * Resolves the branch price stored for a good in DiscountGroupBranchGoods.
 * The stored "new price" wins. Otherwise the branch discount is derived the
 * same way the POS reads it: a percentage of the regular sale price, or an
 * absolute discount amount.
 */
function resolveDiscountGroupBranchPrice(
  salePrice: number,
  record: DiscountGroupBranchPriceRecord,
): { salePrice: number; consumerPrice: number | null } | null {
  const newPrice = toFiniteNumber(record.newPrice);
  const newConsumerPrice = toFiniteNumber(record.newConsumerPrice);
  const consumerPrice =
    newConsumerPrice != null && newConsumerPrice > 0 ? newConsumerPrice : null;

  if (newPrice != null && newPrice > 0) {
    return { salePrice: roundMoney(newPrice), consumerPrice };
  }

  const discountPercent = toFiniteNumber(record.discountPercent);
  if (discountPercent != null && discountPercent !== 0) {
    const discountedPrice = salePrice - (salePrice * discountPercent) / 100;
    return {
      salePrice: roundMoney(Math.max(0, discountedPrice)),
      consumerPrice,
    };
  }

  const discountPrice = toFiniteNumber(record.discountPrice);
  if (discountPrice != null && discountPrice !== 0) {
    return {
      salePrice: roundMoney(Math.max(0, salePrice - discountPrice)),
      consumerPrice,
    };
  }

  return null;
}

function buildPricing(
  base: ProductPriceBase,
  values: {
    salePrice: number;
    consumerPrice: number | null;
    branchId: number | null;
    /**
     * When explicitly provided, this value is used instead of the good's
     * default DiscountPrice. Pass null to hide the default price/discount.
     */
    discountPrice?: number | null;
  },
): ProductPricing {
  const salePrice = values.salePrice;
  const consumerPrice = values.consumerPrice;
  const defaultDiscount =
    values.discountPrice === undefined
      ? base.DiscountPrice == null
        ? null
        : Number(base.DiscountPrice)
      : values.discountPrice;
  const discountPrice = normalizeDiscount(salePrice, defaultDiscount);
  const finalPrice = discountPrice ?? salePrice;
  const hasDiscount = discountPrice !== null;

  return {
    salePrice,
    consumerPrice,
    discountPrice,
    finalPrice,
    hasDiscount,
    discountPercent: hasDiscount
      ? Number((((salePrice - finalPrice) / salePrice) * 100).toFixed(2))
      : null,
    branchId: values.branchId,
    priceType: null,
  };
}

export async function resolveStorefrontBranchId(
  branchId?: number,
): Promise<number | undefined> {
  if (branchId != null && Number.isSafeInteger(branchId) && branchId > 0) {
    return branchId;
  }

  const mainBranch = await findMainBranch();
  return mainBranch?.id;
}

/**
 * Storefront products are selected by branchId.
 *
 * The branch price is resolved from DiscountGroupBranch -> the selected
 * branch's goods in DiscountGroupBranchGoods. When the good exists in that
 * group, its new price is shown instead of the default Good price. If the
 * group has no entry for a good (or the branch has no active group), a
 * branch-specific GoodBranchPrice is used as before, otherwise the product's
 * own SalePrice is used.
 * This deliberately has no dependency on SalePriceType or
 * SiteBranchConfig.SalePriceType_ID.
 */
export async function resolveProductsPricing(
  products: ProductPriceBase[],
  options: PricingOptions = {},
): Promise<Map<number, ProductPricing>> {
  if (products.length === 0) return new Map();

  const branchId =
    options.branchId != null &&
    Number.isSafeInteger(options.branchId) &&
    options.branchId > 0
      ? options.branchId
      : null;

  const goodIds = products.map((product) => product.RowID);

  let branchPrices: Awaited<ReturnType<typeof findBranchPrices>> = [];
  let discountGroupPrices: Awaited<
    ReturnType<typeof findDiscountGroupBranchPrices>
  > = [];
  if (branchId != null) {
    [branchPrices, discountGroupPrices] = await Promise.all([
      findBranchPrices(goodIds, branchId),
      findDiscountGroupBranchPrices(goodIds, branchId),
    ]);
  }

  const branchPricesByGoodId = new Map(
    branchPrices.map((row) => [row.goodId, row]),
  );
  const discountGroupPricesByGoodId = new Map(
    discountGroupPrices.map((row) => [row.goodId, row]),
  );

  const result = new Map<number, ProductPricing>();
  for (const product of products) {
    const baseSalePrice = Number(product.SalePrice ?? 0);

    const discountGroupPrice = discountGroupPricesByGoodId.get(product.RowID);
    const branchOverride =
      discountGroupPrice == null
        ? null
        : resolveDiscountGroupBranchPrice(baseSalePrice, discountGroupPrice);

    if (branchOverride != null) {
      result.set(
        product.RowID,
        buildPricing(product, {
          salePrice: branchOverride.salePrice,
          consumerPrice: branchOverride.consumerPrice,
          branchId,
          // The branch price is the final price for this branch, so the
          // default Good price and discount must not be displayed.
          discountPrice: null,
        }),
      );
      continue;
    }

    const branchPrice = branchPricesByGoodId.get(product.RowID);
    const branchSalePrice =
      branchPrice?.salePrice != null &&
      Number.isFinite(branchPrice.salePrice) &&
      branchPrice.salePrice > 0
        ? branchPrice.salePrice
        : null;

    const salePrice = branchSalePrice ?? baseSalePrice;
    const consumerPrice =
      branchPrice?.consumerPrice != null &&
      Number.isFinite(branchPrice.consumerPrice)
        ? branchPrice.consumerPrice
        : product.ConsumerPrice == null
          ? null
          : Number(product.ConsumerPrice);

    result.set(
      product.RowID,
      buildPricing(product, {
        salePrice,
        consumerPrice,
        branchId,
      }),
    );
  }

  return result;
}

export async function resolveProductPricing(
  product: ProductPriceBase,
  options: PricingOptions = {},
): Promise<ProductPricing> {
  const pricing = await resolveProductsPricing([product], options);
  return pricing.get(product.RowID)!;
}
