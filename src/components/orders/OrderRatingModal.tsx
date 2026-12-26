import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Star, X, Check, Image as ImageIcon, MessageSquare, AlertCircle, Trash2, Edit3, ShieldCheck } from 'lucide-react';
import { Order, ProductReview } from '../../types';
import { reviewService, SubmitOrderReviewItem } from '../../services/reviewService';

interface OrderRatingModalProps {
  order: Order;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const RATING_SENTIMENTS: Record<number, { textUz: string; textRu: string; color: string }> = {
  1: { textUz: 'Juda yomon 😞', textRu: 'Очень плохо 😞', color: 'text-red-500' },
  2: { textUz: 'Qoniqarsiz 🙁', textRu: 'Неудовлетворительно 🙁', color: 'text-orange-500' },
  3: { textUz: 'O‘rtacha 😐', textRu: 'Средне 😐', color: 'text-amber-500' },
  4: { textUz: 'Yaxshi 🙂', textRu: 'Хорошо 🙂', color: 'text-emerald-500' },
  5: { textUz: 'A‘lo darajada! 🌟', textRu: 'Отлично! 🌟', color: 'text-emerald-600' },
};

export const OrderRatingModal: React.FC<OrderRatingModalProps> = ({
  order,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [productReviews, setProductReviews] = useState<
    Record<string, { rating: number; comment: string; photos: string[] }>
  >({});
  const [hoveredStars, setHoveredStars] = useState<Record<string, number>>({});
  const [existingReviews, setExistingReviews] = useState<ProductReview[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  const items = order.items || [];
  const customerId = order.customerId || order.customer_id || 'cust-1';

  // Load existing reviews for this order
  useEffect(() => {
    if (isOpen && order.id) {
      const revs = reviewService.getReviewsByOrder(order.id);
      setExistingReviews(revs);

      const initialMap: Record<string, { rating: number; comment: string; photos: string[] }> = {};
      items.forEach((item) => {
        const prodId = item.productId || item.product_id || '';
        const existing = revs.find((r) => r.productId === prodId || r.product_id === prodId);
        if (existing) {
          initialMap[prodId] = {
            rating: existing.rating,
            comment: existing.comment || '',
            photos: existing.photos || [],
          };
        } else {
          initialMap[prodId] = {
            rating: 5,
            comment: '',
            photos: [],
          };
        }
      });
      setProductReviews(initialMap);
      setIsEditing(revs.length === 0);
      setIsSuccess(false);
      setErrorMessage(null);
    }
  }, [isOpen, order.id]);

  if (!isOpen) return null;

  const handleRatingChange = (productId: string, rating: number) => {
    setProductReviews((prev) => ({
      ...prev,
      [productId]: {
        ...(prev[productId] || { comment: '', photos: [] }),
        rating,
      },
    }));
  };

  const handleCommentChange = (productId: string, comment: string) => {
    if (comment.length > 1000) return;
    setProductReviews((prev) => ({
      ...prev,
      [productId]: {
        ...(prev[productId] || { rating: 5, photos: [] }),
        comment,
      },
    }));
  };

  const handleAddSamplePhoto = (productId: string) => {
    const samplePhotos = [
      'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1542838132-92c53300491e?w=600&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=600&auto=format&fit=crop&q=80',
    ];
    const current = productReviews[productId]?.photos || [];
    if (current.length >= 3) return;
    const nextPhoto = samplePhotos[current.length % samplePhotos.length];
    setProductReviews((prev) => ({
      ...prev,
      [productId]: {
        ...(prev[productId] || { rating: 5, comment: '' }),
        photos: [...current, nextPhoto],
      },
    }));
  };

  const handleRemovePhoto = (productId: string, photoIdx: number) => {
    const current = productReviews[productId]?.photos || [];
    setProductReviews((prev) => ({
      ...prev,
      [productId]: {
        ...(prev[productId] || { rating: 5, comment: '' }),
        photos: current.filter((_, idx) => idx !== photoIdx),
      },
    }));
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);

    const reviewsToSubmit: SubmitOrderReviewItem[] = items.map((item) => {
      const prodId = item.productId || item.product_id || '';
      const data = productReviews[prodId] || { rating: 5, comment: '', photos: [] };
      return {
        productId: prodId,
        rating: data.rating,
        comment: data.comment,
        photos: data.photos,
      };
    });

    try {
      const res = reviewService.submitOrderReviews({
        orderId: order.id,
        customerId,
        customerName: order.customerName || order.customer?.name,
        customerPhone: order.customerPhone || order.customer?.phone,
        reviews: reviewsToSubmit,
      });

      if (res.success) {
        setIsSuccess(true);
        const updated = reviewService.getReviewsByOrder(order.id);
        setExistingReviews(updated);
        setIsEditing(false);
        if (onSuccess) onSuccess();
        setTimeout(() => {
          onClose();
        }, 1800);
      } else {
        setErrorMessage(res.error || 'Sharhlarni saqlashda xatolik yuz berdi');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Xatolik yuz berdi');
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasAlreadyRated = existingReviews.length > 0;

  return (
    <div
      id="order-rating-modal-overlay"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 40 }}
        transition={{ duration: 0.2 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-100 flex flex-col max-h-[90vh] overflow-hidden"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-emerald-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center shadow-sm">
              <Star className="w-5 h-5 fill-white text-emerald-500" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 leading-tight">
                {hasAlreadyRated && !isEditing ? 'Sizning baholaringiz' : 'Buyurtmangizni baholang'}
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                Buyurtma #{order.orderNumber || order.order_number || order.id}
              </p>
            </div>
          </div>
          <button
            id="close-order-rating-modal-btn"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center transition-colors shadow-xs"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Success Banner */}
        <AnimatePresence>
          {isSuccess && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="bg-emerald-600 text-white p-3 text-center text-sm font-medium flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4" />
              Sharhingiz uchun katta rahmat! Fikringiz biz uchun juda muhim.
            </motion.div>
          )}
        </AnimatePresence>

        {/* Error Message */}
        {errorMessage && (
          <div className="m-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Scrollable Content */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 divide-y divide-slate-100 flex-1">
          {/* Header verified badge */}
          <div className="flex items-center justify-between pb-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Tasdiqlangan xarid (Yetkazilgan)
            </span>
            {hasAlreadyRated && !isEditing && (
              <button
                id="edit-order-review-btn"
                onClick={() => setIsEditing(true)}
                className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:text-emerald-800 font-semibold px-2 py-1 rounded-md hover:bg-emerald-50 transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
                O‘zgartirish
              </button>
            )}
          </div>

          {/* Product Reviews List */}
          {items.map((item, idx) => {
            const prodId = item.productId || item.product_id || `prod-${idx}`;
            const current = productReviews[prodId] || { rating: 5, comment: '', photos: [] };
            const hovered = hoveredStars[prodId] || 0;
            const displayRating = hovered > 0 ? hovered : current.rating;
            const sentiment = RATING_SENTIMENTS[displayRating] || RATING_SENTIMENTS[5];

            return (
              <div key={prodId} className={idx > 0 ? 'pt-4' : ''}>
                {/* Product Info Header */}
                <div className="flex items-center gap-3 mb-3">
                  <img
                    src={item.image || 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=100&auto=format&fit=crop&q=80'}
                    alt={item.nameUz || 'Mahsulot'}
                    className="w-12 h-12 rounded-xl object-cover bg-slate-50 border border-slate-100 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-bold text-slate-900 truncate">
                      {item.nameUz || 'Mahsulot'}
                    </h4>
                    <p className="text-xs text-slate-500">
                      {item.quantity} {item.unit || 'dona'} × {(item.price || 0).toLocaleString()} UZS
                    </p>
                  </div>
                </div>

                {/* Stars Interactive Picker */}
                <div className="bg-slate-50/80 rounded-2xl p-3 border border-slate-100">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-700">Mahsulot sifati:</span>
                    <span className={`text-xs font-bold ${sentiment.color}`}>
                      {sentiment.textUz}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((starValue) => {
                      const isActive = starValue <= displayRating;
                      return (
                        <button
                          key={starValue}
                          type="button"
                          disabled={!isEditing && hasAlreadyRated}
                          onClick={() => handleRatingChange(prodId, starValue)}
                          onMouseEnter={() => setHoveredStars((prev) => ({ ...prev, [prodId]: starValue }))}
                          onMouseLeave={() => setHoveredStars((prev) => ({ ...prev, [prodId]: 0 }))}
                          className={`p-1.5 rounded-lg transition-transform ${
                            isEditing || !hasAlreadyRated ? 'hover:scale-125 cursor-pointer' : 'cursor-default'
                          }`}
                        >
                          <Star
                            className={`w-7 h-7 transition-colors ${
                              isActive
                                ? 'text-amber-400 fill-amber-400'
                                : 'text-slate-300 fill-slate-100'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>

                  {/* Comment Input */}
                  {(isEditing || !hasAlreadyRated) ? (
                    <div className="mt-3">
                      <div className="relative">
                        <textarea
                          value={current.comment}
                          onChange={(e) => handleCommentChange(prodId, e.target.value)}
                          placeholder="Fikr va taassurotlaringizni yozing (ixtiyoriy)..."
                          rows={2}
                          className="w-full text-xs text-slate-900 bg-white rounded-xl border border-slate-200 p-2.5 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-none transition-all resize-none"
                        />
                      </div>
                      <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400">
                        <span>Maksimal 1 000 ta belgi</span>
                        <span>{current.comment.length} / 1000</span>
                      </div>

                      {/* Photos List */}
                      {current.photos.length > 0 && (
                        <div className="flex items-center gap-2 mt-2">
                          {current.photos.map((photoUrl, pIdx) => (
                            <div key={pIdx} className="relative w-12 h-12 rounded-lg overflow-hidden border border-slate-200 group">
                              <img src={photoUrl} alt="Review" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                              <button
                                type="button"
                                onClick={() => handleRemovePhoto(prodId, pIdx)}
                                className="absolute top-0.5 right-0.5 bg-red-600 text-white rounded-full p-0.5 opacity-80 hover:opacity-100"
                              >
                                <X className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Photo Upload Button */}
                      {current.photos.length < 3 && (
                        <button
                          type="button"
                          onClick={() => handleAddSamplePhoto(prodId)}
                          className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 transition-colors"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                          <span>Rasm ilova qilish ({current.photos.length}/3)</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    current.comment && (
                      <div className="mt-2 text-xs text-slate-700 bg-white p-2.5 rounded-xl border border-slate-100">
                        <p className="italic">"{current.comment}"</p>
                      </div>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 font-semibold text-xs hover:bg-slate-100 transition-colors"
          >
            Yopish
          </button>

          {(isEditing || !hasAlreadyRated) && (
            <button
              id="submit-order-reviews-btn"
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmit}
              className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {isSubmitting ? (
                <span>Saqlanmoqda...</span>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Bahoni yuborish</span>
                </>
              )}
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
};
