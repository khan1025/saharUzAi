import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Star,
  ShieldCheck,
  Search,
  Filter,
  Eye,
  EyeOff,
  MessageSquare,
  CornerDownRight,
  Trash2,
  CheckCircle,
  AlertCircle,
  Clock,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import { ProductReview, ReviewStatus } from '../../types';
import { reviewService } from '../../services/reviewService';
import { db } from '../../services/database';
import { authService } from '../../services/authService';
import { SwipeToDelete } from '../common/SwipeToDelete';

interface AdminReviewsTabProps {
  adminUser?: any;
}

export const AdminReviewsTab: React.FC<AdminReviewsTabProps> = ({ adminUser }) => {
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ReviewStatus>('ALL');
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [replyingReviewId, setReplyingReviewId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadReviews = () => {
    const all = reviewService.getAllReviews();
    setReviews(all);
  };

  useEffect(() => {
    loadReviews();
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Filter reviews
  const filteredReviews = reviews.filter((r) => {
    if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
    if (starFilter !== null && Math.round(r.rating) !== starFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchCustomer = (r.customerName || '').toLowerCase().includes(q);
      const matchProduct = (r.productName || '').toLowerCase().includes(q);
      const matchComment = (r.comment || '').toLowerCase().includes(q);
      const matchOrder = (r.orderNumber || '').toLowerCase().includes(q);
      return matchCustomer || matchProduct || matchComment || matchOrder;
    }
    return true;
  });

  // Aggregate Metrics
  const totalReviews = reviews.length;
  const publishedCount = reviews.filter((r) => r.status === 'PUBLISHED').length;
  const hiddenCount = reviews.filter((r) => r.status === 'HIDDEN').length;
  const avgRating = totalReviews > 0
    ? (reviews.reduce((acc, r) => acc + r.rating, 0) / totalReviews).toFixed(1)
    : '5.0';

  const handleToggleStatus = (review: ProductReview) => {
    const newStatus: ReviewStatus = review.status === 'PUBLISHED' ? 'HIDDEN' : 'PUBLISHED';
    const updated = reviewService.updateReviewStatus(
      review.id,
      newStatus,
      adminUser?.id || 'admin-1',
      adminUser?.name || 'Super Admin'
    );
    if (updated) {
      loadReviews();
      showToast(newStatus === 'PUBLISHED' ? 'Sharh saytda e‘lon qilindi' : 'Sharh yashirildi');
    }
  };

  const handleSendReply = (reviewId: string) => {
    if (!replyText.trim()) return;
    const adminName = adminUser?.name || 'SAHAR.UZ Qo‘llab-quvvatlash';
    const updated = reviewService.replyToReview(reviewId, replyText.trim(), adminName);
    if (updated) {
      setReplyingReviewId(null);
      setReplyText('');
      loadReviews();
      showToast('Rasmiy do‘kon javobi saqlandi');
    }
  };

  const deleteReviewViaApi = async (reviewId: string) => {
    const res = await fetch(`/api/admin/reviews/${encodeURIComponent(reviewId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: authService.getAdminAuthHeaders(),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Sharhni o‘chirishda xatolik yuz berdi');
    }
    reviewService.deleteReview(reviewId, adminUser?.id || 'admin-1', adminUser?.name || 'Super Admin');
    loadReviews();
    showToast('Sharh o‘chirildi');
  };

  const handleDelete = async (reviewId: string) => {
    if (window.confirm('Haqiqatan ham ushbu sharhni butunlay o‘chirmoqchimisiz?')) {
      try {
        await deleteReviewViaApi(reviewId);
      } catch (e: any) {
        showToast(e?.message || 'Sharhni o‘chirishda xatolik');
      }
    }
  };

  return (
    <div id="admin-reviews-tab-container" className="space-y-6">
      {/* Toast */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-5 right-5 z-50 px-4 py-3 bg-slate-900 text-white text-xs font-semibold rounded-2xl shadow-xl flex items-center gap-2 border border-slate-700"
          >
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Metrics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-bold text-slate-400 uppercase">Jami sharhlar</div>
          <div className="text-2xl font-black text-slate-900 mt-1">{totalReviews}</div>
          <div className="text-[11px] text-emerald-600 font-medium mt-0.5">Tasdiqlangan xaridlar</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-bold text-slate-400 uppercase">O‘rtacha baho</div>
          <div className="text-2xl font-black text-slate-900 mt-1 flex items-center gap-1.5">
            <span>{avgRating}</span>
            <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
          </div>
          <div className="text-[11px] text-slate-500 font-medium mt-0.5">5.0 shkalasida</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-bold text-slate-400 uppercase">E‘lon qilingan</div>
          <div className="text-2xl font-black text-emerald-600 mt-1">{publishedCount}</div>
          <div className="text-[11px] text-slate-400 font-medium mt-0.5">Saytda ko‘rinadi</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-[11px] font-bold text-slate-400 uppercase">Yashirilgan</div>
          <div className="text-2xl font-black text-amber-600 mt-1">{hiddenCount}</div>
          <div className="text-[11px] text-slate-400 font-medium mt-0.5">Moderatsiyada</div>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Mijoz ismi, mahsulot yoki sharh matni bo‘yicha qidirish..."
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-emerald-500 transition-colors"
            />
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(['ALL', 'PUBLISHED', 'HIDDEN'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st === 'ALL' ? 'Barchasi' : st === 'PUBLISHED' ? 'Ko‘rsatilgan' : 'Yashirilgan'}
              </button>
            ))}
          </div>
        </div>

        {/* Star Rating Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-slate-100">
          <span className="text-xs font-bold text-slate-400 mr-1">Baho:</span>
          <button
            onClick={() => setStarFilter(null)}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
              starFilter === null ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            Hammasi
          </button>
          {[5, 4, 3, 2, 1].map((s) => (
            <button
              key={s}
              onClick={() => setStarFilter(starFilter === s ? null : s)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 ${
                starFilter === s ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              <span>{s}</span>
              <Star className="w-3 h-3 fill-current" />
            </button>
          ))}
        </div>
      </div>

      {/* Reviews List */}
      <div className="space-y-3">
        {filteredReviews.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs">
            <MessageSquare className="w-10 h-10 mx-auto text-slate-300 mb-2" />
            Qidiruv bo‘yicha hech qanday sharh topilmadi.
          </div>
        ) : (
          filteredReviews.map((rev) => {
            const isPublished = rev.status === 'PUBLISHED';
            const isReplying = replyingReviewId === rev.id;

            return (
              <SwipeToDelete
                key={rev.id}
                itemId={rev.id}
                scope="admin-reviews"
                confirmRequired
                confirmTitle="Sharhni o‘chirish"
                confirmMessage={`${rev.customerName || 'Mijoz'} tomonidan yozilgan sharhni butunlay o‘chirmoqchimisiz?`}
                deleteLabel="O‘chirish"
                successMessage="Sharh o‘chirildi"
                roundedClassName="rounded-2xl"
                onDelete={() => deleteReviewViaApi(rev.id)}
              >
              <div
                id={`admin-review-card-${rev.id}`}
                className={`p-4 sm:p-5 rounded-2xl bg-white border transition-all ${
                  isPublished ? 'border-slate-200 shadow-xs' : 'border-amber-200 bg-amber-50/20'
                }`}
              >
                {/* Header Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <img
                      src={rev.productImage || 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=100&auto=format&fit=crop&q=80'}
                      alt={rev.productName || 'Mahsulot'}
                      className="w-10 h-10 rounded-xl object-cover border border-slate-100"
                      referrerPolicy="no-referrer"
                    />
                    <div>
                      <div className="text-xs font-bold text-slate-900">{rev.productName || 'Mahsulot'}</div>
                      <div className="text-[11px] text-slate-400">
                        Mijoz: <b className="text-slate-700">{rev.customerName}</b>
                        {rev.orderNumber && ` • Buyurtma #${rev.orderNumber}`}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-center">
                    <div className="flex items-center gap-0.5 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200/60">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`w-3.5 h-3.5 ${
                            s <= rev.rating ? 'text-amber-400 fill-amber-400' : 'text-slate-200 fill-slate-200'
                          }`}
                        />
                      ))}
                      <span className="ml-1 text-xs font-bold text-amber-900">{rev.rating}</span>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${
                        isPublished
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {isPublished ? 'Faol (Saytda)' : 'Yashirilgan'}
                    </span>
                  </div>
                </div>

                {/* Comment Body */}
                <div className="py-3 space-y-2">
                  <p className="text-xs text-slate-800 leading-relaxed font-medium">
                    "{rev.comment || 'Izoh yozilmagan'}"
                  </p>

                  {/* Attached Photos */}
                  {rev.photos && rev.photos.length > 0 && (
                    <div className="flex items-center gap-2 pt-1">
                      {rev.photos.map((ph, idx) => (
                        <a
                          key={idx}
                          href={ph}
                          target="_blank"
                          rel="noreferrer"
                          className="w-14 h-14 rounded-xl overflow-hidden border border-slate-200 hover:opacity-80 transition-opacity"
                        >
                          <img src={ph} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        </a>
                      ))}
                    </div>
                  )}

                  {/* Store Reply if exists */}
                  {rev.adminResponse && (
                    <div className="mt-2 p-3 bg-emerald-50 rounded-xl border border-emerald-100 space-y-1 text-xs">
                      <div className="font-bold text-emerald-950 flex items-center gap-1.5">
                        <CornerDownRight className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{rev.adminResponse.adminName}</span>
                        <span className="text-[10px] font-normal text-slate-400">
                          ({new Date(rev.adminResponse.respondedAt).toLocaleDateString()})
                        </span>
                      </div>
                      <p className="text-slate-700 pl-4 italic">
                        "{rev.adminResponse.message}"
                      </p>
                    </div>
                  )}

                  {/* Reply Input Box */}
                  {isReplying && (
                    <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                      <textarea
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Mijozga do‘kon nomidan javob yozing..."
                        rows={2}
                        className="w-full text-xs text-slate-900 bg-white border border-slate-200 rounded-lg p-2 focus:outline-none focus:border-emerald-500 resize-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingReviewId(null);
                            setReplyText('');
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200"
                        >
                          Bekor qilish
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendReply(rev.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1"
                        >
                          <Send className="w-3 h-3" />
                          <span>Javobni yuborish</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer Action Buttons */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                    <Clock className="w-3 h-3" />
                    <span>{new Date(rev.createdAt).toLocaleString('uz-UZ')}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReplyingReviewId(isReplying ? null : rev.id);
                        setReplyText(rev.adminResponse?.message || '');
                      }}
                      className="px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-slate-500" />
                      <span>{rev.adminResponse ? 'Javobni tahrirlash' : 'Javob berish'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleStatus(rev)}
                      className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1 transition-colors ${
                        isPublished
                          ? 'border-amber-200 text-amber-700 bg-amber-50 hover:bg-amber-100'
                          : 'border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                      }`}
                    >
                      {isPublished ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Yashirish</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Ko‘rsatish</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(rev.id)}
                      className="p-1.5 rounded-xl text-red-500 hover:bg-red-50 hover:text-red-700 transition-colors"
                      title="O‘chirish"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
              </SwipeToDelete>
            );
          })
        )}
      </div>
    </div>
  );
};
