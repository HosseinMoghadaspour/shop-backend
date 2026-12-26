import { prisma } from "../../lib/prisma.js";
import { Prisma } from "../../generated/prisma/client.js";
import type { Product, ProductStockInfo } from "./product.types.js";
import {
  findProductImages,
  findProductImagesMap,
} from "./product-image.repository.js";
import {
  resolveProductsPricing,
  resolveProductPricing,
} from "../pricing/price.service.js";

export interface ProductFilters {
  search?: string;
  categoryId?: number;
  categoryIds?: number[];
  brandId?: number;
  producerId?: number;
  minPrice?: number;
  maxPrice?: number;
  isSpecialSale?: boolean;
  amazingSale?: boolean;
  branchId?: number;
  salePriceTypeId?: number;
  page: number;
  limit: number;
}

const productSelect = {
  RowID: true,
  GoodCategory_ID: true,
  RowCode: true,
  RowName: true,
  RowNameEN: true,
  RowNameAlias: true,
  SalePrice: true,
  DiscountPrice: true,
  ConsumerPrice: true,
  IsActive: true,
  RowDesc: true,
  FirstStock: true,
  OrderPoint: true,
  IsHasSize: true,
  Producers_ID: true,
  BrandID: true,
  IsShowInOnlineShop: true,
  BriefDescription: true,
  FullDescription: true,
  IsSpecialSale: true,
  AmazingSale: true,
  IsNewProduct: true,
  IsBestSelling: true,
  MinOrderSite: true,
  MaxOrderSite: true,
  MinSiteShow: true,
  width: true,
  height: true,
  Length: true,
  Weight: true,
  ShowInCofferMenu: true,
  InsertServerDateTime: true,
  UpdateServerDateTime: true,
  MDate: true,
  Main_MeasureUnit_ID: true,
  Default_MeasureUnit_ID: true,
  MeasureUnit_Good_Default_MeasureUnit_IDToMeasureUnit: {
    select: {
      RowID: true,
      RowName: true,
      WeightOrAmount: true,
    },
  },
} as const;

type ProductRow = Prisma.GoodGetPayload<{ select: typeof productSelect }>;

type PublicProductBase = Omit<Product, "images" | "pricing">;

type ProductStockViewRow = {
  ID: number;
  ProductBarcode: string | null;
  ProductName: string | null;
  LatinProductName: string | null;
  ProductNickName: string | null;
  Quantity: unknown;
  Warehouse_ID: number | null;
  FinancialYear_ID: number | null;
  financialid: number | null;
  Warehouse: string | null;
  SmallestUnit: string | null;
  CategoryName: string | null;
  Branch_ID: number | null;
  SpecialCategory: boolean | null;
  IMG_1: Buffer | null;
  TaxCode: string | null;
  TaxName: string | null;
  TaxPercent: unknown;
  TaxPercentGroup: unknown;
  TaxGroupGood_ID: number | null;
  freesaleprice: unknown;
  MID: unknown;
  MID2: unknown;
  Point: unknown;
  MinOrder: unknown;
  Weight: unknown;
  QuantityInBox: string | null;
  width: unknown;
  height: unknown;
  Length: unknown;
};

function decimalToNumber(value: unknown): number | null {
  if (value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function mapProduct(product: ProductRow): PublicProductBase {
  return {
    id: product.RowID,
    code: product.RowCode,
    name: product.RowName,
    nameEn: product.RowNameEN,
    alias: product.RowNameAlias,
    categoryId: product.GoodCategory_ID,
    brandId: product.BrandID,
    producerId:
      product.Producers_ID == null ? null : Number(product.Producers_ID),
    salePrice: Number(product.SalePrice),
    discountPrice: decimalToNumber(product.DiscountPrice),
    consumerPrice: decimalToNumber(product.ConsumerPrice),
    isActive: product.IsActive,
    isShowInOnlineShop: product.IsShowInOnlineShop ?? false,
    briefDescription: product.BriefDescription,
    fullDescription: product.FullDescription,
    description: product.RowDesc,
    isSpecialSale: product.IsSpecialSale ?? false,
    amazingSale: product.AmazingSale ?? false,
    isNewProduct: product.IsNewProduct ?? false,
    isBestSelling: product.IsBestSelling ?? false,
    minOrder: decimalToNumber(product.MinOrderSite),
    maxOrder: decimalToNumber(product.MaxOrderSite),
    minShow: decimalToNumber(product.MinSiteShow),
    stock: Number(product.FirstStock ?? 0),
    orderPoint: product.OrderPoint == null ? null : Number(product.OrderPoint),
    isHasSize: product.IsHasSize ?? false,
    width: product.width == null ? null : Number(product.width),
    height: product.height == null ? null : Number(product.height),
    length: product.Length == null ? null : Number(product.Length),
    weight: product.Weight == null ? null : Number(product.Weight),
    mainMeasureUnitId: product.Main_MeasureUnit_ID || null,
    measureUnitId: product.Default_MeasureUnit_ID || null,
    unit: product.MeasureUnit_Good_Default_MeasureUnit_IDToMeasureUnit
      ? {
          id: product.MeasureUnit_Good_Default_MeasureUnit_IDToMeasureUnit
            .RowID,
          name: product.MeasureUnit_Good_Default_MeasureUnit_IDToMeasureUnit
            .RowName,
          weightOrAmount:
            product.MeasureUnit_Good_Default_MeasureUnit_IDToMeasureUnit
              .WeightOrAmount ?? null,
        }
      : null,
    showInCofferMenu: product.ShowInCofferMenu ?? false,
    createdAt: product.InsertServerDateTime,
    updatedAt: product.UpdateServerDateTime,
    stockInfo: [],
  };
}

function mapProductStockInfo(row: ProductStockViewRow): ProductStockInfo {
  return {
    barcode: row.ProductBarcode,
    productName: row.ProductName,
    latinProductName: row.LatinProductName,
    productNickName: row.ProductNickName,
    quantity: Number(row.Quantity ?? 0),
    warehouseId: row.Warehouse_ID,
    financialYearId: row.FinancialYear_ID,
    financialId: row.financialid,
    warehouse: row.Warehouse,
    smallestUnit: row.SmallestUnit,
    categoryName: row.CategoryName,
    branchId: row.Branch_ID,
    specialCategory: row.SpecialCategory,
    image: row.IMG_1 ? row.IMG_1.toString("base64") : null,
    taxCode: row.TaxCode,
    taxName: row.TaxName,
    taxPercent: decimalToNumber(row.TaxPercent),
    taxPercentGroup: decimalToNumber(row.TaxPercentGroup),
    taxGroupGoodId: row.TaxGroupGood_ID,
    freeSalePrice: decimalToNumber(row.freesaleprice),
    mid: decimalToNumber(row.MID),
    mid2: decimalToNumber(row.MID2),
    maxPoint: decimalToNumber(row.Point),
    minOrder: decimalToNumber(row.MinOrder),
    weight: decimalToNumber(row.Weight),
    quantityInBox: row.QuantityInBox,
    width: decimalToNumber(row.width),
    height: decimalToNumber(row.height),
    length: decimalToNumber(row.Length),
  };
}

async function findProductsStockInfo(
  productIds: number[],
  branchId?: number,
): Promise<Map<number, ProductStockInfo[]>> {
  const stockInfoByProductId = new Map<number, ProductStockInfo[]>();
  if (productIds.length === 0 || branchId == null) return stockInfoByProductId;

  // Resolve the warehouse configured for the selected storefront branch.
  const configs = await prisma.$queryRaw<
    Array<{ Warehouse_ID: number }>
  >(Prisma.sql`
    SELECT TOP 1 config.Warehouse_ID
    FROM dbo.SiteBranchConfig config
    INNER JOIN dbo.Branch branch
      ON branch.RowID = config.Branch_ID
      AND branch.IsActive = 1
    INNER JOIN dbo.Warehouse warehouse
      ON warehouse.RowID = config.Warehouse_ID
      AND warehouse.Branch_ID = branch.RowID
      AND warehouse.IsActive = 1
    WHERE config.Branch_ID = ${branchId}
      AND config.IsActive = 1
      AND config.Warehouse_ID IS NOT NULL
  `);

  const warehouseId = configs[0]?.Warehouse_ID;
  if (warehouseId == null) return stockInfoByProductId;

  const rows = await prisma.$queryRaw<ProductStockViewRow[]>(Prisma.sql`
    SELECT
      gv.ID,
      sr.ProductBarcode,
      sr.ProductName,
      sr.LatinProductName,
      sr.ProductNickName,
      sr.Quantity,
      sr.Warehouse_ID,
      sr.FinancialYear_ID,
      sr.financialid,
      sr.Warehouse,
      sr.SmallestUnit,
      sr.CategoryName,
      ${branchId} AS Branch_ID,
      gv.SpecialCategory,
      gv.IMG_1,
      gv.TaxCode,
      gv.TaxName,
      gv.TaxPercent,
      gv.TaxPercentGroup,
      gv.TaxGroupGood_ID,
      gv.freesaleprice,
      gv.MID,
      gv.MID2,
      mw.Point,
      op.Point AS MinOrder,
      gv.Weight,
      gv.QuantityInBox,
      gv.width,
      gv.height,
      gv.Length
    FROM dbo.GoodView AS gv
    INNER JOIN dbo.GoodStockReport AS sr ON gv.ID = sr.ID
    LEFT JOIN dbo.GoodWarehouseMaxCount AS mw
      ON gv.ID = mw.GoodID AND sr.Warehouse_ID = mw.WarehouseID
    LEFT JOIN dbo.GoodWarehouseOrderPoint AS op
      ON op.GoodID = gv.ID AND op.WarehouseID = sr.Warehouse_ID
    WHERE gv.ID IN (${Prisma.join(productIds)})
      AND sr.Warehouse_ID = ${warehouseId}
    ORDER BY gv.ID
  `);

  for (const row of rows) {
    const productStockInfo = stockInfoByProductId.get(row.ID) ?? [];
    productStockInfo.push(mapProductStockInfo(row));
    stockInfoByProductId.set(row.ID, productStockInfo);
  }

  return stockInfoByProductId;
}

async function findProductStockInfo(
  productId: number,
  branchId?: number,
): Promise<ProductStockInfo[]> {
  const stockInfoByProductId = await findProductsStockInfo(
    [productId],
    branchId,
  );
  return stockInfoByProductId.get(productId) ?? [];
}

export async function getProductStockQuantityForBranch(
  productId: number,
  branchId: number,
): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ Quantity: unknown }>>(Prisma.sql`
    SELECT TOP 1 sr.Quantity
    FROM dbo.SiteBranchConfig config
    INNER JOIN dbo.Branch branch
      ON branch.RowID = config.Branch_ID AND branch.IsActive = 1
    INNER JOIN dbo.Warehouse warehouse
      ON warehouse.RowID = config.Warehouse_ID
      AND warehouse.Branch_ID = branch.RowID
      AND warehouse.IsActive = 1
    INNER JOIN dbo.GoodView gv ON gv.ID = ${productId}
    INNER JOIN dbo.GoodStockReport sr
      ON sr.ID = gv.ID AND sr.Warehouse_ID = warehouse.RowID
    WHERE config.Branch_ID = ${branchId}
      AND config.IsActive = 1
  `);
  const quantity = Number(rows[0]?.Quantity ?? 0);
  return Number.isFinite(quantity) ? Math.max(0, quantity) : 0;
}

function buildProductWhere(filters: ProductFilters): Prisma.GoodWhereInput {
  return {
    IsActive: true,
    IsShowInOnlineShop: true,
    ...(filters.search
      ? {
          AND: filters.search
            .split(/\s+/)
            .filter(Boolean)
            .map((term) => ({
              OR: [
                { RowName: { contains: term } },
                { RowCode: { contains: term } },
                { RowNameAlias: { contains: term } },
                { SiteName: { contains: term } },
              ],
            })),
        }
      : {}),
    ...(filters.categoryId !== undefined
      ? {
          GoodCategory_ID: {
            in: filters.categoryIds?.length
              ? filters.categoryIds
              : [filters.categoryId!],
          },
        }
      : {}),
    ...(filters.brandId !== undefined ? { BrandID: filters.brandId } : {}),
    ...(filters.producerId !== undefined
      ? { Producers_ID: BigInt(filters.producerId) }
      : {}),
    ...(filters.isSpecialSale !== undefined
      ? { IsSpecialSale: filters.isSpecialSale }
      : {}),
    ...(filters.amazingSale !== undefined
      ? { AmazingSale: filters.amazingSale }
      : {}),
  };
}

function priceMatches(price: number, filters: ProductFilters) {
  if (filters.minPrice !== undefined && price < filters.minPrice) return false;
  if (filters.maxPrice !== undefined && price > filters.maxPrice) return false;
  return true;
}

async function loadProducts(
  where: Prisma.GoodWhereInput,
  filters: ProductFilters,
) {
  const skip = (filters.page - 1) * filters.limit;
  const pricingOptions: Pick<ProductFilters, "branchId" | "salePriceTypeId"> =
    filters;
  const needsPriceFiltering =
    filters.minPrice !== undefined || filters.maxPrice !== undefined;

  if (!needsPriceFiltering) {
    const [items, total] = await Promise.all([
      prisma.good.findMany({
        where,
        select: productSelect,
        orderBy: { RowID: "desc" },
        skip,
        take: filters.limit,
      }),
      prisma.good.count({ where }),
    ]);
    const pricing = await resolveProductsPricing(items, pricingOptions);
    return { items, total, pricing };
  }

  // Resolve prices before pagination so min/max filters use the actual final store price.
  // This path is intentionally separate because Prisma cannot express the computed price
  // (branch override + discount) in a normal findMany where clause.
  const candidates = await prisma.good.findMany({
    where,
    select: productSelect,
    orderBy: { RowID: "desc" },
  });
  const pricing = await resolveProductsPricing(candidates, pricingOptions);
  const filtered = candidates.filter((item) =>
    priceMatches(pricing.get(item.RowID)!.finalPrice, filters),
  );

  return {
    items: filtered.slice(skip, skip + filters.limit),
    total: filtered.length,
    pricing,
  };
}

async function findCategoryAndDescendantIds(
  categoryId: number,
): Promise<number[]> {
  const categories = await prisma.goodCategory.findMany({
    where: { IsActive: true, IsShowInOnlineShop: true },
    select: { RowID: true, GoodCategory_ID: true },
  });

  const childrenByParent = new Map<number, number[]>();
  for (const category of categories) {
    const parentId = category.GoodCategory_ID ?? 0;
    const children = childrenByParent.get(parentId) ?? [];
    children.push(category.RowID);
    childrenByParent.set(parentId, children);
  }

  const result: number[] = [];
  const visited = new Set<number>();
  const queue = [categoryId];
  while (queue.length) {
    const currentId = queue.shift()!;
    if (visited.has(currentId)) continue;
    visited.add(currentId);
    result.push(currentId);
    queue.push(...(childrenByParent.get(currentId) ?? []));
  }
  return result;
}

export async function findProducts(filters: ProductFilters) {
  if (filters.categoryId !== undefined) {
    filters = {
      ...filters,
      categoryIds: await findCategoryAndDescendantIds(filters.categoryId),
    };
  }
  const where = buildProductWhere(filters);
  const result = await loadProducts(where, filters);

  const productIds = result.items.map((item) => item.RowID);

  const [stockInfoByProductId, imagesByProductId] = await Promise.all([
    findProductsStockInfo(productIds, filters.branchId),
    findProductImagesMap(productIds),
  ]);

  return {
    items: result.items.map((item) => ({
      ...mapProduct(item),
      pricing: result.pricing.get(item.RowID)!,
      stockInfo: stockInfoByProductId.get(item.RowID) ?? [],
      images: imagesByProductId.get(item.RowID) ?? [],
    })),
    total: result.total,
  } satisfies { items: Product[]; total: number };
}

export async function findProductById(
  id: number,
  options: Pick<ProductFilters, "branchId" | "salePriceTypeId"> = {},
): Promise<Product | null> {
  const product = await prisma.good.findFirst({
    where: { RowID: id, IsActive: true, IsShowInOnlineShop: true },
    select: productSelect,
  });
  if (!product) return null;

  const [images, pricing, stockInfo] = await Promise.all([
    findProductImages(id),
    resolveProductPricing(product, options),
    findProductStockInfo(id, options.branchId),
  ]);

  return { ...mapProduct(product), pricing, images, stockInfo };
}

export async function findSimilarProducts(
  productId: number,
  limit = 10,
  options: Pick<ProductFilters, "branchId" | "salePriceTypeId"> = {},
): Promise<Product[]> {
  const current = await prisma.good.findFirst({
    where: { RowID: productId, IsActive: true, IsShowInOnlineShop: true },
    select: {
      RowID: true,
      RowName: true,
      RowNameAlias: true,
      RowNameEN: true,
      GoodCategory_ID: true,
      BrandID: true,
    },
  });
  if (!current) return [];

  const stopWords = new Set([
    "برای",
    "با",
    "از",
    "در",
    "و",
    "یا",
    "the",
    "and",
    "for",
  ]);
  const tokens = [
    ...new Set(
      [current.RowName, current.RowNameAlias, current.RowNameEN]
        .filter((value): value is string => Boolean(value))
        .join(" ")
        .toLocaleLowerCase("fa-IR")
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .split(/\s+/)
        .map((token) => token.trim())
        .filter((token) => token.length >= 2 && !stopWords.has(token)),
    ),
  ].slice(0, 8);

  const candidates = await prisma.good.findMany({
    where: {
      RowID: { not: productId },
      IsActive: true,
      IsShowInOnlineShop: true,
      OR: [
        ...(tokens.length
          ? tokens.flatMap((token) => [
              { RowName: { contains: token } },
              { RowNameAlias: { contains: token } },
              { RowNameEN: { contains: token } },
            ])
          : []),
        ...(current.GoodCategory_ID != null
          ? [{ GoodCategory_ID: current.GoodCategory_ID }]
          : []),
        ...(current.BrandID != null ? [{ BrandID: current.BrandID }] : []),
      ],
    },
    select: productSelect,
    orderBy: [{ InsertServerDateTime: "desc" }, { RowID: "desc" }],
    take: 60,
  });

  const normalize = (value: string | null | undefined) =>
    (value ?? "").toLocaleLowerCase("fa-IR").replace(/[^\p{L}\p{N}\s]/gu, " ");
  const currentTokens = new Set(tokens);
  const ranked = candidates
    .map((candidate) => {
      const candidateTokens = new Set(
        normalize(
          [candidate.RowName, candidate.RowNameAlias, candidate.RowNameEN]
            .filter(Boolean)
            .join(" "),
        )
          .split(/\s+/)
          .filter((token) => token.length >= 2),
      );
      let score = 0;
      for (const token of currentTokens)
        if (candidateTokens.has(token)) score += 3;
      if (
        current.GoodCategory_ID != null &&
        candidate.GoodCategory_ID === current.GoodCategory_ID
      )
        score += 2;
      if (current.BrandID != null && candidate.BrandID === current.BrandID)
        score += 1;
      return {
        id: candidate.RowID,
        score,
        createdAt: candidate.InsertServerDateTime?.getTime() ?? 0,
      };
    })
    .sort(
      (a, b) => b.score - a.score || b.createdAt - a.createdAt || b.id - a.id,
    );

  const ids = ranked.slice(0, limit).map((item) => item.id);
  const products = await Promise.all(
    ids.map((id) => findProductById(id, options)),
  );
  return products.filter((product): product is Product => product !== null);
}

export async function findProductByCode(
  code: string,
  options: Pick<ProductFilters, "branchId" | "salePriceTypeId"> = {},
): Promise<Product | null> {
  const product = await prisma.good.findFirst({
    where: { RowCode: code, IsActive: true, IsShowInOnlineShop: true },
    select: productSelect,
  });
  if (!product) return null;

  const [images, pricing, stockInfo] = await Promise.all([
    findProductImages(product.RowID),
    resolveProductPricing(product, options),
    findProductStockInfo(product.RowID, options.branchId),
  ]);

  return { ...mapProduct(product), pricing, images, stockInfo };
}

export async function getAmazingProducts(
  limit = 12,
  options: Pick<ProductFilters, "branchId" | "salePriceTypeId"> = {},
) {
  const products = await prisma.good.findMany({
    where: { IsActive: true, IsShowInOnlineShop: true, AmazingSale: true },
    select: productSelect,
    orderBy: { RowID: "desc" },
    take: limit,
  });
  const productIds = products.map((product) => product.RowID);
  const [pricing, stockInfoByProductId, imagesByProductId] = await Promise.all([
    resolveProductsPricing(products, options),
    findProductsStockInfo(productIds, options.branchId),
    findProductImagesMap(productIds),
  ]);
  return products.map((product) => ({
    ...mapProduct(product),
    pricing: pricing.get(product.RowID)!,
    images: imagesByProductId.get(product.RowID) ?? [],
    stockInfo: stockInfoByProductId.get(product.RowID) ?? [],
  }));
}

export async function getNewProducts(
  limit = 12,
  options: Pick<ProductFilters, "branchId" | "salePriceTypeId"> = {},
) {
  // Automatically include the most recently registered products. IsNewProduct
  // remains a manual pin so admins can additionally feature older products.
  const [automaticProducts, manuallySelectedProducts] = await Promise.all([
    prisma.good.findMany({
      where: { IsActive: true, IsShowInOnlineShop: true },
      select: { RowID: true },
      orderBy: [{ InsertServerDateTime: "desc" }, { RowID: "desc" }],
      take: limit,
    }),
    prisma.good.findMany({
      where: { IsActive: true, IsShowInOnlineShop: true, IsNewProduct: true },
      select: { RowID: true },
      orderBy: [{ InsertServerDateTime: "desc" }, { RowID: "desc" }],
    }),
  ]);

  const ids = [
    ...new Set([
      ...manuallySelectedProducts.map((product) => product.RowID),
      ...automaticProducts.map((product) => product.RowID),
    ]),
  ].slice(0, limit);
  if (ids.length === 0) return [];

  const products = await prisma.good.findMany({
    where: { RowID: { in: ids }, IsActive: true, IsShowInOnlineShop: true },
    select: productSelect,
  });
  // Manual additions join the automatic list, but the final display order
  // always remains registration-date descending.
  products.sort((a, b) => {
    const dateDifference =
      (b.InsertServerDateTime?.getTime() ?? 0) -
      (a.InsertServerDateTime?.getTime() ?? 0);
    return dateDifference || b.RowID - a.RowID;
  });

  const productIds = products.map((product) => product.RowID);
  const [pricing, stockInfoByProductId, imagesByProductId] = await Promise.all([
    resolveProductsPricing(products, options),
    findProductsStockInfo(productIds, options.branchId),
    findProductImagesMap(productIds),
  ]);
  return products.map((product) => ({
    ...mapProduct(product),
    pricing: pricing.get(product.RowID)!,
    images: imagesByProductId.get(product.RowID) ?? [],
    stockInfo: stockInfoByProductId.get(product.RowID) ?? [],
  }));
}

export async function findBestSellingProductIds(limit = 12): Promise<number[]> {
  // Manual additions are appended after the sales-ranked products so the
  // automatically ranked portion always keeps its real order statistics.
  const manuallySelectedProducts = await prisma.good.findMany({
    where: {
      IsActive: true,
      IsShowInOnlineShop: true,
      IsBestSelling: true,
    },
    select: { RowID: true },
    orderBy: [{ InsertServerDateTime: "desc" }, { RowID: "desc" }],
    take: limit,
  });
  const manualIds = manuallySelectedProducts.map((product) => product.RowID);
  const automaticLimit = Math.max(0, limit - manualIds.length);

  const sales =
    automaticLimit > 0
      ? await prisma.$queryRaw<Array<{ Good_ID: number }>>(Prisma.sql`
        SELECT TOP (${limit + manualIds.length}) detail.Good_ID
        FROM dbo.OrderD AS detail
        INNER JOIN dbo.OrderH AS header
          ON header.RowID = detail.OrderH_ID
        INNER JOIN dbo.Good AS good
          ON good.RowID = detail.Good_ID
        WHERE detail.InputValue = 0
          AND detail.Good_ID IS NOT NULL
          AND header.OrderStatus = 1
          AND good.IsActive = 1
          AND good.IsShowInOnlineShop = 1
        GROUP BY detail.Good_ID
        ORDER BY SUM(COALESCE(detail.OutputValue, 0)) DESC,
                 MAX(header.MDate) DESC,
                 detail.Good_ID DESC
      `)
      : [];

  const manualSet = new Set(manualIds);
  const automaticIds = sales
    .map((product) => Number(product.Good_ID))
    .filter((id) => !manualSet.has(id))
    .slice(0, automaticLimit);

  return [...automaticIds, ...manualIds].slice(0, limit);
}
