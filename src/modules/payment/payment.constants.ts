export const PAYMENT_METHOD = {
  CARD_TO_CARD: 1,
  PAY_IN_PLACE: 2,
  ZARINPAL: 3,
  BEHPARDKHT: 4,
  SADAD: 5,
  PASARGAD: 6,
} as const;

export const PAYMENT_STATUS = {
  PENDING: 1,
  PAY_IN_PLACE: 2,
  PAID: 3,
  NOT_PAID: 4,
} as const;
