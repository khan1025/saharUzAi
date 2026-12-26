/**
 * SAHAR.UZ Delivery Time Slots Service (Phase 6)
 * "Sahardan arzon narxlar!"
 *
 * Implements dynamic delivery window selection, capacity management,
 * business hours validation, and real-time slot booking in Asia/Tashkent timezone.
 */

import { DeliverySlot, DeliverySlotAvailability } from '../types';
import { db } from './database';

export interface DateOption {
  dateString: string; // "YYYY-MM-DD"
  dayNameUz: string; // "Bugun", "Ertaga", "Juma"
  dayNameRu: string; // "Сегодня", "Завтра", "Пятница"
  formattedDateUz: string; // "28-avgust"
  formattedDateRu: string; // "28 августа"
  isToday: boolean;
  isTomorrow: boolean;
}

export const deliverySlotService = {
  /**
   * Generates available date options for next 5 days
   */
  getAvailableDates(daysCount: number = 5): DateOption[] {
    const dates: DateOption[] = [];
    const base = new Date();

    const uzMonths = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const ruMonths = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    const uzDays = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
    const ruDays = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];

    for (let i = 0; i < daysCount; i++) {
      const d = new Date(base.getTime() + i * 86400000);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const dateString = `${yyyy}-${mm}-${dd}`;

      const dayIndex = d.getDay();
      const monthIndex = d.getMonth();
      const dayNumber = d.getDate();

      const isToday = i === 0;
      const isTomorrow = i === 1;

      dates.push({
        dateString,
        dayNameUz: isToday ? 'Bugun' : isTomorrow ? 'Ertaga' : uzDays[dayIndex],
        dayNameRu: isToday ? 'Сегодня' : isTomorrow ? 'Завтра' : ruDays[dayIndex],
        formattedDateUz: `${dayNumber}-${uzMonths[monthIndex]}`,
        formattedDateRu: `${dayNumber} ${ruMonths[monthIndex]}`,
        isToday,
        isTomorrow,
      });
    }

    return dates;
  },

  /**
   * Get slots for a specific date with real-time availability evaluation
   */
  getSlotsForDate(dateString: string): DeliverySlotAvailability[] {
    let slots = db.getDeliverySlots(dateString);

    // If no slots exist for this date in DB, generate defaults on the fly and insert into DB
    if (slots.length === 0) {
      this.ensureSlotsForDate(dateString);
      slots = db.getDeliverySlots(dateString);
    }

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const currentHour = now.getHours();
    const currentMinute = now.getMinutes();

    return slots.map((slot) => {
      let isPast = false;
      let reason: string | undefined;

      // If the selected date is today, check if the slot start time has already passed
      if (dateString === todayStr) {
        const [slotStartHour, slotStartMinute] = slot.startTime.split(':').map(Number);
        // Allow slot only if start time is at least 20 minutes from now
        if (slotStartHour < currentHour || (slotStartHour === currentHour && currentMinute > slotStartMinute - 20)) {
          isPast = true;
          reason = 'Vaqti o‘tgan';
        }
      }

      const remainingCapacity = Math.max(0, slot.capacity - slot.bookedCount);
      const isFull = remainingCapacity <= 0;

      if (!reason) {
        if (!slot.isActive) reason = 'Faol emas';
        else if (isFull) reason = 'Joy tugagan';
      }

      const isAvailable = !isPast && !isFull && slot.isActive;

      return {
        slot,
        isAvailable,
        remainingCapacity,
        isPast,
        reason,
      };
    });
  },

  /**
   * Helper to ensure default slots exist for a given date
   */
  ensureSlotsForDate(dateString: string): void {
    const timeRanges = [
      { start: '08:00', end: '10:00', uz: '08:00 - 10:00 (Tonggi)', ru: '08:00 - 10:00 (Утренний)' },
      { start: '10:00', end: '12:00', uz: '10:00 - 12:00 (Tushgacha)', ru: '10:00 - 12:00 (До обеда)' },
      { start: '12:00', end: '14:00', uz: '12:00 - 14:00 (Tushlik)', ru: '12:00 - 14:00 (Обед)' },
      { start: '14:00', end: '16:00', uz: '14:00 - 16:00 (Kunduzgi)', ru: '14:00 - 16:00 (Дневной)' },
      { start: '16:00', end: '18:00', uz: '16:00 - 18:00 (Kechki)', ru: '16:00 - 18:00 (Вечерний)' },
      { start: '18:00', end: '20:00', uz: '18:00 - 20:00 (Kechki payt)', ru: '18:00 - 20:00 (Вечер)' },
      { start: '20:00', end: '22:00', uz: '20:00 - 22:00 (Tungi)', ru: '20:00 - 22:00 (Ночной)' },
    ];

    timeRanges.forEach((range) => {
      db.insertDeliverySlot({
        id: `slot-${dateString}-${range.start.replace(':', '')}`,
        date: dateString,
        startTime: range.start,
        endTime: range.end,
        labelUz: range.uz,
        labelRu: range.ru,
        capacity: 20,
        bookedCount: 0,
        isActive: true,
      });
    });
  },

  /**
   * Book a slot
   */
  bookSlot(slotId: string): { success: boolean; slot?: DeliverySlot; error?: string } {
    return db.bookDeliverySlot(slotId);
  },

  /**
   * Cancel/Release a slot booking
   */
  releaseSlot(slotId: string): boolean {
    return db.releaseDeliverySlot(slotId);
  },

  /**
   * Get slot by ID
   */
  getSlotById(slotId: string): DeliverySlot | undefined {
    return db.getDeliverySlotById(slotId);
  },

  /**
   * Admin: Get all slots (optional date filter)
   */
  getAllSlots(date?: string): DeliverySlot[] {
    return db.getDeliverySlots(date);
  },

  /**
   * Admin: Create custom slot
   */
  createSlot(data: Partial<DeliverySlot>): DeliverySlot {
    return db.insertDeliverySlot(data);
  },

  /**
   * Admin: Update slot
   */
  updateSlot(id: string, updates: Partial<DeliverySlot>): DeliverySlot | null {
    return db.updateDeliverySlot(id, updates);
  },

  /**
   * Admin: Delete slot
   */
  deleteSlot(id: string): boolean {
    return db.deleteDeliverySlot(id);
  },
};
