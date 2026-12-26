import { Language } from '../types';

export const translations = {
  uz: {
    // Brand
    brandName: 'SAHAR.UZ',
    tagline: 'Sahardan arzon narxlar!',
    botName: '@SaharUz_bot',
    
    // Navigation
    navHome: 'Bosh sahifa',
    navCategories: 'Katalog',
    navSearch: 'Qidiruv',
    navFavorites: 'Sevimlilar',
    navCart: 'Savat',
    navProfile: 'Profil',
    navOrders: 'Buyurtmalarim',
    
    // Common Actions
    back: 'Orqaga',
    close: 'Yopish',
    save: 'Saqlash',
    edit: 'Tahrirlash',
    delete: 'O‘chirish',
    cancel: 'Bekor qilish',
    apply: 'Qo‘llash',
    search: 'Qidirish',
    all: 'Barchasi',
    viewAll: 'Barchasini ko‘rish',
    addToCart: 'Savatga qo‘shish',
    inCart: 'Savatda',
    orderNow: 'Buyurtma berish',
    confirm: 'Tasdiqlash',
    continueShopping: 'Xaridni davom ettirish',
    clearAll: 'Tozalash',
    select: 'Tanlash',
    reorder: 'Qayta buyurtma berish',
    
    // Home Screen
    deliverTo: 'Yetkazib berish manzili',
    selectAddress: 'Manzilni tanlang',
    searchPlaceholder: 'Mahsulotlar, mevalar, ichimliklar...',
    popularCategories: 'Ommabop bo‘limlar',
    specialOffers: 'Maxsus takliflar',
    popularProducts: 'Ko‘p sotilgan mahsulotlar',
    discountProducts: 'Katta chegirmalar',
    dailyDeals: 'Kunlik arzon narxlar',
    fastDeliveryBanner: '15–30 daqiqada uyingizda!',
    freeDeliveryOver: '150 000 so‘mdan ortiq xaridga yetkazib berish bepul',
    
    // Categories
    categoriesTitle: 'Barcha bo‘limlar',
    productsTitle: 'Mahsulotlar',
    allProductsCount: '{count} ta mahsulot',
    noProductsInCategory: 'Bu bo‘limda hali mahsulotlar yo‘q',
    
    // Product Details
    unitLabel: 'O‘lchov birligi',
    inStock: 'Mavjud',
    outOfStock: 'Tugagan',
    description: 'Mahsulot tavsifi',
    similarProducts: 'O‘xshash mahsulotlar',
    totalPrice: 'Jami narx',
    
    // Search & Filters
    recentSearches: 'So‘nggi qidiruvlar',
    popularSearches: 'Ommabop so‘rovlar',
    searchResultsFor: '«{query}» bo‘yicha natijalar',
    noResultsFound: '😔 Mahsulot topilmadi',
    noResultsTip: 'Qidiruv so‘rovingizni o‘zgartirib ko‘ring.',
    clearHistory: 'Tarixni tozalash',
    filters: 'Filterlar',
    filterAllCategories: 'Barcha bo‘limlar',
    filterPrice: 'Narx bo‘yicha',
    filterPriceMin: 'Dan',
    filterPriceMax: 'Gacha',
    filterPriceUpTo: '{max} so‘mgacha',
    filterPriceRange: '{min} — {max} so‘m',
    filterOnlyDiscount: 'Faqat chegirmadagilar',
    filterOnlyInStock: 'Faqat sotuvda borlar',
    sortLabel: 'Saralash',
    sortPopular: 'Eng ko‘p sotilgan',
    sortPriceAsc: 'Arzonidan',
    sortPriceDesc: 'Qimmatidan',
    sortNewest: 'Yangilari',
    sortRating: 'Reytingi yuqori',
    sortDiscount: 'Katta chegirmalar',
    resetFilters: 'Qayta o‘rnatish',
    applyFilters: 'Qo‘llash',
    showNProducts: '{count} ta mahsulotni ko‘rsatish',
    similarProductsHeader: 'Shunga o‘xshash mahsulotlar',
    notifyWhenAvailable: 'Mahsulot kelganda xabar berish',
    notifyPhonePrompt: 'Telefon raqamingizni kiriting',
    notifySubmit: 'Xabar berish',
    notifySuccess: 'Rahmat! Mahsulot kelganda sizga xabar yuboramiz.',
    searching: 'Mahsulotlar qidirilmoqda...',
    searchError: 'Qidirishda xatolik yuz berdi.',
    retry: 'Qayta urinish',
    
    // Favorites
    favoritesTitle: 'Sevimli mahsulotlar',
    emptyFavoritesTitle: 'Sevimli mahsulotlaringiz hali yo‘q',
    emptyFavoritesDesc: 'Mahsulotlarni sevimlilarga qo‘shing va keyin tez toping.',
    favoritesEmptySubtitle: 'Mahsulotlarni sevimlilarga qo‘shing va keyin tez toping.',
    addAllToCart: 'Barchasini savatga qo‘shish',
    addedToFavoritesToast: '❤️ Sevimlilarga qo‘shildi',
    removedFromFavoritesToast: '♡ Sevimlilardan olib tashlandi',
    favoriteUpdateError: 'Sevimlilarni yangilashda xatolik yuz berdi.',
    favoriteLoading: 'Sevimlilar yuklanmoqda...',
    favoriteFetchError: 'Sevimlilarni yuklashda xatolik yuz berdi.',
    inStockStatus: '🟢 Sotuvda',
    outOfStockStatus: '❌ Hozircha mavjud emas',
    priceDroppedBadge: '🔥 Narx tushdi!',
    allFavAddedToCart: '{count} ta sevimli mahsulot savatga qo‘shildi',
    partialFavAddedToCart: '{total} ta mahsulotdan {added} tasi savatga qo‘shildi',
    cashbackLabel: 'Cashback',
    sortFavorites: 'Saralash',
    sortDateAdded: 'Yangi qo‘shilgan',
    addedToCartToast: 'Savatga qo‘shildi',
    
    // Shopping Cart
    cartTitle: 'Savat',
    emptyCartTitle: 'Savatingiz bo‘sh',
    emptyCartDesc: 'Katalogimizdagi arzon va sifatli mahsulotlardan tanlang.',
    subtotal: 'Mahsulotlar summasi',
    deliveryFee: 'Yetkazib berish',
    freeDelivery: 'Bepul',
    total: 'Jami to‘lov',
    freeDeliveryProgress: 'Bepul yetkazish uchun yana {amount} so‘m xarid qiling',
    freeDeliveryUnlocked: 'Sizga yetkazib berish bepul!',
    clearCartConfirmTitle: 'Savatni tozalamoqchimisiz?',
    clearCartConfirmDesc: 'Barcha qo‘shilgan mahsulotlar savatdan o‘chiriladi.',
    clearCartBtn: 'Savatni tozalash',
    
    // Checkout
    checkoutTitle: 'Buyurtmani rasmiylashtirish',
    customerInfoSection: 'Qabul qiluvchi ma’lumotlari',
    fullNameLabel: 'Ism va familiya',
    fullNamePlaceholder: 'Masalan: Sardor Rahimov',
    phoneLabel: 'Telefon raqam',
    deliveryMethodSection: 'Yetkazib berish usuli',
    methodStandard: 'Standart yetkazish (15–30 daqiqa)',
    methodExpress: 'Tezkor Express (15 daqiqa)',
    methodScheduled: 'Rejalashtirilgan vaqtda',
    timeSlotLabel: 'Qulay yetkazish vaqti',
    slotAsap: 'Iloji boricha tezroq',
    deliveryAddressSection: 'Yetkazish manzili',
    addNewAddress: 'Yangi manzil qo‘shish',
    commentLabel: 'Kuryer uchun izoh (ixtiyoriy)',
    commentPlaceholder: 'Masalan: Domofon kodi 45, eshik qo‘ng‘irog‘ini bosmang...',
    paymentSection: 'To‘lov usuli',
    paymentOnDeliveryBadge: 'To‘lov: Yetkazib berilganda',
    paymentOnDeliveryDesc: 'Mahsulotlarni tekshirib olgach, naqd pul yoki Uzcard/Humo karta orqali to‘laysiz.',
    orderSummary: 'Buyurtma tarkibi',
    confirmOrderBtn: 'Buyurtmani tasdiqlash',
    validatingPhoneError: 'Telefon raqamini to‘liq kiriting (+998...)',
    validatingNameError: 'Iltimos, ismingizni kiriting',
    validatingAddressError: 'Iltimos, yetkazish manzilini tanlang',
    
    // Address Manager
    addressTitle: 'Yetkazib berish manzillari',
    newAddressTitle: 'Yangi manzil kiritish',
    cityLabel: 'Shahar / Tuman',
    cityPlaceholder: 'Toshkent shahri',
    streetLabel: 'Ko‘cha va mahalla',
    streetPlaceholder: 'Masalan: Amir Temur ko‘chasi',
    houseLabel: 'Uy / Bino raqami',
    housePlaceholder: '12-uy',
    apartmentLabel: 'Xonadon (kvartira)',
    floorLabel: 'Qavat',
    entranceLabel: 'Podyezd',
    landmarkLabel: 'Mo‘ljal (orientir)',
    landmarkPlaceholder: 'Masalan: Korzinka ro‘parasida',
    addressTagLabel: 'Manzil nomi',
    tagHome: 'Uy',
    tagWork: 'Ishxona',
    tagOther: 'Boshqa',
    useCurrentLocation: 'GPS orqali joylashuvni aniqlash',
    telegramLocationReady: 'Telegram geo-joylashuvi tayyor',
    saveAddressBtn: 'Manzilni saqlash',
    
    // Order Confirmation
    orderSuccessTitle: 'Buyurtmangiz muvaffaqiyatli yuborildi!',
    orderSuccessSubtitle: 'Buyurtmangiz yuborildi. Operatorimiz uni ko‘rib chiqishi kutilmoqda.',
    orderNumberLabel: 'Buyurtma raqami',
    orderDateLabel: 'Sana va vaqt',
    deliveryTimeEst: 'Taxminiy yetkazish vaqti',
    viewMyOrdersBtn: 'Buyurtmalarimga o‘tish',
    telegramBotNotification: 'Buyurtma cheki Telegram @SaharUz_bot orqali yuborildi',
    
    // Orders & Statuses
    ordersTitle: 'Mening buyurtmalarim',
    myOrdersTitle: 'Mening buyurtmalarim',
    noOrdersTitle: 'Hali buyurtmalar yo‘q',
    noOrdersYet: 'Hali buyurtmalar yo‘q',
    noOrdersDesc: 'Siz hali SAHAR.UZ orqali xarid qilmadingiz.',
    startShoppingBtn: 'Xaridni boshlash',
    repeatOrderBtn: 'Qayta buyurtma',
    orderStatusLabel: 'Holat',
    orderDetails: 'Tafsilotlar',
    orderedItems: 'Buyurtma tarkibi',
    orderItemsCount: '{count} xil mahsulot',
    orderConfirmedTitle: 'Buyurtmangiz yuborildi',
    orderPlacedSuccessMsg: 'Buyurtmangiz yuborildi. Operatorimiz uni ko‘rib chiqishi kutilmoqda.',
    deliveryDetails: 'Yetkazish ma’lumotlari',
    paymentLabel: 'To‘lov usuli',
    backToHomeBtn: 'Bosh sahifaga qaytish',
    languageSelector: 'Ilova tili',
    customerService: 'Mijozlarni qo‘llab-quvvatlash',
    
    // Statuses
    statusYangi: 'Yangi',
    statusQabulQilindi: 'Qabul qilindi',
    statusTayyorlanmoqda: 'Tayyorlanmoqda',
    statusYetkazibBerilmoqda: 'Yetkazib berilmoqda',
    statusYetkazildi: 'Yetkazildi',
    statusBekorQilindi: 'Bekor qilindi',
    
    // Profile
    profileTitle: 'Mening profilim',
    guestUser: 'Hurmatli mijoz',
    telegramConnected: 'Telegram: @SaharUz_bot ulangan',
    languageSetting: 'Ilova tili',
    contactOperator: 'Operator bilan bog‘lanish',
    callCenterPhone: '+998 71 200-00-00',
    workHours: 'Har kuni 07:00 dan 23:00 gacha',
    aboutSahar: 'SAHAR.UZ haqida',
    aboutText: 'SAHAR.UZ – uyingizga oziq-ovqat va xo‘jalik tovarlarini arzon narxlarda yetkazib berish xizmati. "Sahardan arzon narxlar!" shiori ostida faoliyat yuritamiz.',
    telegramAppSimulator: 'Telegram Mini App Rejimi',
    catalogAdmin: 'Katalog boshqaruvi (Admin rejim)',
    
    // Units
    unitDona: 'dona',
    unitKg: 'kg',
    unitLitr: 'litr',
    unitPachka: 'pachka',
    unitGramm: 'g',
    unitBlok: 'blok',
    unitQuti: 'quti',
    
    // Reorder (Qayta buyurtma) System
    reorderTitle: 'Qayta buyurtma',
    reorderBtn: 'Qayta buyurtma',
    reorderAllBtn: 'Hammasini qayta buyurtma qilish',
    reorderSelectedBtn: 'Tanlanganlarni qayta buyurtma qilish',
    pastPurchasesTitle: 'O‘tgan safargi xaridingiz',
    pastPurchasesSubtitle: 'Oldingi buyurtmangizdagi mahsulotlarni bir zumda qayta xarid qiling',
    frequentPurchasesTitle: 'Ko‘p qayta xarid qilasiz',
    frequentPurchasesSubtitle: 'Siz eng ko‘p buyurtma qilgan tovarlar',
    reorderedBadge: '🔁 Oldin xarid qilgansiz',
    reorderedCountBadge: 'Siz {count} marta xarid qilgansiz',
    priceChangedWarning: '⚠️ Narx o‘zgargan',
    oldPriceLabel: 'Oldingi narx',
    currentPriceLabel: 'Hozirgi narx',
    outOfStockWarning: 'Hozircha mavjud emas',
    stockLimitedWarning: 'Omborda kam qolgan',
    itemUnavailable: 'Sotuvda mavjud emas',
    productDeleted: 'Bu mahsulot endi sotuvda yo‘q',
    nowOnDiscount: '🔥 Hozir chegirmada!',
    cartMergePromptTitle: 'Savatingizda mahsulotlar bor',
    cartMergePromptDesc: 'Qayta buyurtma qilinadigan mahsulotlarni mavjud savatga qo‘shamizmi yoki savatni almashtiramizmi?',
    cartMergeAdd: '➕ Savatga qo‘shish',
    cartMergeReplace: '🗑 Savatni almashtirish',
    reorderSuccessToast: '{added} ta mahsulot savatga muvaffaqiyatli qo‘shildi!',
    reorderChecking: 'Oldingi buyurtma tekshirilmoqda...',
    reorderAdding: 'Mahsulotlar savatga qo‘shilmoqda...',
    reorderEmpty: 'Hozircha qayta buyurtma qilish uchun yakunlangan buyurtmangiz yo‘q.',
    reorderIneligibleCancelled: 'Bekor qilingan buyurtmalarni qayta buyurtma qilib bo‘lmaydi',
    reorderIneligibleActive: 'Ushbu buyurtma hali yetkazilmagan. Faqat yetkazilgan buyurtmalarni qayta xarid qilish mumkin.',
    reorderModalTitle: 'Buyurtmani qayta xarid qilish',
    reorderModalSubtitle: 'Mahsulotlar mavjudligi va joriy narxlar tekshirildi',
    reorderAllInStockNote: 'Barcha mahsulotlar omborda mavjud va xaridga tayyor!',
    reorderSomeUnavailableNote: '{unavailable} ta mahsulot omborda tugagan va savatga qo‘shilmaydi',
    reorderPriceChangedNote: '{count} ta mahsulot narxi yangilangan',
    reorderViewCartBtn: 'Savatni ko‘rish',
    reorderRepeatOrder: 'Qayta buyurtma berish',
    reorderQuickAddAll: 'Hammasini savatga',
    reorderAlreadyInCart: 'Savatda mavjud',
    
    currency: 'so‘m',
    som: 'so‘m',
    discount: 'Chegirma',
    savings: 'Tejov',
    itemsWord: 'ta mahsulot',
  },
  ru: {
    // Brand
    brandName: 'SAHAR.UZ',
    tagline: 'Sahardan arzon narxlar!',
    botName: '@SaharUz_bot',
    
    // Navigation
    navHome: 'Главная',
    navCategories: 'Каталог',
    navSearch: 'Поиск',
    navFavorites: 'Избранное',
    navCart: 'Корзина',
    navProfile: 'Профиль',
    navOrders: 'Мои заказы',
    
    // Common Actions
    back: 'Назад',
    close: 'Закрыть',
    save: 'Сохранить',
    edit: 'Редактировать',
    delete: 'Удалить',
    cancel: 'Отмена',
    apply: 'Применить',
    search: 'Искать',
    all: 'Все',
    viewAll: 'Смотреть все',
    addToCart: 'В корзину',
    inCart: 'В корзине',
    orderNow: 'Оформить заказ',
    confirm: 'Подтвердить',
    continueShopping: 'Продолжить покупки',
    clearAll: 'Очистить',
    select: 'Выбрать',
    reorder: 'Повторить заказ',
    
    // Home Screen
    deliverTo: 'Адрес доставки',
    selectAddress: 'Выберите адрес',
    searchPlaceholder: 'Продукты, фрукты, напитки...',
    popularCategories: 'Популярные разделы',
    specialOffers: 'Специальные предложения',
    popularProducts: 'Популярные товары',
    discountProducts: 'Большие скидки',
    dailyDeals: 'Низкие цены с утра',
    fastDeliveryBanner: 'У вас дома за 15–30 минут!',
    freeDeliveryOver: 'Бесплатная доставка при заказе от 150 000 сум',
    
    // Categories
    categoriesTitle: 'Все категории',
    productsTitle: 'Товары',
    allProductsCount: '{count} товаров',
    noProductsInCategory: 'В этой категории пока нет товаров',
    
    // Product Details
    unitLabel: 'Единица измерения',
    inStock: 'В наличии',
    outOfStock: 'Нет в наличии',
    description: 'Описание товара',
    similarProducts: 'Похожие товары',
    totalPrice: 'Итоговая цена',
    
    // Search & Filters
    recentSearches: 'История поиска',
    popularSearches: 'Часто ищут',
    searchResultsFor: 'Результаты по «{query}»',
    noResultsFound: '😔 Ничего не найдено',
    noResultsTip: 'Попробуйте изменить поисковый запрос.',
    clearHistory: 'Очистить историю',
    filters: 'Фильтры',
    filterAllCategories: 'Все категории',
    filterPrice: 'По цене',
    filterPriceMin: 'От',
    filterPriceMax: 'До',
    filterPriceUpTo: 'До {max} сум',
    filterPriceRange: '{min} — {max} сум',
    filterOnlyDiscount: 'Только со скидкой',
    filterOnlyInStock: 'Только в наличии',
    sortLabel: 'Сортировка',
    sortPopular: 'Популярные',
    sortPriceAsc: 'Сначала дешевле',
    sortPriceDesc: 'Сначала дороже',
    sortNewest: 'Новинки',
    sortRating: 'Высокий рейтинг',
    sortDiscount: 'По размеру скидки',
    resetFilters: 'Сбросить',
    applyFilters: 'Применить',
    showNProducts: 'Показать {count} товаров',
    similarProductsHeader: 'Похожие товары',
    notifyWhenAvailable: 'Уведомить о поступлении',
    notifyPhonePrompt: 'Введите номер телефона',
    notifySubmit: 'Уведомить меня',
    notifySuccess: 'Спасибо! Мы сообщим вам, как только товар появится в наличии.',
    searching: 'Поиск товаров...',
    searchError: 'Произошла ошибка при поиске.',
    retry: 'Повторить',
    
    // Favorites
    favoritesTitle: 'Избранные товары',
    emptyFavoritesTitle: 'У вас пока нет избранных товаров',
    emptyFavoritesDesc: 'Добавляйте товары в избранное, чтобы быстро находить их позже.',
    favoritesEmptySubtitle: 'Добавляйте товары в избранное, чтобы быстро находить их позже.',
    addAllToCart: 'Добавить всё в корзину',
    addedToFavoritesToast: '❤️ Добавлено в избранное',
    removedFromFavoritesToast: '♡ Удалено из избранного',
    favoriteUpdateError: 'Ошибка обновления избранного.',
    favoriteLoading: 'Загрузка избранного...',
    favoriteFetchError: 'Ошибка при загрузке избранного.',
    inStockStatus: '🟢 В наличии',
    outOfStockStatus: '❌ Временно нет в наличии',
    priceDroppedBadge: '🔥 Цена снижена!',
    allFavAddedToCart: '{count} товаров из избранного добавлено в корзину',
    partialFavAddedToCart: '{added} из {total} товаров добавлено в корзину',
    cashbackLabel: 'Кэшбэк',
    sortFavorites: 'Сортировка',
    sortDateAdded: 'Недавно добавленные',
    addedToCartToast: 'Добавлено в корзину',
    
    // Shopping Cart
    cartTitle: 'Корзина',
    emptyCartTitle: 'Ваша корзина пуста',
    emptyCartDesc: 'Выберите качественные и доступные товары из нашего каталога.',
    subtotal: 'Сумма товаров',
    deliveryFee: 'Доставка',
    freeDelivery: 'Бесплатно',
    total: 'Итого к оплате',
    freeDeliveryProgress: 'Добавьте товаров еще на {amount} сум для бесплатной доставки',
    freeDeliveryUnlocked: 'Доставка для вас бесплатна!',
    clearCartConfirmTitle: 'Очистить корзину?',
    clearCartConfirmDesc: 'Все добавленные товары будут удалены из корзины.',
    clearCartBtn: 'Очистить корзину',
    
    // Checkout
    checkoutTitle: 'Оформление заказа',
    customerInfoSection: 'Информация о получателе',
    fullNameLabel: 'Имя и фамилия',
    fullNamePlaceholder: 'Например: Сардор Рахимов',
    phoneLabel: 'Номер телефона',
    deliveryMethodSection: 'Способ доставки',
    methodStandard: 'Стандартная доставка (15–30 мин)',
    methodExpress: 'Экспресс доставка (15 мин)',
    methodScheduled: 'К назначенному времени',
    timeSlotLabel: 'Удобное время доставки',
    slotAsap: 'Как можно скорее',
    deliveryAddressSection: 'Адрес доставки',
    addNewAddress: 'Добавить новый адрес',
    commentLabel: 'Комментарий для курьера (необязательно)',
    commentPlaceholder: 'Например: Код домофона 45, не звонить в звонок...',
    paymentSection: 'Способ оплаты',
    paymentOnDeliveryBadge: 'Оплата: При получении',
    paymentOnDeliveryDesc: 'После проверки заказа вы можете оплатить наличными или картой Uzcard/Humo.',
    orderSummary: 'Состав заказа',
    confirmOrderBtn: 'Подтвердить заказ',
    validatingPhoneError: 'Введите номер телефона полностью (+998...)',
    validatingNameError: 'Пожалуйста, введите ваше имя',
    validatingAddressError: 'Пожалуйста, выберите адрес доставки',
    
    // Address Manager
    addressTitle: 'Адреса доставки',
    newAddressTitle: 'Новый адрес',
    cityLabel: 'Город / Район',
    cityPlaceholder: 'г. Ташкент',
    streetLabel: 'Улица и массив/махалля',
    streetPlaceholder: 'Например: ул. Амира Темура',
    houseLabel: 'Номер дома / корпуса',
    housePlaceholder: 'дом 12',
    apartmentLabel: 'Квартира',
    floorLabel: 'Этаж',
    entranceLabel: 'Подъезд',
    landmarkLabel: 'Ориентир',
    landmarkPlaceholder: 'Например: напротив Корзинки',
    addressTagLabel: 'Название адреса',
    tagHome: 'Дом',
    tagWork: 'Работа',
    tagOther: 'Другое',
    useCurrentLocation: 'Определить по GPS',
    telegramLocationReady: 'Telegram геолокация готова',
    saveAddressBtn: 'Сохранить адрес',
    
    // Order Confirmation
    orderSuccessTitle: 'Ваш заказ успешно отправлен!',
    orderSuccessSubtitle: 'Ваш заказ отправлен. Ожидается рассмотрение оператором.',
    orderNumberLabel: 'Номер заказа',
    orderDateLabel: 'Дата и время',
    deliveryTimeEst: 'Ориентировочное время доставки',
    viewMyOrdersBtn: 'Перейти к моим заказам',
    telegramBotNotification: 'Чек заказа отправлен через Telegram @SaharUz_bot',
    
    // Orders & Statuses
    ordersTitle: 'Мои заказы',
    myOrdersTitle: 'Мои заказы',
    noOrdersTitle: 'Заказов пока нет',
    noOrdersYet: 'Заказов пока нет',
    noOrdersDesc: 'Вы еще не совершали покупок в SAHAR.UZ.',
    startShoppingBtn: 'Начать покупки',
    repeatOrderBtn: 'Повторить заказ',
    orderStatusLabel: 'Статус',
    orderDetails: 'Детали',
    orderedItems: 'Состав заказа',
    orderItemsCount: '{count} товаров',
    orderConfirmedTitle: 'Ваш заказ отправлен',
    orderPlacedSuccessMsg: 'Ваш заказ отправлен. Ожидается рассмотрение оператором.',
    deliveryDetails: 'Детали доставки',
    paymentLabel: 'Способ оплаты',
    backToHomeBtn: 'Вернуться на главную',
    languageSelector: 'Язык приложения',
    customerService: 'Служба поддержки',
    
    // Statuses
    statusYangi: 'Новый',
    statusQabulQilindi: 'Принят',
    statusTayyorlanmoqda: 'Собирается',
    statusYetkazibBerilmoqda: 'В пути (доставляется)',
    statusYetkazildi: 'Доставлен',
    statusBekorQilindi: 'Отменён',
    
    // Profile
    profileTitle: 'Мой профиль',
    guestUser: 'Уважаемый клиент',
    telegramConnected: 'Telegram: @SaharUz_bot подключен',
    languageSetting: 'Язык приложения',
    contactOperator: 'Связаться с оператором',
    callCenterPhone: '+998 71 200-00-00',
    workHours: 'Ежедневно с 07:00 до 23:00',
    aboutSahar: 'О сервисе SAHAR.UZ',
    aboutText: 'SAHAR.UZ – быстрая доставка продуктов питания и товаров для дома прямо к вашей двери. Наш девиз: "Sahardan arzon narxlar!".',
    telegramAppSimulator: 'Режим Telegram Mini App',
    catalogAdmin: 'Управление каталогом (Admin режим)',
    
    // Units
    unitDona: 'шт',
    unitKg: 'кг',
    unitLitr: 'л',
    unitPachka: 'уп',
    unitGramm: 'г',
    unitBlok: 'блок',
    unitQuti: 'кор',
    
    // Reorder (Qayta buyurtma) System
    reorderTitle: 'Повторный заказ',
    reorderBtn: 'Повторить заказ',
    reorderAllBtn: 'Повторить весь заказ',
    reorderSelectedBtn: 'Заказать выбранные товары',
    pastPurchasesTitle: 'Ваш прошлый заказ',
    pastPurchasesSubtitle: 'Быстро повторите товары из предыдущего заказа',
    frequentPurchasesTitle: 'Часто заказываете',
    frequentPurchasesSubtitle: 'Товары, которые вы покупаете чаще всего',
    reorderedBadge: '🔁 Ранее заказывали',
    reorderedCountBadge: 'Вы заказывали {count} раз',
    priceChangedWarning: '⚠️ Цена изменилась',
    oldPriceLabel: 'Старая цена',
    currentPriceLabel: 'Текущая цена',
    outOfStockWarning: 'Временно нет в наличии',
    stockLimitedWarning: 'Осталось мало',
    itemUnavailable: 'Недоступно для заказа',
    productDeleted: 'Товар снят с продажи',
    nowOnDiscount: '🔥 Сейчас со скидкой!',
    cartMergePromptTitle: 'В корзине уже есть товары',
    cartMergePromptDesc: 'Добавить товары из заказа к текущей корзине или очистить и заменить её?',
    cartMergeAdd: '➕ Добавить к корзине',
    cartMergeReplace: '🗑 Заменить корзину',
    reorderSuccessToast: '{added} товаров успешно добавлены в корзину!',
    reorderChecking: 'Проверяем наличие товаров...',
    reorderAdding: 'Добавляем товары в корзину...',
    reorderEmpty: 'У вас пока нет завершенных заказов для повтора.',
    reorderIneligibleCancelled: 'Отмененные заказы нельзя повторить',
    reorderIneligibleActive: 'Этот заказ еще не доставлен. Повторить можно только доставленные заказы.',
    reorderModalTitle: 'Повторить заказ',
    reorderModalSubtitle: 'Проверка актуальных цен и наличия на складе',
    reorderAllInStockNote: 'Все товары есть в наличии и готовы к заказу!',
    reorderSomeUnavailableNote: '{unavailable} товаров закончились и не будут добавлены в корзину',
    reorderPriceChangedNote: 'Цены на {count} товаров обновились',
    reorderViewCartBtn: 'Перейти в корзину',
    reorderRepeatOrder: 'Повторить заказ',
    reorderQuickAddAll: 'Всё в корзину',
    reorderAlreadyInCart: 'В корзине',
    
    currency: 'сум',
    som: 'сум',
    discount: 'Скидка',
    savings: 'Экономия',
    itemsWord: 'товаров',
  },
};

export type TranslationKey = keyof typeof translations['uz'];

export function formatPrice(price: number | undefined | null, lang: Language = 'uz'): string {
  const num = typeof price === 'number' && !isNaN(price) ? price : Number(price);
  const safe = isNaN(num) || num === null || num === undefined ? 0 : num;
  const formatted = safe.toLocaleString('ru-RU');
  const unit = lang === 'uz' ? 'so‘m' : 'сум';
  return `${formatted} ${unit}`;
}

export function formatUnit(unit: string, lang: Language = 'uz'): string {
  if (!unit) return lang === 'uz' ? 'dona' : 'шт';
  const u = String(unit).toLowerCase().trim();

  const mapUz: Record<string, string> = {
    dona: 'dona',
    piece: 'dona',
    sht: 'dona',
    pcs: 'dona',
    gramm: 'g',
    gram: 'g',
    g: 'g',
    kg: 'kg',
    kilogram: 'kg',
    ml: 'ml',
    milliliter: 'ml',
    litr: 'litr',
    liter: 'litr',
    l: 'litr',
    pachka: 'pachka',
    pack: 'pachka',
    blok: 'blok',
    block: 'blok',
    quti: 'quti',
    box: 'quti',
    korobka: 'quti',
    butilka: 'butilka',
    bottle: 'butilka',
    banka: 'banka',
    can: 'banka',
    qop: 'qop',
    bag: 'qop',
    paket: 'paket',
    boglam: 'bog‘lam',
    bundle: 'bog‘lam',
    onikitalik: 'o‘n ikkitalik',
    dozen: 'o‘n ikkitalik',
    metr: 'metr',
    meter: 'metr',
    santimetr: 'sm',
    centimeter: 'см',
    rulon: 'rulon',
    roll: 'rulon',
    toplam: 'to‘plam',
    set: 'to‘plam',
  };

  const mapRu: Record<string, string> = {
    dona: 'шт',
    piece: 'шт',
    sht: 'шт',
    pcs: 'шт',
    gramm: 'г',
    gram: 'г',
    g: 'г',
    kg: 'кг',
    kilogram: 'кг',
    ml: 'мл',
    milliliter: 'мл',
    litr: 'л',
    liter: 'л',
    l: 'л',
    pachka: 'пачка',
    pack: 'пачка',
    blok: 'блок',
    block: 'блок',
    quti: 'кор',
    box: 'кор',
    korobka: 'кор',
    butilka: 'бут',
    bottle: 'бут',
    banka: 'банка',
    can: 'банка',
    qop: 'мешок',
    bag: 'мешок',
    paket: 'пакет',
    boglam: 'связка',
    bundle: 'связка',
    onikitalik: 'дюжина',
    dozen: 'дюжина',
    metr: 'м',
    meter: 'м',
    santimetr: 'см',
    centimeter: 'см',
    rulon: 'рулон',
    roll: 'рулон',
    toplam: 'набор',
    set: 'набор',
  };

  return (lang === 'uz' ? mapUz[u] : mapRu[u]) || u;
}

export function formatOrderStatus(
  status: string,
  lang: Language = 'uz'
): { label: string; bg: string; color: string } {
  const s = String(status || '').trim();
  switch (s) {
    case 'Yangi':
    case 'NEW':
      return {
        label: lang === 'uz' ? 'Yuborildi' : 'Отправлен',
        bg: 'bg-amber-100 dark:bg-amber-950/60',
        color: 'text-amber-800 dark:text-amber-300',
      };
    case 'Qabul qilindi':
    case 'Qabul qilingan':
    case 'ACCEPTED':
      return {
        label: lang === 'uz' ? 'Qabul qilindi' : 'Принят',
        bg: 'bg-blue-100 dark:bg-blue-950/60',
        color: 'text-blue-800 dark:text-blue-300',
      };
    case 'Tayyorlanmoqda':
    case 'PREPARING':
      return {
        label: lang === 'uz' ? 'Tayyorlanmoqda' : 'Собирается',
        bg: 'bg-blue-100 dark:bg-blue-950/60',
        color: 'text-blue-800 dark:text-blue-300',
      };
    case 'Tayyor':
    case 'READY':
      return {
        label: lang === 'uz' ? 'Tayyor' : 'Готов',
        bg: 'bg-teal-100 dark:bg-teal-950/60',
        color: 'text-teal-800 dark:text-teal-300',
      };
    case 'Kuryerga berildi':
    case 'Kuryer biriktirildi':
    case 'ASSIGNED_TO_COURIER':
      return {
        label: lang === 'uz' ? 'Kuryer tayinlandi' : 'Курьер назначен',
        bg: 'bg-purple-100 dark:bg-purple-950/60',
        color: 'text-purple-800 dark:text-purple-300',
      };
    case 'Kuryer qabul qildi':
    case 'COURIER_ACCEPTED':
      return {
        label: lang === 'uz' ? 'Kuryer qabul qildi' : 'Курьер принял',
        bg: 'bg-cyan-100 dark:bg-cyan-950/60',
        color: 'text-cyan-800 dark:text-cyan-300',
      };
    case 'Do‘konga kelyapti':
    case 'COURIER_GOING_TO_STORE':
      return {
        label: lang === 'uz' ? 'Do‘konga kelyapti' : 'Курьер едет в магазин',
        bg: 'bg-yellow-100 dark:bg-yellow-950/60',
        color: 'text-yellow-800 dark:text-yellow-300',
      };
    case 'Kuryer do‘konda':
    case 'Do‘konga yetib keldi':
    case 'COURIER_ARRIVED_AT_STORE':
    case 'AT_STORE':
      return {
        label: lang === 'uz' ? '🚴 Kuryer do‘konda' : '🚴 Курьер в магазине',
        bg: 'bg-orange-100 dark:bg-orange-950/60',
        color: 'text-orange-800 dark:text-orange-300',
      };
    case 'Kuryerga topshirildi':
    case 'PICKUP_CONFIRMED':
    case 'PICKED_UP':
      return {
        label: lang === 'uz' ? 'Kuryerga topshirildi' : 'Передан курьеру',
        bg: 'bg-teal-100 dark:bg-teal-950/60',
        color: 'text-teal-800 dark:text-teal-300',
      };
    case 'Yetkazib berilmoqda':
    case 'Yo‘lga chiqdi':
    case 'OUT_FOR_DELIVERY':
    case 'DELIVERING':
    case 'ON_THE_WAY':
      return {
        label: lang === 'uz' ? 'Yetkazib berilmoqda' : 'В пути',
        bg: 'bg-purple-100 dark:bg-purple-950/60',
        color: 'text-purple-800 dark:text-purple-300',
      };
    case 'Yetkazildi':
    case 'DELIVERED':
    case 'COMPLETED':
      return {
        label: lang === 'uz' ? 'Yetkazildi' : 'Доставлен',
        bg: 'bg-emerald-100 dark:bg-emerald-950/60',
        color: 'text-emerald-800 dark:text-emerald-300',
      };
    case 'Bekor qilindi':
    case 'CANCELLED':
      return {
        label: lang === 'uz' ? 'Bekor qilindi' : 'Отменён',
        bg: 'bg-rose-100 dark:bg-rose-950/60',
        color: 'text-rose-800 dark:text-rose-300',
      };
    case 'EXCEPTION':
    case 'Muammo yuz berdi':
      return {
        label: lang === 'uz' ? 'Muammo yuz berdi' : 'Требуется внимание',
        bg: 'bg-red-100 dark:bg-red-950/60',
        color: 'text-red-800 dark:text-red-300',
      };
    case 'Qaytarildi':
    case 'REFUNDED':
      return {
        label: lang === 'uz' ? 'Qaytarildi' : 'Возврат',
        bg: 'bg-gray-100 dark:bg-gray-800',
        color: 'text-gray-800 dark:text-gray-300',
      };
    default:
      return {
        label: status,
        bg: 'bg-stone-100 dark:bg-stone-800',
        color: 'text-stone-800 dark:text-stone-300',
      };
  }
}

