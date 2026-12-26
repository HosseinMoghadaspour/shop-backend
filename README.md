# Shop Backend

Backend فروشگاه با Node.js، Hono، TypeScript، Prisma و SQL Server.

## Run

```bash
pnpm install
pnpm dev
```

Server:

```text
http://localhost:3000
```

پورت با متغیر `PORT` در `.env` تعیین می‌شود (پیش‌فرض 3000؛ در `.env` محلی این پروژه 4004 تنظیم شده است). مقدار `VITE_API_URL` فرانت‌اند و `FRONTEND_URL`/`CORS_ORIGINS` بک‌اند را با همین پورت و آدرس فرانت هماهنگ نگه دارید.

## Public Product API

### List

```http
GET /products
```

Query parameters:

- `search`
- `categoryId`
- `brandId`
- `producerId`
- `minPrice`
- `maxPrice`
- `isSpecialSale=true|false`
- `amazingSale=true|false`
- `branchId`
- `page`
- `limit` (max 100)

قیمت‌های `minPrice` و `maxPrice` بر اساس `finalPrice` محاسبه می‌شوند؛ یعنی قیمت شعبه (در صورت وجود) در فیلتر قیمت لحاظ می‌شود.

### Product detail

```http
GET /products/:id
GET /products/code/:code
```

برای دریافت قیمت شعبه، `branchId` را ارسال کنید:

```text
?branchId=1
```

### Special lists

```http
GET /products/amazing?limit=12
GET /products/new?limit=12
```

تمام endpointهای عمومی محصول، اطلاعات مالی حساس مانند `PurchasePrice` و `CostOfGood` را در response برنمی‌گردانند.

## Pricing

وقتی `branchId` ارسال شده باشد، قیمت کالا بر اساس گروه تخفیف همان شعبه محاسبه می‌شود:

1. گروه فعال شعبه از `DiscountGroupBranch` (`Branch_ID = branchId` و `IsActive = 1`) پیدا می‌شود.
2. ردیف کالا در `DiscountGroupBranchGoods` همان گروه بررسی می‌شود:
   - اگر `NewPrice` معتبر باشد، همان قیمت جدید نمایش داده می‌شود.
   - در غیر این صورت از `DiscountPercent` یا `DiscountPrice` مثل منطق POS قیمت محاسبه می‌شود.
   - `NewGoodConsumerPrice` هم در صورت وجود به جای `ConsumerPrice` پیش‌فرض قرار می‌گیرد.
3. برای کالاهایی که در گروه این شعبه نیستند، به ترتیب `GoodBranchPrice` شعبه و سپس `Good.SalePrice` پیش‌فرض استفاده می‌شود.

وقتی قیمت شعبه اعمال شود، همان مقدار به عنوان `salePrice` و `finalPrice` برگردانده می‌شود و قیمت/تخفیف پیش‌فرض جدول `Good` روی آن اعمال نمی‌شود.

برای جلوگیری از N+1، قیمت‌های شعبه برای لیست محصولات به صورت batch خوانده می‌شوند.

## Online store branch setup

برای ساخت جداول اختصاصی فروشگاه اینترنتی، یکی از این دو روش را انتخاب کنید:

- اجرای migrationهای Prisma با `pnpm exec prisma migrate deploy`
- یا اجرای یک‌باره اسکریپت `database/scripts/setup-online-store-branch-tables.sql` روی دیتابیس فروشگاه

دو جدول خارج از ساختار حسابداری ساخته می‌شوند:

- `dbo.SiteBranchConfig`: اتصال هر شعبه به شهر، انبار فعال، نوع قیمت، مختصات شعبه و وضعیت پیش‌فرض.
- `dbo.SiteAddressGeo`: مختصات آدرس تحویل مشتری؛ بدون افزودن ستون به جدول حسابداری `OrderDeliveryAddress`.

بعد از آماده‌شدن جداول، از پنل مدیریت در مسیر `/admin/branches` برای هر شعبه شهر، انبار همان شعبه، نوع قیمت و مختصات را تنظیم کنید. برای هر شهر حداکثر یک شعبه فعال را به‌عنوان پیش‌فرض تعیین کنید.

مشتری پس از ورود، اگر آدرسی نداشته باشد به صفحه ثبت آدرس هدایت می‌شود. موقعیت آدرس با اجازه صریح کاربر از GPS یا با واردکردن مختصات ثبت می‌شود. شعب همان شهر بر اساس فاصله مرتب می‌شوند؛ نزدیک‌ترین شعبه به‌صورت پیش‌فرض انتخاب می‌شود و مشتری می‌تواند شعبه دیگری را انتخاب کند. در نبود مختصات، شعبه پیش‌فرض شهر پیشنهاد می‌شود.

شناسه شعبه انتخابی در درخواست محصولات و سبد خرید استفاده می‌شود. بک‌اند قیمت و موجودی را بر اساس تنظیمات همان شعبه محاسبه می‌کند و هنگام ثبت سفارش، تطابق شعبه با شهر آدرس، انبار و نوع قیمت را دوباره اعتبارسنجی می‌کند.
