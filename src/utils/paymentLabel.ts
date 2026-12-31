const labels: Record<string, [string,string]> = {
  PAID: ['To‘landi', 'Оплачено'],
  PARTIALLY_PAID: ['Qisman to‘landi', 'Частично оплачено'],
  REFUNDED: ['Pul qaytarildi', 'Деньги возвращены'],
  PARTIALLY_REFUNDED: ['Pul qisman qaytarildi', 'Частичный возврат'],
  CANCELLED: ['To‘lov bekor qilindi', 'Оплата отменена'],
  FAILED: ['To‘lov amalga oshmadi', 'Оплата не прошла'],
  EXPIRED: ['To‘lov muddati tugadi', 'Время оплаты истекло'],
};
export function paymentLabel(status:string | undefined, uz:boolean) {
  return labels[status?.toUpperCase() || '']?.[uz ? 0 : 1] ||
    (uz ? 'To‘lov hali tasdiqlanmadi' : 'Оплата ещё не подтверждена');
}
