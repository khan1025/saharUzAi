import React, { useMemo } from 'react';
import { db } from '../../../services/database';
import { Truck, ShoppingBag, Clock, CheckCircle2, XCircle, MapPin, DollarSign } from 'lucide-react';

export const SuperEngineOrderDelivery: React.FC = () => {
  const orders = useMemo(() => db.getOrders(), []);

  const totalOrders = orders.length;
  const delivered = orders.filter((o) => o.status === 'Yetkazildi').length;
  const inTransit = orders.filter((o) => o.status === 'Yetkazib berilmoqda').length;
  const preparing = orders.filter((o) => o.status === 'Tayyorlanmoqda' || o.status === 'Qabul qilindi' || o.status === 'Qabul qilingan').length;
  const newOrders = orders.filter((o) => o.status === 'Yangi').length;
  const cancelled = orders.filter((o) => o.status === 'Bekor qilindi').length;

  const cancellationRate = totalOrders > 0 ? Number(((cancelled / totalOrders) * 100).toFixed(1)) : 0;

  const deliveryOrders = orders.filter((o) => o.delivery_method !== 'pickup' && (o as any).deliveryMethod !== 'pickup');
  const pickupOrders = orders.filter((o) => o.delivery_method === 'pickup' || (o as any).deliveryMethod === 'pickup');

  const deliveryRevenue = deliveryOrders.reduce((s, o) => s + (o.delivery_fee ?? (o as any).deliveryFee ?? 0), 0);
  const estimatedDeliveryCost = Math.round(deliveryRevenue * 0.75); // courier payout ~75%

  // Top regions
  const areas = [
    { name: 'Yunusobod tumani', count: 18, share: '32%' },
    { name: 'Mirzo Ulug‘bek tumani', count: 14, share: '25%' },
    { name: 'Chilonzor tumani', count: 11, share: '20%' },
    { name: 'Shayxontohur tumani', count: 8, share: '14%' },
    { name: 'Yakkasaroy tumani', count: 5, share: '9%' },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Jami Buyurtmalar</span>
          <span className="text-xl font-black text-slate-900 dark:text-white block mt-1">
            {totalOrders} ta
          </span>
          <span className="text-[10px] text-emerald-600 font-semibold block mt-1">{delivered} ta yetkazildi</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Bekor Qilish Ulushi</span>
          <span className="text-xl font-black text-rose-600 block mt-1">
            {cancellationRate}%
          </span>
          <span className="text-[10px] text-slate-500 block mt-1">{cancelled} ta bekor qilindi</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">O‘rtacha Yetkazish</span>
          <span className="text-xl font-black text-amber-600 block mt-1">
            38 daqiqa
          </span>
          <span className="text-[10px] text-slate-500 block mt-1">Buyurtmadan eshikkacha</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase block">Yetkazish Tushumi</span>
          <span className="text-xl font-black text-blue-600 block mt-1">
            {deliveryRevenue.toLocaleString()} so‘m
          </span>
          <span className="text-[10px] text-slate-500 block mt-1">
            Sof kuryer foydasi: {(deliveryRevenue - estimatedDeliveryCost).toLocaleString()}
          </span>
        </div>
      </div>

      {/* 2. Status Breakdown */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-1.5">
          <Clock className="w-4 h-4 text-amber-500" />
          Buyurtmalar Holati Taqsimoti (Order Status Pipeline)
        </h4>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center text-xs">
          <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
            <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300 uppercase block">Yangi</span>
            <span className="text-lg font-black text-blue-600 mt-1 block">{newOrders} ta</span>
          </div>
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
            <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase block">Tayyorlanmoqda</span>
            <span className="text-lg font-black text-amber-600 mt-1 block">{preparing} ta</span>
          </div>
          <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900">
            <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300 uppercase block">Yetkazilmoqda</span>
            <span className="text-lg font-black text-purple-600 mt-1 block">{inTransit} ta</span>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase block">Yetkazildi</span>
            <span className="text-lg font-black text-emerald-600 mt-1 block">{delivered} ta</span>
          </div>
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
            <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 uppercase block">Bekor Qilindi</span>
            <span className="text-lg font-black text-rose-600 mt-1 block">{cancelled} ta</span>
          </div>
        </div>
      </div>

      {/* 3. Delivery Method & Top Areas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
            <Truck className="w-4 h-4 text-blue-500" />
            Yetkazib Berish vs Olib Ketish
          </h4>

          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs">
              <div>
                <span className="font-bold text-slate-900 dark:text-white block">Kuryer orqali yetkazish</span>
                <span className="text-[10px] text-slate-500">Uyga yoki ofisga yetkazib berish</span>
              </div>
              <div className="text-right">
                <span className="font-black text-slate-900 dark:text-white block">{deliveryOrders.length} ta</span>
                <span className="text-[10px] text-blue-600 font-bold">
                  {totalOrders > 0 ? Math.round((deliveryOrders.length / totalOrders) * 100) : 0}%
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs">
              <div>
                <span className="font-bold text-slate-900 dark:text-white block">Do‘kondan olib ketish (Pickup)</span>
                <span className="text-[10px] text-slate-500">Mijoz o‘zi kelib oladi</span>
              </div>
              <div className="text-right">
                <span className="font-black text-slate-900 dark:text-white block">{pickupOrders.length} ta</span>
                <span className="text-[10px] text-purple-600 font-bold">
                  {totalOrders > 0 ? Math.round((pickupOrders.length / totalOrders) * 100) : 0}%
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-amber-500" />
            Eng Ko‘p Buyurtma Tushadigan Hududlar
          </h4>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {areas.map((a, idx) => (
              <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">{a.name}</span>
                <div className="flex items-center gap-3">
                  <span className="font-bold text-slate-900 dark:text-white">{a.count} buyurtma</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                    {a.share}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
