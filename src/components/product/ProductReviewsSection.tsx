import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Star, ShieldCheck, MessageSquare, Filter, ThumbsUp, Check, Image as ImageIcon, CornerDownRight, PlusCircle, AlertCircle } from 'lucide-react';
import { Product, ProductReview, ReviewSortOption } from '../../types';
import { reviewService } from '../../services/reviewService';
import { OrderRatingModal } from '../orders/OrderRatingModal';
import { db } from '../../services/database';

interface ProductReviewsSectionProps {
  product: Product;
  customerId?: string;
}

export const ProductReviewsSection: React.FC<ProductReviewsSectionProps> = ({
  product,
  customerId = '',
}) => {
  const [selectedSort, setSelectedSort] = useState<ReviewSortOption>('newest');
  const [selectedStarFilter, setSelectedStarFilter] = useState<number | null>(null);
  const [selectedPhotoModal, setSelectedPhotoModal] = useState<string | null>(null);
  const [isRatingModalOpen, setIsRatingModalOpen] = useState(false);
  const [activeDeliveredOrder, setActiveDeliveredOrder] = useState<any | null>(null);
  const [eligibilityNotice, setEligibilityNotice] = useState<string | null>(null);

  // Fetch reviews and summary
  const allReviews = reviewService.getProductReviews(product.id, selectedSort);
  const summary = reviewService.getProductReviewSummary(product.id, product.rating || 4.9, product.reviewsCount || 15);

  // Filter by star if selected
  const reviews = selectedStarFilter
    ? allReviews.filter((r) => Math.round(r.rating) === selectedStarFilter)
    : allReviews;

  // Handle Write Review Click (Strict verified purchase check)
  const handleWriteReviewClick = () => {
    const eligibility = reviewService.canCustomerReviewProduct(customerId, product.id);

    if (eligibility.eligible && eligibility.orderId) {
      const order = db.getOrderById(eligibility.orderId);
      if (order) {
        setActiveDeliveredOrder(order);
        setIsRatingModalOpen(true);
        setEligibilityNotice(null);
        return;
      }
    }

    // Customer is not eligible
    setEligibilityNotice(
      eligibility.reason ||
        'Faqatgina yetkazib berilgan buyurtmalardagi mahsulotlarga sharh qoldirish mumkin.'
    );
  };

  return (
    <div id="product-reviews-section" className="space-y-6 pt-6 border-t border-slate-100">
      {/* Section Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <span>Xaridorlar sharhlari va baholari</span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
              {summary.totalReviews} ta
            </span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Faqat tasdiqlangan xaridorlarning real fikrlari
          </p>
        </div>

        <button
          id="write-product-review-btn"
          type="button"
          onClick={handleWriteReviewClick}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
        >
          <Star className="w-3.5 h-3.5 fill-white text-emerald-600" />
          <span>Baholash</span>
        </button>
      </div>

      {/* Eligibility Notice if cannot review */}
      <AnimatePresence>
        {eligibilityNotice && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold">{eligibilityNotice}</p>
              <p className="text-[11px] text-amber-700 mt-0.5">
                Ushbu mahsulotni sotib olib, yetkazib berilgandan so‘ng o‘z sharhingizni qoldirishingiz mumkin.
              </p>
            </div>
            <button
              onClick={() => setEligibilityNotice(null)}
              className="text-amber-500 hover:text-amber-700 text-xs font-bold"
            >
              ✕
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Aggregate Score Card & Breakdown */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
        {/* Left: Big Rating Number */}
        <div className="sm:col-span-4 text-center sm:border-r sm:border-slate-200 sm:pr-4">
          <div className="text-4xl sm:text-5xl font-extrabold text-slate-900 tracking-tight">
            {summary.averageRating.toFixed(1)}
          </div>
          <div className="flex items-center justify-center gap-1 my-1.5">
            {[1, 2, 3, 4, 5].map((s) => (
              <Star
                key={s}
                className={`w-4 h-4 ${
                  s <= Math.round(summary.averageRating)
                    ? 'text-amber-400 fill-amber-400'
                    : 'text-slate-200 fill-slate-200'
                }`}
              />
            ))}
          </div>
          <p className="text-xs text-slate-500 font-medium">
            {summary.totalReviews} ta xarid asosida
          </p>
        </div>

        {/* Right: Star Breakdown Progress Bars */}
        <div className="sm:col-span-8 space-y-1.5">
          {[5, 4, 3, 2, 1].map((starCount) => {
            const count = summary.ratingDistribution[starCount as 1 | 2 | 3 | 4 | 5] || 0;
            const percentage = summary.totalReviews > 0 ? Math.round((count / summary.totalReviews) * 100) : 0;
            const isFilterActive = selectedStarFilter === starCount;

            return (
              <button
                key={starCount}
                type="button"
                onClick={() => setSelectedStarFilter(isFilterActive ? null : starCount)}
                className={`w-full flex items-center gap-2 text-xs text-left p-1 rounded-lg transition-colors cursor-pointer ${
                  isFilterActive ? 'bg-emerald-100/70 font-bold' : 'hover:bg-slate-100'
                }`}
              >
                <span className="w-12 font-medium text-slate-600 shrink-0">
                  {starCount} yulduz
                </span>
                <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-400 transition-all duration-500"
                    style={{ width: `${percentage}%` }}
                  />
                </div>
                <span className="w-8 text-right text-slate-400 text-[11px] shrink-0">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sort & Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedStarFilter(null)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              selectedStarFilter === null
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Barchasi ({allReviews.length})
          </button>
          {[5, 4, 3, 2, 1].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => setSelectedStarFilter(selectedStarFilter === star ? null : star)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                selectedStarFilter === star
                  ? 'bg-amber-500 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span>{star}</span>
              <Star className="w-3 h-3 fill-current" />
            </button>
          ))}
        </div>

        {/* Sort Dropdown */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-400">Tartib:</span>
          <select
            value={selectedSort}
            onChange={(e) => setSelectedSort(e.target.value as ReviewSortOption)}
            className="text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 focus:border-emerald-500 outline-none cursor-pointer"
          >
            <option value="newest">Eng yangi</option>
            <option value="highest">Eng yuqori baho</option>
            <option value="lowest">Eng past baho</option>
            <option value="with_photos">Rasmli sharhlar</option>
          </select>
        </div>
      </div>

      {/* Reviews List */}
      <div className="space-y-3.5">
        {reviews.length === 0 ? (
          <div className="p-8 text-center rounded-2xl bg-slate-50 border border-slate-100 text-slate-400 text-xs">
            <MessageSquare className="w-8 h-8 mx-auto text-slate-300 mb-2" />
            {selectedStarFilter
              ? `${selectedStarFilter} yulduzli sharhlar topilmadi`
              : 'Ushbu mahsulotga hali sharh yozilmagan. Birinchi bo‘lib sharh qoldiring!'}
          </div>
        ) : (
          reviews.map((rev) => {
            const customerInitials = rev.customerName
              ? rev.customerName.split(' ').map((n) => n[0]).join('').substring(0, 2).toUpperCase()
              : 'M';
            const formattedDate = new Date(rev.createdAt).toLocaleDateString('uz-UZ', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            });

            return (
              <div
                key={rev.id}
                id={`review-item-${rev.id}`}
                className="p-4 rounded-2xl bg-white border border-slate-100 shadow-xs space-y-2.5"
              >
                {/* Reviewer Header */}
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center justify-center">
                      {customerInitials}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">{rev.customerName}</span>
                        {rev.isVerifiedPurchase && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                            <ShieldCheck className="w-3 h-3 text-emerald-600" />
                            Xarid qilingan
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">{formattedDate}</span>
                    </div>
                  </div>

                  {/* Stars */}
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`w-3.5 h-3.5 ${
                          s <= rev.rating ? 'text-amber-400 fill-amber-400' : 'text-slate-200 fill-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* Comment Text */}
                {rev.comment && (
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {rev.comment}
                  </p>
                )}

                {/* Attached Photos */}
                {rev.photos && rev.photos.length > 0 && (
                  <div className="flex items-center gap-2 pt-1">
                    {rev.photos.map((photo, pIdx) => (
                      <button
                        key={pIdx}
                        type="button"
                        onClick={() => setSelectedPhotoModal(photo)}
                        className="relative w-14 h-14 rounded-xl overflow-hidden border border-slate-200 hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        <img src={photo} alt="Sharh rasmi" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Admin Official Store Reply */}
                {rev.adminResponse && (
                  <div className="mt-3 p-3 rounded-xl bg-slate-50 border-l-2 border-emerald-500 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-900">
                      <CornerDownRight className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{rev.adminResponse.adminName || 'SAHAR.UZ Qo‘llab-quvvatlash'}</span>
                    </div>
                    <p className="text-xs text-slate-600 pl-4 italic">
                      "{rev.adminResponse.message}"
                    </p>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Photo Preview Modal */}
      {selectedPhotoModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setSelectedPhotoModal(null)}
        >
          <div className="relative max-w-2xl max-h-[85vh] overflow-hidden rounded-2xl">
            <img src={selectedPhotoModal} alt="Katta rasm" className="w-full h-auto object-contain" referrerPolicy="no-referrer" />
            <button
              onClick={() => setSelectedPhotoModal(null)}
              className="absolute top-3 right-3 bg-black/60 text-white rounded-full p-1.5 hover:bg-black"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Order Rating Modal when customer triggers rating */}
      {activeDeliveredOrder && (
        <OrderRatingModal
          order={activeDeliveredOrder}
          isOpen={isRatingModalOpen}
          onClose={() => {
            setIsRatingModalOpen(false);
            setActiveDeliveredOrder(null);
          }}
          onSuccess={() => {
            // Refreshes view automatically via reactive state
          }}
        />
      )}
    </div>
  );
};
