import { prisma } from "../../lib/prisma.js";
import { createWarehouseDocumentForPaidOrder } from "../orders/orders.service.js";
import { Prisma } from "../../generated/prisma/client.js";
import { PAYMENT_METHOD, PAYMENT_STATUS } from "./payment.constants.js";
import type {
  PaymentMethodDetailResponse,
  PaymentMethodResponse,
  PaymentStatusResponse,
} from "./payment.types.js";

export { PAYMENT_METHOD, PAYMENT_STATUS };

export interface CardToCardReceiptInput {
  bankAccountId: number;
  amount: number;
  trackingNumber: string;
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  lastFourDigits: string;
}

export async function getPaymentMethods(): Promise<PaymentMethodResponse[]> {
  const methods = await prisma.fix_OrderPaymentMethod.findMany({
    where: {
      IsActive: true,
      EnName: {
        in: ["CardToCard", "payInPlace"],
      },
    },

    select: {
      RowID: true,
      RowName: true,
      RowDesc: true,
      OnlinePayType: true,
    },

    orderBy: {
      RowID: "asc",
    },
  });

  return methods.map((method) => ({
    rowId: method.RowID,
    name: method.RowName,
    description: method.RowDesc,
    onlinePayType: method.OnlinePayType,
  }));
}

export async function getActivePaymentMethod(
  paymentMethodId: number,
): Promise<PaymentMethodDetailResponse> {
  if (!Number.isInteger(paymentMethodId) || paymentMethodId <= 0) {
    throw new Error("شناسه روش پرداخت نامعتبر است.");
  }

  const method = await prisma.fix_OrderPaymentMethod.findFirst({
    where: {
      RowID: paymentMethodId,
      IsActive: true,
    },

    select: {
      RowID: true,
      RowName: true,
      RowDesc: true,
      OnlinePayType: true,
    },
  });

  if (!method) {
    throw new Error("روش پرداخت انتخاب‌شده وجود ندارد یا غیرفعال است.");
  }

  return {
    rowId: method.RowID,
    name: method.RowName,
    description: method.RowDesc,
    onlinePayType: method.OnlinePayType,
    isOnline: method.OnlinePayType !== null && method.OnlinePayType > 0,
  };
}

export async function getPaymentStatuses(): Promise<PaymentStatusResponse[]> {
  const statuses = await prisma.fix_OrderPaymentConfirmationStatus.findMany({
    select: {
      RowID: true,
      RowName: true,
      RowDesc: true,
    },

    orderBy: {
      RowID: "asc",
    },
  });

  return statuses.map((status) => ({
    rowId: status.RowID,
    name: status.RowName,
    description: status.RowDesc,
  }));
}

export async function getPaymentStatus(
  statusId: number,
): Promise<PaymentStatusResponse> {
  if (!Number.isInteger(statusId) || statusId <= 0) {
    throw new Error("شناسه وضعیت پرداخت نامعتبر است.");
  }

  const status = await prisma.fix_OrderPaymentConfirmationStatus.findUnique({
    where: {
      RowID: statusId,
    },

    select: {
      RowID: true,
      RowName: true,
      RowDesc: true,
    },
  });

  if (!status) {
    throw new Error("وضعیت پرداخت پیدا نشد.");
  }

  return {
    rowId: status.RowID,
    name: status.RowName,
    description: status.RowDesc,
  };
}

export async function markOrderAsPaid(
  orderId: bigint,
  amount: number,
): Promise<void> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("مبلغ پرداخت نامعتبر است.");
  }

  const order = await prisma.orderH.findUnique({
    where: {
      RowID: orderId,
    },
    select: {
      RowID: true,
      PayablePrice: true,
      Fix_OrderPaymentConfirmationStatus_ID: true,
    },
  });

  if (!order) {
    throw new Error("سفارش پیدا نشد.");
  }

  if (order.Fix_OrderPaymentConfirmationStatus_ID === PAYMENT_STATUS.PAID) {
    return;
  }

  if (order.PayablePrice == null || Number(order.PayablePrice) !== amount) {
    throw new Error("مبلغ پرداخت با مبلغ سفارش مطابقت ندارد.");
  }

  await prisma.orderH.update({
    where: {
      RowID: orderId,
    },
    data: {
      Fix_OrderPaymentConfirmationStatus_ID: PAYMENT_STATUS.PAID,

      PaymentConfirmationAmount: amount,
    },
  });
}

export async function markOrderAsNotPaid(orderId: bigint): Promise<void> {
  const order = await prisma.orderH.findUnique({
    where: {
      RowID: orderId,
    },
    select: {
      RowID: true,
      Fix_OrderPaymentConfirmationStatus_ID: true,
    },
  });

  if (!order) {
    throw new Error("سفارش پیدا نشد.");
  }

  if (order.Fix_OrderPaymentConfirmationStatus_ID === PAYMENT_STATUS.PAID) {
    throw new Error("سفارش قبلاً پرداخت شده و قابل تغییر نیست.");
  }

  await prisma.orderH.update({
    where: {
      RowID: orderId,
    },
    data: {
      Fix_OrderPaymentConfirmationStatus_ID: PAYMENT_STATUS.NOT_PAID,
    },
  });
}

function getPaymentMethodType(
  enName: string | null,
): "CARD_TO_CARD" | "PAY_IN_PLACE" | "GATEWAY" {
  switch (enName) {
    case "CardToCard":
      return "CARD_TO_CARD";

    case "payInPlace":
      return "PAY_IN_PLACE";

    case "ZarinPal":
    case "BehPardkht":
    case "Sadad":
    case "Pasargad":
      return "GATEWAY";

    default:
      throw new Error("روش پرداخت پشتیبانی نمی‌شود.");
  }
}

export async function startPayment(customerId: number, orderId: bigint) {
  if (!Number.isInteger(customerId) || customerId <= 0) {
    throw new Error("شناسه مشتری نامعتبر است.");
  }

  const order = await prisma.orderH.findFirst({
    where: {
      RowID: orderId,
      Person_ID: customerId,
    },

    select: {
      RowID: true,
      Person_ID: true,
      PayablePrice: true,
      Fix_OrderPaymentMethod_ID: true,
      Fix_OrderPaymentConfirmationStatus_ID: true,

      Fix_OrderPaymentMethod: {
        select: {
          RowID: true,
          RowName: true,
          EnName: true,
          IsActive: true,
          OnlinePayType: true,
          Address: true,
        },
      },

      Fix_OrderPaymentConfirmationStatus: {
        select: {
          RowID: true,
          RowName: true,
        },
      },
      SiteOrderWorkflow: { select: { Status: true } },
    },
  });

  if (!order) {
    throw new Error("سفارش پیدا نشد یا متعلق به این مشتری نیست.");
  }

  const isCompletedPayInPlace =
    order.Fix_OrderPaymentMethod?.EnName === "payInPlace" &&
    order.Fix_OrderPaymentConfirmationStatus_ID ===
      PAYMENT_STATUS.PAY_IN_PLACE &&
    order.SiteOrderWorkflow?.Status === 4;

  if (isCompletedPayInPlace && order.Fix_OrderPaymentMethod) {
    return {
      orderId: order.RowID.toString(),
      paymentMethodId: order.Fix_OrderPaymentMethod.RowID,
      paymentMethodName: order.Fix_OrderPaymentMethod.RowName,
      paymentMethodType: "PAY_IN_PLACE" as const,
      paymentStatusId: PAYMENT_STATUS.PAY_IN_PLACE,
      paymentStatusName:
        order.Fix_OrderPaymentConfirmationStatus?.RowName || "پرداخت در محل",
      payableAmount: Number(order.PayablePrice ?? 0),
      message: "سفارش با روش پرداخت در محل ثبت شده است.",
    };
  }

  if (order.SiteOrderWorkflow?.Status !== 3) {
    throw new Error("ابتدا باید هزینه ارسال سفارش را تأیید کنید.");
  }

  if (!order.Fix_OrderPaymentMethod_ID) {
    throw new Error("روش پرداخت برای این سفارش مشخص نشده است.");
  }

  if (!order.Fix_OrderPaymentMethod) {
    throw new Error("روش پرداخت سفارش پیدا نشد.");
  }

  if (!order.Fix_OrderPaymentMethod.IsActive) {
    throw new Error("روش پرداخت انتخاب‌شده غیرفعال است.");
  }

  if (order.PayablePrice == null || Number(order.PayablePrice) <= 0) {
    throw new Error("مبلغ قابل پرداخت سفارش نامعتبر است.");
  }

  if (order.Fix_OrderPaymentConfirmationStatus_ID === PAYMENT_STATUS.PAID) {
    throw new Error("این سفارش قبلاً پرداخت شده است.");
  }

  const methodType = getPaymentMethodType(order.Fix_OrderPaymentMethod.EnName);

  if (methodType === "GATEWAY") {
    throw new Error("پرداخت آنلاین از طریق درگاه بانکی هنوز فعال نشده است.");
  }

  /*
   * پرداخت در محل
   */
  if (methodType === "PAY_IN_PLACE") {
    const updatedOrder = await prisma.$transaction(async (tx) => {
      const updated = await tx.orderH.updateMany({
        where: {
          RowID: order.RowID,
          Fix_OrderPaymentConfirmationStatus_ID: {
            in: [
              PAYMENT_STATUS.PENDING,
              PAYMENT_STATUS.PAY_IN_PLACE,
              PAYMENT_STATUS.NOT_PAID,
            ],
          },
        },
        data: {
          Fix_OrderPaymentConfirmationStatus_ID: PAYMENT_STATUS.PAY_IN_PLACE,
        },
      });

      if (updated.count !== 1) {
        throw new Error("وضعیت پرداخت این سفارش قابل تغییر نیست.");
      }

      await createWarehouseDocumentForPaidOrder(tx, order.RowID);

      return tx.orderH.findUniqueOrThrow({
        where: { RowID: order.RowID },
        select: {
          RowID: true,
          Fix_OrderPaymentConfirmationStatus_ID: true,
          Fix_OrderPaymentConfirmationStatus: {
            select: {
              RowID: true,
              RowName: true,
            },
          },
        },
      });
    });

    return {
      orderId: updatedOrder.RowID.toString(),

      paymentMethodId: order.Fix_OrderPaymentMethod.RowID,

      paymentMethodName: order.Fix_OrderPaymentMethod.RowName,

      paymentMethodType: methodType,

      paymentStatusId: updatedOrder.Fix_OrderPaymentConfirmationStatus_ID!,

      paymentStatusName:
        updatedOrder.Fix_OrderPaymentConfirmationStatus?.RowName ??
        "پرداخت در محل",

      payableAmount: Number(order.PayablePrice),

      message: "سفارش با روش پرداخت در محل ثبت شد.",
    };
  }

  /*
   * کارت به کارت
   */
  if (methodType === "CARD_TO_CARD") {
    return {
      orderId: order.RowID.toString(),

      paymentMethodId: order.Fix_OrderPaymentMethod.RowID,

      paymentMethodName: order.Fix_OrderPaymentMethod.RowName,

      paymentMethodType: methodType,

      paymentStatusId: PAYMENT_STATUS.PENDING,

      paymentStatusName: "در انتظار پرداخت",

      payableAmount: Number(order.PayablePrice),

      message: "اطلاعات پرداخت کارت به کارت را مشاهده کنید.",
    };
  }

  /*
   * درگاه اینترنتی
   */
  return {
    orderId: order.RowID.toString(),

    paymentMethodId: order.Fix_OrderPaymentMethod.RowID,

    paymentMethodName: order.Fix_OrderPaymentMethod.RowName,

    paymentMethodType: methodType,

    paymentStatusId: PAYMENT_STATUS.PENDING,

    paymentStatusName: "در انتظار پرداخت",

    payableAmount: Number(order.PayablePrice),

    message: "درخواست پرداخت اینترنتی آماده ارسال به درگاه است.",
  };
}

export async function getPublicBankAccounts() {
  const accounts = await prisma.bankAccount.findMany({
    where: {
      IsActive: true,
      OnlineShop_IsShow: true,
    },

    select: {
      RowID: true,
      OnlineShop_BankName: true,
      OnlineShop_AccountNumber: true,
      OnlineShop_CardNumber: true,
      OnlineShop_AccountOwnerName: true,
    },

    orderBy: {
      RowID: "asc",
    },
  });

  return accounts.map((account) => ({
    id: account.RowID,
    bankName: account.OnlineShop_BankName,
    accountNumber: account.OnlineShop_AccountNumber,
    cardNumber: account.OnlineShop_CardNumber,
    accountOwnerName: account.OnlineShop_AccountOwnerName,
  }));
}

function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
}

export async function submitCardToCardReceipt(
  customerId: number,
  orderId: bigint,
  data: CardToCardReceiptInput,
) {
  if (!Number.isInteger(customerId) || customerId <= 0) {
    throw new Error("شناسه مشتری نامعتبر است.");
  }

  const trackingNumber = data.trackingNumber.trim();
  const year = normalizeDigits(data.year);
  const month = normalizeDigits(data.month);
  const day = normalizeDigits(data.day);
  const hour = normalizeDigits(data.hour);
  const minute = normalizeDigits(data.minute);
  const lastFourDigits = normalizeDigits(data.lastFourDigits);

  if (!trackingNumber || trackingNumber.length > 50) {
    throw new Error("شماره پیگیری معتبر نیست.");
  }

  if (!Number.isFinite(data.amount) || data.amount <= 0) {
    throw new Error("مبلغ واریزی معتبر نیست.");
  }

  if (!/^\d{4}$/.test(year)) {
    throw new Error("سال واریز معتبر نیست.");
  }

  if (!/^(0[1-9]|1[0-2])$/.test(month)) {
    throw new Error("ماه واریز معتبر نیست.");
  }

  if (!/^(0[1-9]|[12]\d|3[01])$/.test(day)) {
    throw new Error("روز واریز معتبر نیست.");
  }

  if (!/^([01]\d|2[0-3])$/.test(hour)) {
    throw new Error("ساعت واریز معتبر نیست.");
  }

  if (!/^[0-5]\d$/.test(minute)) {
    throw new Error("دقیقه واریز معتبر نیست.");
  }

  if (!/^\d{4}$/.test(lastFourDigits)) {
    throw new Error("چهار رقم آخر کارت معتبر نیست.");
  }

  const order = await prisma.orderH.findFirst({
    where: {
      RowID: orderId,
      Person_ID: customerId,
    },
    select: {
      RowID: true,
      PayablePrice: true,
      Fix_OrderPaymentConfirmationStatus_ID: true,
      Fix_OrderPaymentMethod: {
        select: {
          EnName: true,
          IsActive: true,
        },
      },
      SiteOrderWorkflow: { select: { Status: true } },
    },
  });

  if (!order) {
    throw new Error("سفارش پیدا نشد یا متعلق به این مشتری نیست.");
  }

  if (order.SiteOrderWorkflow?.Status !== 3) {
    throw new Error("ابتدا باید مبلغ نهایی سفارش را تأیید کنید.");
  }

  if (order.Fix_OrderPaymentConfirmationStatus_ID === PAYMENT_STATUS.PAID) {
    throw new Error("این سفارش قبلاً پرداخت شده است.");
  }

  if (
    order.Fix_OrderPaymentConfirmationStatus_ID === PAYMENT_STATUS.PAY_IN_PLACE
  ) {
    throw new Error("این سفارش برای پرداخت در محل ثبت شده است.");
  }

  if (
    order.Fix_OrderPaymentMethod?.EnName !== "CardToCard" ||
    !order.Fix_OrderPaymentMethod.IsActive
  ) {
    throw new Error("روش پرداخت این سفارش کارت به کارت نیست یا غیرفعال است.");
  }

  const bankAccount = await prisma.bankAccount.findFirst({
    where: {
      RowID: data.bankAccountId,
      IsActive: true,
      OnlineShop_IsShow: true,
    },
    select: {
      RowID: true,
    },
  });

  if (!bankAccount) {
    throw new Error("حساب بانکی مقصد معتبر یا فعال نیست.");
  }

  await prisma.orderH.update({
    where: {
      RowID: order.RowID,
    },
    data: {
      DepositBankAccount_ID: bankAccount.RowID,
      DepositAmount: data.amount,
      DepositTrackingNumber: trackingNumber,
      DepositYear: year,
      DepositMonth: month,
      DepositDay: day,
      DepositHour: hour,
      DepositMinute: minute,
      DepositLastFourDigitsOfCreditCard: lastFourDigits,

      Fix_OrderPaymentConfirmationStatus_ID: PAYMENT_STATUS.PENDING,
    },
  });

  return {
    orderId: order.RowID.toString(),
    paymentStatusId: PAYMENT_STATUS.PENDING,
    message: "اطلاعات رسید پرداخت با موفقیت ثبت شد و در انتظار بررسی مدیر است.",
  };
}
