import type { SupportedLanguage } from '@sahar-ai/contracts';

export interface Translations {
  appName: string;
  tagline: string;
  phaseBadge: string;
  signInTitle: string;
  signInSubtitle: string;
  signInWithGoogle: string;
  firebaseUnconfiguredTitle: string;
  firebaseUnconfiguredBody: string;
  continuePreview: string;
  previewBanner: string;
  newChat: string;
  chatNav: string;
  memoryNav: string;
  providersNav: string;
  mcpNav: string;
  agentsNav: string;
  approvalsNav: string;
  knowledgeNav: string;
  ragNav: string;
  evaluationsNav: string;
  workflowsNav: string;
  marketplaceNav: string;
  analyticsNav: string;
  adminNav: string;
  historyLabel: string;
  historyEmpty: string;
  foldersLabel: string;
  searchHistoryPlaceholder: string;
  modelSelectorLabel: string;
  modelPlannedNote: string;
  welcomeTitle: string;
  welcomeSubtitle: string;
  composerPlaceholder: string;
  composerDisabledNote: string;
  sendBtn: string;
  signOut: string;
  adminTitle: string;
  adminSubtitle: string;
  adminDenied: string;
  statusFoundation: string;
  statusPlanned: string;
  themeToggle: string;
  modules: Record<string, string>;
}

export const TRANSLATIONS: Record<SupportedLanguage, Translations> = {
  uz: {
    appName: 'SAHAR AI 2.0',
    tagline: 'Mustaqil Universal AI Platforma',
    phaseBadge: '6-bosqich: Enterprise AI Platforma',
    signInTitle: 'Tizimga kirish',
    signInSubtitle: 'Firebase Authentication orqali xavfsiz kirish',
    signInWithGoogle: 'Google orqali kirish',
    firebaseUnconfiguredTitle: 'Firebase sozlamalari kiritilmagan',
    firebaseUnconfiguredBody:
      'Lokal ishga tushirish uchun .env faylida VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN va VITE_FIREBASE_PROJECT_ID qiymatlarini kiriting.',
    continuePreview: 'Faqat UI ko‘rinishini ochish (autentifikatsiyasiz)',
    previewBanner: '3-bosqich ko‘rinish rejimi — PostgreSQL va provayder kalitlari hali ulanmagan.',
    newChat: 'Yangi suhbat',
    chatNav: 'Suhbat',
    memoryNav: 'Xotira markazi',
    providersNav: 'AI Provayderlar & Vault',
    mcpNav: 'MCP Boshqaruv',
    agentsNav: 'AI Agentlar',
    approvalsNav: 'Tasdiqlashlar',
    knowledgeNav: 'Bilimlar bazasi',
    ragNav: 'RAG 2.0 Qidiruv',
    evaluationsNav: 'AI Baholash',
    workflowsNav: 'Workflow Studiya',
    marketplaceNav: 'Avto-Marketpleys',
    analyticsNav: 'Analitika',
    adminNav: 'Boshqaruv markazi',
    historyLabel: 'Suhbatlar tarixi',
    historyEmpty: 'PostgreSQL ulangach doimiy suhbatlar shu yerda chiqadi.',
    foldersLabel: 'Papkalar',
    searchHistoryPlaceholder: 'Suhbat qidirish…',
    modelSelectorLabel: 'Model tanlash (2-bosqich)',
    modelPlannedNote: 'Rejalashtirilgan provayderlar — hali faol emas',
    welcomeTitle: 'SAHAR AI 2.0 ish maydoni',
    welcomeSubtitle:
      'Muloqot, MCP, Skills, avtonom agentlar va tasdiqqa asoslangan operatsiyalar uchun mustaqil platforma.',
    composerPlaceholder: 'AI provayderlari 2-bosqichda ulanadi...',
    composerDisabledNote: 'Soxta AI javoblari o‘chirilgan. Model Router 2-bosqichda faollashtiriladi.',
    sendBtn: 'Yuborish',
    signOut: 'Chiqish',
    adminTitle: 'Admin Boshqaruv Markazi',
    adminSubtitle: '18 ta modul holati, RBAC va audit nazorati',
    adminDenied: 'Bu bo‘lim faqat SUPER_ADMIN uchun ochiq.',
    statusFoundation: 'Asos tayyor',
    statusPlanned: 'Rejada',
    themeToggle: 'Mavzu',
    modules: {
      universal_ai_chat: 'Universal AI Chat',
      ai_provider_manager: 'AI Provayderlar',
      model_router: 'Model Router',
      secure_api_key_vault: 'Xavfsiz API Vault',
      universal_mcp_client: 'Universal MCP Mijoz',
      skills_manager: 'Skills Boshqaruvi',
      agent_orchestration_engine: 'Agent Orkestratori',
      approval_and_permission_engine: 'Tasdiqlash va Ruxsatlar',
      gemini_live_voice: 'Gemini Live Ovoz',
      elevenlabs_voice: 'ElevenLabs Ovoz',
      long_term_memory: 'Uzoq muddatli xotira',
      knowledge_base_rag: 'Bilimlar bazasi va RAG',
      internet_research: 'Internet Tadqiqot',
      document_intelligence: 'Hujjat Tahlili',
      sahar_uz_integration_adapter: 'SAHAR.UZ Adapter',
      usage_and_cost_analytics: 'Xarajat va Foydalanish',
      automation_studio: 'Avtomatlashtirish',
      security_and_audit_center: 'Xavfsizlik va Audit',
    },
  },
  ru: {
    appName: 'SAHAR AI 2.0',
    tagline: 'Независимая универсальная AI-платформа',
    phaseBadge: 'Фаза 6: Enterprise AI-платформа',
    signInTitle: 'Вход в систему',
    signInSubtitle: 'Безопасный вход через Firebase Authentication',
    signInWithGoogle: 'Войти через Google',
    firebaseUnconfiguredTitle: 'Firebase ещё не настроен',
    firebaseUnconfiguredBody:
      'Для локального входа укажите VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN и VITE_FIREBASE_PROJECT_ID в .env.',
    continuePreview: 'Открыть предпросмотр UI (без входа)',
    previewBanner: 'Режим предпросмотра Фазы 3 — PostgreSQL и ключи провайдеров не подключены.',
    newChat: 'Новый чат',
    chatNav: 'Чат',
    memoryNav: 'Центр памяти',
    providersNav: 'AI-провайдеры и Vault',
    mcpNav: 'Консоль MCP',
    agentsNav: 'AI Агенты',
    approvalsNav: 'Подтверждения',
    knowledgeNav: 'База знаний',
    ragNav: 'RAG 2.0 Поиск',
    evaluationsNav: 'AI Оценка',
    workflowsNav: 'Студия Workflow',
    marketplaceNav: 'Маркетплейс',
    analyticsNav: 'Аналитика',
    adminNav: 'Центр управления',
    historyLabel: 'История чатов',
    historyEmpty: 'После подключения PostgreSQL чаты сохраняются здесь.',
    foldersLabel: 'Папки',
    searchHistoryPlaceholder: 'Поиск по чатам…',
    modelSelectorLabel: 'Выбор модели (Фаза 2)',
    modelPlannedNote: 'Запланированные провайдеры — пока не активны',
    welcomeTitle: 'Рабочее пространство SAHAR AI 2.0',
    welcomeSubtitle:
      'Независимая платформа для диалога, MCP, Skills, автономных агентов и управляемых операций.',
    composerPlaceholder: 'AI-провайдеры будут подключены в Фазе 2...',
    composerDisabledNote: 'Фиктивные ответы отключены. Model Router активируется в Фазе 2.',
    sendBtn: 'Отправить',
    signOut: 'Выйти',
    adminTitle: 'Центр управления администратора',
    adminSubtitle: 'Статус 18 модулей, RBAC и аудит безопасности',
    adminDenied: 'Раздел доступен только SUPER_ADMIN.',
    statusFoundation: 'Основа готова',
    statusPlanned: 'В плане',
    themeToggle: 'Тема',
    modules: {
      universal_ai_chat: 'Универсальный AI-чат',
      ai_provider_manager: 'AI-провайдеры',
      model_router: 'Model Router',
      secure_api_key_vault: 'Защищённый Vault',
      universal_mcp_client: 'Универсальный MCP',
      skills_manager: 'Менеджер Skills',
      agent_orchestration_engine: 'Оркестратор агентов',
      approval_and_permission_engine: 'Подтверждения и права',
      gemini_live_voice: 'Gemini Live Голос',
      elevenlabs_voice: 'ElevenLabs Голос',
      long_term_memory: 'Долговременная память',
      knowledge_base_rag: 'База знаний и RAG',
      internet_research: 'Веб-исследования',
      document_intelligence: 'Анализ документов',
      sahar_uz_integration_adapter: 'Адаптер SAHAR.UZ',
      usage_and_cost_analytics: 'Расходы и аналитика',
      automation_studio: 'Студия автоматизации',
      security_and_audit_center: 'Безопасность и аудит',
    },
  },
  en: {
    appName: 'SAHAR AI 2.0',
    tagline: 'Independent Universal AI Platform',
    phaseBadge: 'Phase 6: Enterprise AI Platform',
    signInTitle: 'Sign in',
    signInSubtitle: 'Protected by Firebase Authentication',
    signInWithGoogle: 'Continue with Google',
    firebaseUnconfiguredTitle: 'Firebase config not provided',
    firebaseUnconfiguredBody:
      'Set VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, and VITE_FIREBASE_PROJECT_ID in .env to enable sign-in.',
    continuePreview: 'Open read-only UI preview (unauthenticated)',
    previewBanner: 'Phase 3 UI preview — connect PostgreSQL + pgvector and provider keys for live persistence.',
    newChat: 'New chat',
    chatNav: 'Chat',
    memoryNav: 'Memory Center',
    providersNav: 'AI Providers & Vault',
    mcpNav: 'MCP Control',
    agentsNav: 'AI Agents',
    approvalsNav: 'Approvals',
    knowledgeNav: 'Knowledge Base',
    ragNav: 'RAG 2.0 Search',
    evaluationsNav: 'AI Evaluations',
    workflowsNav: 'Workflow Studio',
    marketplaceNav: 'Marketplace',
    analyticsNav: 'Analytics',
    adminNav: 'Control Center',
    historyLabel: 'Chat history',
    historyEmpty: 'Persistent conversations appear here when PostgreSQL is connected.',
    foldersLabel: 'Folders',
    searchHistoryPlaceholder: 'Search conversations…',
    modelSelectorLabel: 'Model selector (Phase 2)',
    modelPlannedNote: 'Planned providers — not active yet',
    welcomeTitle: 'SAHAR AI 2.0 workspace',
    welcomeSubtitle:
      'Independent platform for conversation, MCP, Skills, autonomous agents, and approval-gated operations.',
    composerPlaceholder: 'AI providers connect in Phase 2...',
    composerDisabledNote: 'Mock AI responses are disabled. Model Router activates in Phase 2.',
    sendBtn: 'Send',
    signOut: 'Sign out',
    adminTitle: 'Admin Control Center',
    adminSubtitle: '18-module roadmap status, RBAC, and audit controls',
    adminDenied: 'This section requires SUPER_ADMIN access.',
    statusFoundation: 'Foundation ready',
    statusPlanned: 'Planned',
    themeToggle: 'Theme',
    modules: {
      universal_ai_chat: 'Universal AI Chat',
      ai_provider_manager: 'AI Providers',
      model_router: 'Model Router',
      secure_api_key_vault: 'Secure API Vault',
      universal_mcp_client: 'Universal MCP Client',
      skills_manager: 'Skills Manager',
      agent_orchestration_engine: 'Agent Orchestrator',
      approval_and_permission_engine: 'Approvals & Policies',
      gemini_live_voice: 'Gemini Live Voice',
      elevenlabs_voice: 'ElevenLabs Voice',
      long_term_memory: 'Long-term Memory',
      knowledge_base_rag: 'Knowledge Base & RAG',
      internet_research: 'Internet Research',
      document_intelligence: 'Document Intelligence',
      sahar_uz_integration_adapter: 'SAHAR.UZ Adapter',
      usage_and_cost_analytics: 'Usage & Cost Analytics',
      automation_studio: 'Automation Studio',
      security_and_audit_center: 'Security & Audit Center',
    },
  },
};
