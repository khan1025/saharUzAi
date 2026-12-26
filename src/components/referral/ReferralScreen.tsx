import React, { useState, useEffect } from 'react';
import {
  Users,
  Copy,
  Check,
  Share2,
  Gift,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  QrCode,
  Clock,
  CheckCircle2,
  Coins,
  ChevronLeft,
  Info,
  Award,
} from 'lucide-react';
import { referralService } from '../../services/referralService';
import { CustomerReferralStats, Language, Customer } from '../../types';
import { haptic } from '../../utils/haptic';

interface ReferralScreenProps {
  customer: Customer;
  language: Language;
  onBack: () => void;
  onNavigateToCatalog?: () => void;
}

export const ReferralScreen: React.FC<ReferralScreenProps> = ({
  customer,
  language,
  onBack,
  onNavigateToCatalog,
}) => {
  const [stats, setStats] = useState<CustomerReferralStats | null>(null);
  const [copied, setCopied] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [inputCode, setInputCode] = useState('');
  const [applyingCode, setApplyingCode] = useState(false);
  const [attributeMsg, setAttributeMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isUz = language === 'uz';

  const loadStats = () => {
    const data = referralService.getCustomerStats(customer.id);
    setStats(data);
  };

  useEffect(() => {
    loadStats();
  }, [customer.id]);

  const handleCopyCode = () => {
    if (!stats) return;
    haptic.impact('light');
    navigator.clipboard?.writeText(stats.referralCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleShare = () => {
    if (!stats) return;
    haptic.impact('medium');

    const shareUrl = stats.shareLink;
    const shareText = stats.shareMessage;

    // If Telegram WebApp is available, use Telegram's native share / openTelegramLink
    if (window.Telegram?.WebApp?.openTelegramLink) {
      const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`;
      window.Telegram.WebApp.openTelegramLink(tgShareUrl);
      return;
    }

    if (navigator.share) {
      navigator
        .share({
          title: 'SAHAR.UZ – Taklif bonusi',
          text: shareText,
          url: shareUrl,
        })
        .catch(() => {
          handleCopyCode();
        });
    } else {
      const tgShareUrl = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`;
      window.open(tgShareUrl, '_blank');
    }
  };

  const handleApplyFriendCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputCode.trim()) return;

    haptic.impact('medium');
    setApplyingCode(true);
    setAttributeMsg(null);

    const result = referralService.attributeCustomerReferral(inputCode.trim(), customer.id);
    setApplyingCode(false);

    if (result.success) {
      haptic.notification('success');
      setAttributeMsg({
        type: 'success',
        text: isUz
          ? '🎉 Promokod qabul qilindi! Birinchi xaridingizdan so‘ng bonus beriladi.'
          : '🎉 Промокод активирован! После первого заказа вам будет начислен бонус.',
      });
      setInputCode('');
      loadStats();
    } else {
      haptic.notification('error');
      setAttributeMsg({
        type: 'error',
        text: result.error || (isUz ? 'Promokod kiritishda xatolik' : 'Ошибка применения промокода'),
      });
    }
  };

  if (!stats) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-emerald-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 pb-24">
      {/* Header */}
      <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between shadow-xs">
        <button
          id="btn-referral-back"
          onClick={() => {
            haptic.impact('light');
            onBack();
          }}
          className="p-2 -ml-2 rounded-xl text-slate-600 hover:bg-slate-100 active:bg-slate-200 transition-colors"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Gift className="w-5 h-5 text-emerald-600" />
          {isUz ? 'Do‘stni taklif qilish' : 'Пригласи друга'}
        </h1>
        <button
          id="btn-referral-qr-toggle"
          onClick={() => {
            haptic.impact('light');
            setShowQR(!showQR);
          }}
          className="p-2 -mr-2 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors"
          title="QR Kod"
        >
          <QrCode className="w-5 h-5 text-slate-700" />
        </button>
      </div>

      <div className="max-w-xl mx-auto px-4 py-4 space-y-4">
        {/* Hero Card */}
        <div className="bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 rounded-2xl p-5 text-white shadow-md relative overflow-hidden">
          <div className="absolute right-0 top-0 translate-x-4 -translate-y-4 opacity-10 pointer-events-none">
            <Gift className="w-48 h-48" />
          </div>

          <div className="relative z-10 space-y-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white/15 backdrop-blur-md rounded-full text-xs font-semibold tracking-wide text-emerald-100">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              {isUz ? '13-BOSQICH: REFERRAL DASTURI' : 'РЕФЕРАЛЬНАЯ ПРОГРАММА'}
            </span>

            <h2 className="text-2xl font-black leading-tight">
              {isUz
                ? `Har bir do‘stingiz uchun ${stats.referrerBonusPerFriend.toLocaleString()} so‘m!`
                : `По ${stats.referrerBonusPerFriend.toLocaleString()} сум за каждого друга!`}
            </h2>

            <p className="text-sm text-emerald-100 leading-relaxed">
              {isUz
                ? `Do‘stingiz sizning havolangiz orqali ro‘yxatdan o‘tib, birinchi buyurtmasini (min. ${stats.minOrderAmount.toLocaleString()} so‘m) qabul qilgach, ikkingizga ham keshbek beriladi.`
                : `Когда ваш друг совершит первый заказ от ${stats.minOrderAmount.toLocaleString()} сум, вы оба получите кэшбэк на счет.`}
            </p>
          </div>
        </div>

        {/* Unique Referral Code Card */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {isUz ? 'Sizning shaxsiy promokodingiz' : 'Ваш персональный промокод'}
            </span>
            <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              {isUz ? 'Rasmiy havola' : 'Официальный'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex-1 bg-slate-50 border-2 border-dashed border-slate-300 rounded-xl px-4 py-3 flex items-center justify-between">
              <span className="text-xl font-mono font-black text-slate-900 tracking-wider">
                {stats.referralCode}
              </span>
              <button
                id="btn-copy-referral-code"
                onClick={handleCopyCode}
                className="flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-100 hover:bg-emerald-200 px-3 py-1.5 rounded-lg transition-colors active:scale-95"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-700" />
                    <span>{isUz ? 'Nusxalandi!' : 'Скопировано!'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>{isUz ? 'Nusxa olish' : 'Копировать'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              id="btn-share-referral"
              onClick={handleShare}
              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl font-bold flex items-center justify-center gap-2 shadow-xs transition-all active:scale-[0.98]"
            >
              <Share2 className="w-5 h-5" />
              <span>{isUz ? 'Do‘stlarga ulashish' : 'Поделиться с друзьями'}</span>
            </button>

            <button
              id="btn-show-referral-qr"
              onClick={() => {
                haptic.impact('light');
                setShowQR(!showQR);
              }}
              className="w-full py-3 px-4 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-800 rounded-xl font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <QrCode className="w-5 h-5 text-slate-600" />
              <span>{showQR ? (isUz ? 'QR kodni yashirish' : 'Скрыть QR') : (isUz ? 'QR kod ko‘rsatish' : 'Показать QR-код')}</span>
            </button>
          </div>

          {/* QR Code view */}
          {showQR && (
            <div className="pt-3 border-t border-slate-100 flex flex-col items-center justify-center text-center space-y-2">
              <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-xs">
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(stats.shareLink)}`}
                  alt="Referral QR Code"
                  className="w-40 h-40 object-contain rounded-lg"
                  loading="lazy"
                />
              </div>
              <p className="text-xs text-slate-500 max-w-xs">
                {isUz
                  ? 'Do‘stingiz telefon kamerasini ushbu QR kodga qaratsa, SAHAR.UZ avtomatik ochiladi.'
                  : 'Друг может отсканировать QR-код камерой смартфона для быстрого входа.'}
              </p>
            </div>
          )}
        </div>

        {/* Stats Overview */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Coins className="w-4 h-4 text-emerald-600" />
            {isUz ? 'Sizning natijalaringiz' : 'Ваши результаты'}
          </h3>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
              <p className="text-xs text-slate-500 font-medium">
                {isUz ? 'Taklif qilingan' : 'Приглашено'}
              </p>
              <p className="text-xl font-black text-slate-900 mt-1">
                {stats.totalInvited}
              </p>
            </div>

            <div className="bg-amber-50 p-3.5 rounded-xl border border-amber-100">
              <p className="text-xs text-amber-700 font-medium">
                {isUz ? 'Kutilmoqda' : 'В ожидании'}
              </p>
              <p className="text-xl font-black text-amber-900 mt-1">
                {stats.pendingCount}
              </p>
            </div>

            <div className="bg-blue-50 p-3.5 rounded-xl border border-blue-100">
              <p className="text-xs text-blue-700 font-medium">
                {isUz ? 'Bajarilgan' : 'Завершено'}
              </p>
              <p className="text-xl font-black text-blue-900 mt-1">
                {stats.rewardedCount}
              </p>
            </div>

            <div className="bg-emerald-50 p-3.5 rounded-xl border border-emerald-100">
              <p className="text-xs text-emerald-700 font-medium">
                {isUz ? 'Ishlangan bonus' : 'Заработано'}
              </p>
              <p className="text-lg font-black text-emerald-700 mt-1">
                +{stats.totalEarnedBonus.toLocaleString()}
              </p>
            </div>
          </div>
        </div>

        {/* How It Works (3 Steps) */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Info className="w-4 h-4 text-emerald-600" />
            {isUz ? 'Dastur qanday ishlaydi?' : 'Как это работает?'}
          </h3>

          <div className="space-y-3">
            <div className="flex items-start gap-3.5">
              <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 font-black text-sm flex items-center justify-center shrink-0">
                1
              </div>
              <div className="space-y-0.5">
                <h4 className="text-sm font-bold text-slate-900">
                  {isUz ? 'Havolani do‘stlarga yuboring' : 'Отправьте ссылку другу'}
                </h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {isUz
                    ? 'Telegram, Instagram yoki boshqa tarmoqlar orqali shaxsiy havolangizni ulashing.'
                    : 'Поделитесь вашей ссылкой через Telegram или другие мессенджеры.'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 font-black text-sm flex items-center justify-center shrink-0">
                2
              </div>
              <div className="space-y-0.5">
                <h4 className="text-sm font-bold text-slate-900">
                  {isUz ? 'Do‘stingiz xarid qilsin' : 'Друг оформляет заказ'}
                </h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {isUz
                    ? `Do‘stingiz SAHAR.UZ dan kamida ${stats.minOrderAmount.toLocaleString()} so‘mlik mahsulotlarga buyurtma beradi.`
                    : `Друг делает заказ на сумму от ${stats.minOrderAmount.toLocaleString()} сум с доставкой.`}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="w-8 h-8 rounded-full bg-emerald-600 text-white font-black text-sm flex items-center justify-center shrink-0">
                3
              </div>
              <div className="space-y-0.5">
                <h4 className="text-sm font-bold text-emerald-900">
                  {isUz ? 'Har ikkingiz bonus olasiz!' : 'Оба получают бонус!'}
                </h4>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {isUz
                    ? `Buyurtma yetkazilishi bilan sizga va do‘stingizga ${stats.referrerBonusPerFriend.toLocaleString()} so‘mdan keshbek beriladi.`
                    : `При доставке заказа вам и другу моментально начисляется по ${stats.referrerBonusPerFriend.toLocaleString()} сум бонуса.`}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Apply Friend Promo Code Form */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-600" />
            {isUz ? 'Sizni do‘stingiz taklif qildimi?' : 'Вас пригласил друг?'}
          </h3>
          <p className="text-xs text-slate-500">
            {isUz
              ? 'Do‘stingizning promokodini kiriting va xush kelibsiz bonusiga ega bo‘ling.'
              : 'Введите промокод друга для получения приветственного бонуса.'}
          </p>

          <form onSubmit={handleApplyFriendCode} className="flex gap-2">
            <input
              type="text"
              id="input-friend-referral-code"
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value.toUpperCase())}
              placeholder={isUz ? 'Masalan: SAHAR1025' : 'Например: SAHAR1025'}
              className="flex-1 bg-slate-50 border border-slate-300 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase tracking-wider text-slate-900 outline-hidden"
            />
            <button
              type="submit"
              id="btn-apply-referral-code"
              disabled={applyingCode || !inputCode.trim()}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold rounded-xl transition-colors shrink-0"
            >
              {applyingCode ? (isUz ? 'Tekshirilmoqda...' : 'Проверка...') : (isUz ? 'Faollashtirish' : 'Применить')}
            </button>
          </form>

          {attributeMsg && (
            <div
              className={`p-3 rounded-xl text-xs font-medium ${
                attributeMsg.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {attributeMsg.text}
            </div>
          )}
        </div>

        {/* Referral History / Friends List */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-600" />
              {isUz ? 'Taklif qilingan do‘stlar' : 'Приглашенные друзья'}
            </h3>
            <span className="text-xs font-semibold text-slate-400">
              {stats.history.length} ta
            </span>
          </div>

          {stats.history.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <Users className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-600">
                {isUz ? 'Hozircha hech kim taklif qilinmagan' : 'Пока нет приглашенных'}
              </p>
              <p className="text-xs text-slate-400 max-w-xs mx-auto">
                {isUz
                  ? 'Havolangizni do‘stlaringiz bilan ulashing va birgalikda keshbek ishlang!'
                  : 'Поделитесь ссылкой и получайте бонусы за каждого приглашенного друга.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.history.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold text-xs">
                      {item.friendDisplayName.charAt(0)}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {item.friendDisplayName}
                      </p>
                      <p className="text-xs text-slate-400">
                        {new Date(item.date).toLocaleDateString(isUz ? 'uz-UZ' : 'ru-RU')}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    {item.status === 'REWARDED' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        +{item.bonusEarned?.toLocaleString()} UZS
                      </span>
                    ) : item.status === 'REGISTERED' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 px-2 py-1 rounded-md">
                        <Clock className="w-3.5 h-3.5" />
                        {isUz ? 'Xarid kutilmoqda' : 'Ожидает покупки'}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">
                        {item.status}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
