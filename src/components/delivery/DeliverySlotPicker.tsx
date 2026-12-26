import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Clock, Calendar, Check, AlertCircle, Zap, ShieldCheck } from 'lucide-react';
import { DeliverySlot, DeliverySlotAvailability } from '../../types';
import { deliverySlotService, DateOption } from '../../services/deliverySlotService';

interface DeliverySlotPickerProps {
  selectedSlotId?: string;
  selectedDate?: string;
  onSelectSlot: (slot: DeliverySlot, dateOption: DateOption) => void;
  isExpress?: boolean;
}

export const DeliverySlotPicker: React.FC<DeliverySlotPickerProps> = ({
  selectedSlotId,
  selectedDate,
  onSelectSlot,
  isExpress = false,
}) => {
  const [dates, setDates] = useState<DateOption[]>([]);
  const [activeDateIndex, setActiveDateIndex] = useState<number>(0);
  const [slotAvailabilities, setSlotAvailabilities] = useState<DeliverySlotAvailability[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  // Initialize available dates
  useEffect(() => {
    const availableDates = deliverySlotService.getAvailableDates(5);
    setDates(availableDates);

    if (selectedDate) {
      const idx = availableDates.findIndex((d) => d.dateString === selectedDate);
      if (idx !== -1) {
        setActiveDateIndex(idx);
      }
    }
  }, [selectedDate]);

  // Load slots whenever active date changes
  useEffect(() => {
    if (dates.length > 0 && dates[activeDateIndex]) {
      setLoading(true);
      const currentDateString = dates[activeDateIndex].dateString;
      const slots = deliverySlotService.getSlotsForDate(currentDateString);
      setSlotAvailabilities(slots);
      setLoading(false);

      // If no slot selected yet or previous slot not in this date, select first available slot
      if (!selectedSlotId) {
        const firstAvailable = slots.find((s) => s.isAvailable);
        if (firstAvailable) {
          onSelectSlot(firstAvailable.slot, dates[activeDateIndex]);
        }
      }
    }
  }, [dates, activeDateIndex]);

  const activeDate = dates[activeDateIndex];

  return (
    <div id="delivery-slot-picker-container" className="space-y-4">
      {/* Section Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-emerald-600" />
          <span className="text-sm font-bold text-slate-900">Yetkazib berish vaqti</span>
        </div>
        <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
          Toshkent vaqti
        </span>
      </div>

      {/* Date Tabs (Bugun, Ertaga, etc.) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1.5 no-scrollbar">
        {dates.map((dateOpt, idx) => {
          const isSelected = idx === activeDateIndex;
          return (
            <button
              key={dateOpt.dateString}
              id={`date-tab-${dateOpt.dateString}`}
              type="button"
              onClick={() => setActiveDateIndex(idx)}
              className={`flex-1 min-w-[90px] py-2 px-2.5 rounded-xl border text-center transition-all shrink-0 cursor-pointer ${
                isSelected
                  ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm ring-2 ring-emerald-500/20'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-bold leading-tight">
                {dateOpt.dayNameUz}
              </div>
              <div className={`text-[10px] ${isSelected ? 'text-emerald-100' : 'text-slate-400'}`}>
                {dateOpt.formattedDateUz}
              </div>
            </button>
          );
        })}
      </div>

      {/* Slots Grid */}
      <div className="space-y-2">
        {loading ? (
          <div className="py-6 text-center text-xs text-slate-400">
            Vaqt slotlari yuklanmoqda...
          </div>
        ) : slotAvailabilities.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500">
            Ushbu kunda yetkazib berish slotlari mavjud emas.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {slotAvailabilities.map((item) => {
              const { slot, isAvailable, remainingCapacity, reason } = item;
              const isSelected = selectedSlotId === slot.id;

              return (
                <button
                  key={slot.id}
                  id={`slot-card-${slot.id}`}
                  type="button"
                  disabled={!isAvailable}
                  onClick={() => isAvailable && activeDate && onSelectSlot(slot, activeDate)}
                  className={`relative p-3 rounded-xl border text-left transition-all flex items-center justify-between ${
                    isSelected
                      ? 'bg-emerald-50/80 border-emerald-500 text-slate-900 shadow-xs ring-1 ring-emerald-500'
                      : isAvailable
                      ? 'bg-white border-slate-200 hover:border-emerald-300 hover:bg-slate-50 text-slate-800 cursor-pointer'
                      : 'bg-slate-50/60 border-slate-200 text-slate-400 opacity-60 cursor-not-allowed'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      <span>{slot.labelUz || `${slot.startTime} - ${slot.endTime}`}</span>
                      {isSelected && (
                        <span className="w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex items-center gap-1.5">
                      {isAvailable ? (
                        remainingCapacity <= 4 ? (
                          <span className="text-[10px] font-semibold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">
                            ⚠️ {remainingCapacity} ta joy qoldi
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded">
                            ✓ {remainingCapacity} ta bo‘sh joy
                          </span>
                        )
                      ) : (
                        <span className="text-[10px] font-medium text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                          {reason || 'Mavjud emas'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Slot Time Icon or Capacity Bar */}
                  <div className="shrink-0 text-right">
                    <div className="text-[11px] font-semibold text-slate-500">
                      {slot.startTime}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Slot Confirmation Bar */}
      {selectedSlotId && activeDate && (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center gap-2 text-xs text-emerald-900">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Tanlangan vaqt: <b>{activeDate.dayNameUz}, {slotAvailabilities.find((s) => s.slot.id === selectedSlotId)?.slot.labelUz || ''}</b>
          </span>
        </div>
      )}
    </div>
  );
};
