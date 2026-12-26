import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  Clock,
  Calendar,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  RefreshCw,
  Zap,
  Users,
  AlertCircle,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import { DeliverySlot } from '../../types';
import { deliverySlotService, DateOption } from '../../services/deliverySlotService';
import { db } from '../../services/database';
import { authService } from '../../services/authService';
import { SwipeToDelete } from '../common/SwipeToDelete';

interface AdminDeliverySettingsTabProps {
  adminUser?: any;
}

export const AdminDeliverySettingsTab: React.FC<AdminDeliverySettingsTabProps> = ({ adminUser }) => {
  const [dates, setDates] = useState<DateOption[]>([]);
  const [activeDateIndex, setActiveDateIndex] = useState(0);
  const [slots, setSlots] = useState<DeliverySlot[]>([]);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<DeliverySlot | null>(null);

  // New slot form state
  const [newStartTime, setNewStartTime] = useState('08:00');
  const [newEndTime, setNewEndTime] = useState('10:00');
  const [newLabelUz, setNewLabelUz] = useState('');
  const [newCapacity, setNewCapacity] = useState(25);

  const loadDatesAndSlots = () => {
    const availableDates = deliverySlotService.getAvailableDates(7);
    setDates(availableDates);
    if (availableDates[activeDateIndex]) {
      const activeDateString = availableDates[activeDateIndex].dateString;
      const loaded = deliverySlotService.getAllSlots(activeDateString);
      setSlots(loaded);
    }
  };

  useEffect(() => {
    loadDatesAndSlots();
  }, [activeDateIndex]);

  const activeDate = dates[activeDateIndex];

  const handleToggleSlotActive = (slot: DeliverySlot) => {
    const updated = deliverySlotService.updateSlot(slot.id, { isActive: !slot.isActive });
    if (updated) {
      loadDatesAndSlots();
    }
  };

  const handleUpdateCapacity = (slot: DeliverySlot, delta: number) => {
    const newCap = Math.max(1, slot.capacity + delta);
    const updated = deliverySlotService.updateSlot(slot.id, { capacity: newCap });
    if (updated) {
      loadDatesAndSlots();
    }
  };

  const canManageDelivery = authService.isSuperAdmin() || authService.getAdminSession().isAuthenticated;

  const deleteSlotViaApi = async (slotId: string) => {
    const res = await fetch(`/api/admin/delivery-slots/${encodeURIComponent(slotId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { ...authService.getAdminAuthHeaders() },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 404) {
      throw new Error(data.error || 'Slotni o‘chirib bo‘lmadi');
    }
    deliverySlotService.deleteSlot(slotId);
    loadDatesAndSlots();
  };

  const handleDeleteSlot = async (slotId: string) => {
    if (window.confirm('Haqiqatan ham ushbu yetkazib berish slotini o‘chirmoqchimisiz?')) {
      try {
        await deleteSlotViaApi(slotId);
      } catch {}
    }
  };

  const handleSaveNewSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDate) return;

    const label = newLabelUz.trim() || `${newStartTime} - ${newEndTime}`;
    deliverySlotService.createSlot({
      date: activeDate.dateString,
      startTime: newStartTime,
      endTime: newEndTime,
      labelUz: label,
      labelRu: label,
      capacity: Number(newCapacity) || 20,
      bookedCount: 0,
      isActive: true,
    });

    setIsAddModalOpen(false);
    setNewLabelUz('');
    loadDatesAndSlots();
  };

  const handleResetDaySlots = () => {
    if (!activeDate) return;
    if (window.confirm(`${activeDate.dayNameUz} uchun barcha standart slotlarni qayta yaratmoqchimisiz?`)) {
      // Clear current date slots
      slots.forEach((s) => deliverySlotService.deleteSlot(s.id));
      // Re-ensure defaults
      deliverySlotService.ensureSlotsForDate(activeDate.dateString);
      loadDatesAndSlots();
    }
  };

  return (
    <div id="admin-delivery-slots-container" className="space-y-6">
      {/* Top Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-emerald-600" />
            <span>Yetkazib berish vaqt slotlari boshqaruvi</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Kunlik buyurtmalar sig‘imi (capacity) va vaqt oralig‘i sozlamalari
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetDaySlots}
            className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
            <span>Standart slotlarni to‘ldirish</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Slot qo‘shish</span>
          </button>
        </div>
      </div>

      {/* Date Switcher Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {dates.map((dateOpt, idx) => {
          const isSelected = idx === activeDateIndex;
          return (
            <button
              key={dateOpt.dateString}
              type="button"
              onClick={() => setActiveDateIndex(idx)}
              className={`min-w-[110px] py-2.5 px-3 rounded-2xl border text-center transition-all cursor-pointer ${
                isSelected
                  ? 'bg-slate-900 border-slate-900 text-white shadow-md'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="text-xs font-bold">{dateOpt.dayNameUz}</div>
              <div className={`text-[10px] ${isSelected ? 'text-slate-300' : 'text-slate-400'}`}>
                {dateOpt.formattedDateUz}
              </div>
            </button>
          );
        })}
      </div>

      {/* Slots List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {slots.length === 0 ? (
          <div className="col-span-full p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs">
            <Clock className="w-10 h-10 mx-auto text-slate-300 mb-2" />
            Tanlangan kunda hech qanday slot yo‘q. "Standart slotlarni to‘ldirish" tugmasini bosing.
          </div>
        ) : (
          slots.map((slot) => {
            const available = Math.max(0, slot.capacity - slot.bookedCount);
            const fillPercentage = Math.min(100, Math.round((slot.bookedCount / slot.capacity) * 100));

            return (
              <SwipeToDelete
                key={slot.id}
                itemId={slot.id}
                scope="delivery-slots"
                disabled={!canManageDelivery}
                confirmRequired
                confirmTitle="Yetkazib berish slotini o‘chirish"
                confirmMessage={`"${slot.labelUz}" vaqt slotini o‘chirmoqchimisiz?`}
                confirmLabel="O‘chirish"
                deleteLabel="O‘chirish"
                successMessage={`"${slot.labelUz}" sloti o‘chirildi`}
                roundedClassName="rounded-2xl"
                onDelete={() => deleteSlotViaApi(slot.id)}
              >
                <div
                  id={`admin-slot-card-${slot.id}`}
                  className={`p-4 rounded-2xl bg-white border transition-all ${
                    slot.isActive ? 'border-slate-200/80 shadow-xs' : 'border-slate-200 bg-slate-50/70 opacity-70'
                  }`}
                >
                {/* Slot Header */}
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold text-xs">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">{slot.labelUz}</h4>
                      <p className="text-[10px] text-slate-400">{slot.startTime} - {slot.endTime}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleSlotActive(slot)}
                    className="cursor-pointer"
                    title={slot.isActive ? 'Faol slot' : 'Nofaol slot'}
                  >
                    {slot.isActive ? (
                      <ToggleRight className="w-7 h-7 text-emerald-600" />
                    ) : (
                      <ToggleLeft className="w-7 h-7 text-slate-400" />
                    )}
                  </button>
                </div>

                {/* Capacity Progress Bar */}
                <div className="py-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium">Band qilingan:</span>
                    <span className="font-bold text-slate-800">
                      {slot.bookedCount} / {slot.capacity}
                    </span>
                  </div>

                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        fillPercentage >= 90
                          ? 'bg-red-500'
                          : fillPercentage >= 60
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${fillPercentage}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Qolgan joy: <b className="text-slate-700">{available} ta</b></span>
                    <span>{fillPercentage}% to‘lgan</span>
                  </div>
                </div>

                {/* Slot Controls */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => handleUpdateCapacity(slot, -5)}
                      className="w-6 h-6 rounded-lg bg-white text-slate-700 font-bold text-xs flex items-center justify-center hover:bg-slate-200"
                    >
                      -
                    </button>
                    <span className="text-xs font-bold text-slate-800 px-1.5">{slot.capacity}</span>
                    <button
                      type="button"
                      onClick={() => handleUpdateCapacity(slot, +5)}
                      className="w-6 h-6 rounded-lg bg-white text-slate-700 font-bold text-xs flex items-center justify-center hover:bg-slate-200"
                    >
                      +
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteSlot(slot.id)}
                    className="p-1.5 rounded-xl text-red-500 hover:bg-red-50 transition-colors"
                    title="O‘chirish"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              </SwipeToDelete>
            );
          })
        )}
      </div>

      {/* Add Slot Modal */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsAddModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Yangi yetkazib berish sloti</h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewSlot} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Boshlanish vaqti</label>
                  <input
                    type="time"
                    value={newStartTime}
                    onChange={(e) => setNewStartTime(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:border-emerald-500 outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tugash vaqti</label>
                  <input
                    type="time"
                    value={newEndTime}
                    onChange={(e) => setNewEndTime(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:border-emerald-500 outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Slot nomi (Ixtiyoriy)</label>
                <input
                  type="text"
                  value={newLabelUz}
                  onChange={(e) => setNewLabelUz(e.target.value)}
                  placeholder="Masalan: 14:00 - 16:00 (Kunduzgi)"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:border-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Sig‘im (Buyurtmalar soni)</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={newCapacity}
                  onChange={(e) => setNewCapacity(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:border-emerald-500 outline-none"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
                >
                  Saqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
