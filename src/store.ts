import crypto from 'node:crypto';
import type {
  ActivityLog,
  AffiliateProduct,
  AgentConfiguration,
  AiModelConfig,
  AiProviderRecord,
  Campaign,
  ContentApprovalLog,
  ContentIdea,
  ContentPillar,
  GeneratedContent,
  MediaAsset,
  ProductCategory,
  SocialAccountRecord,
  SubtitleSegment,
  User,
  VideoProject,
  VideoRenderJob,
  VideoScene,
  VoiceProfileRecord,
} from './types.js';
import { CONTENT_FORMATS, resolvePresetFromName, themeTokensForPreset, VIDEO_TEMPLATES } from './types.js';

let seqId = 100;
export function nextId(): number {
  seqId += 1;
  return seqId;
}

export function formatWib(date: Date | null | undefined, withSeconds = false): string {
  if (!date) return 'Belum pernah';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
    hour12: false,
  }).format(date);
}

export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 8) return trimmed ? '****' : '';
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

// In-memory sessions
export const sessions = new Map<string, { userId: number; createdAt: Date }>();

export function createSession(userId: number): string {
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { userId, createdAt: new Date() });
  return token;
}

// Seeded Users
export const users: User[] = [
  {
    id: 1,
    name: 'Plant Coaction Owner',
    email: 'owner@plantcoaction.local',
    password: 'PlantCoaction2026!',
    role: 'owner',
    timezone: 'Asia/Jakarta',
    is_active: true,
  },
];

// Seeded Application Settings
export const appSettings = new Map<string, string>([
  ['brand.name', 'Plant Coaction'],
  ['brand.tiktok_handle', '@plant.coaction'],
  ['automation.mode', 'semi_automatic'],
  ['automation.daily_target', '1'],
  ['automation.timezone', 'Asia/Jakarta'],
  ['ai.default_provider', process.env.AI_DEFAULT_PROVIDER || 'openrouter'],
  ['ai.fallback_enabled', process.env.AI_FALLBACK_ENABLED === 'true' ? '1' : '0'],
  ['tts.default_provider', process.env.TTS_DEFAULT_PROVIDER || 'google_gemini_tts'],
  ['system.last_scheduler_heartbeat', ''],
]);

// Seeded AI Providers
const initialOpenRouterKey = (process.env.OPENROUTER_API_KEY || '').trim();
const initialGeminiKey = (process.env.GEMINI_API_KEY || '').trim();

export const aiProviders: Record<'openrouter' | 'google_gemini', AiProviderRecord> = {
  openrouter: {
    slug: 'openrouter',
    name: 'OpenRouter',
    driver: 'openrouter',
    base_url: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
    api_key: initialOpenRouterKey,
    is_active: true,
    is_default: (appSettings.get('ai.default_provider') || 'openrouter') === 'openrouter',
    connection_status: initialOpenRouterKey ? 'configured_untested' : 'not_configured',
    last_tested_at: null,
    settings: {
      timeout: Number(process.env.OPENROUTER_TIMEOUT || 30),
    },
  },
  google_gemini: {
    slug: 'google_gemini',
    name: 'Google Gemini',
    driver: 'google_gemini',
    base_url: process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta',
    api_key: initialGeminiKey,
    is_active: true,
    is_default: appSettings.get('ai.default_provider') === 'google_gemini',
    connection_status: initialGeminiKey ? 'configured_untested' : 'not_configured',
    last_tested_at: null,
    settings: {
      timeout: Number(process.env.GEMINI_TIMEOUT || 30),
      max_retries: Number(process.env.GEMINI_MAX_RETRIES || 1),
      temperature: 0.7,
      max_output_tokens: 2048,
      test_history: [],
    },
  },
};

export const aiModelConfigs: AiModelConfig[] = [];
if (process.env.OPENROUTER_DEFAULT_MODEL) {
  aiModelConfigs.push({
    id: nextId(),
    provider_slug: 'openrouter',
    model_id: process.env.OPENROUTER_DEFAULT_MODEL,
    display_name: process.env.OPENROUTER_DEFAULT_MODEL,
    is_default: true,
    is_fallback: false,
    is_free: process.env.OPENROUTER_DEFAULT_MODEL.includes(':free'),
  });
}
if (process.env.GEMINI_DEFAULT_MODEL) {
  aiModelConfigs.push({
    id: nextId(),
    provider_slug: 'google_gemini',
    model_id: process.env.GEMINI_DEFAULT_MODEL,
    display_name: process.env.GEMINI_DEFAULT_MODEL,
    is_default: true,
    is_fallback: false,
    is_free: true,
  });
}

// Seeded Voice Profiles
const initialGoogleTtsKey = (process.env.GOOGLE_TTS_API_KEY || '').trim();

export const voiceProfiles: Record<'google_gemini_tts' | 'google_cloud_tts', VoiceProfileRecord> = {
  google_gemini_tts: {
    provider_slug: 'google_gemini_tts',
    name: 'Google Gemini TTS — Bahasa Indonesia',
    language_code: 'id-ID',
    voice_id: process.env.GEMINI_TTS_VOICE || 'Kore',
    api_key: '',
    speaking_rate: 1.0,
    pitch: 0.0,
    volume_gain_db: 0.0,
    is_active: true,
    is_default: true,
    connection_status: initialGeminiKey ? 'configured_untested' : 'not_configured',
    last_tested_at: null,
    metadata: {
      model_id: process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts',
      style_instruction:
        'Ucapkan secara natural, ramah, jelas, dan bertempo sedang dalam Bahasa Indonesia seperti praktisi tanaman hias.',
      pace_preset: 'normal',
    },
  },
  google_cloud_tts: {
    provider_slug: 'google_cloud_tts',
    name: 'Google Cloud TTS — Bahasa Indonesia',
    language_code: process.env.GOOGLE_TTS_LANGUAGE_CODE || 'id-ID',
    voice_id: process.env.GOOGLE_TTS_VOICE_NAME || '',
    api_key: initialGoogleTtsKey,
    speaking_rate: Number(process.env.GOOGLE_TTS_SPEAKING_RATE || 1.0),
    pitch: Number(process.env.GOOGLE_TTS_PITCH || 0.0),
    volume_gain_db: Number(process.env.GOOGLE_TTS_VOLUME_GAIN_DB || 0.0),
    is_active: true,
    is_default: false,
    connection_status: initialGoogleTtsKey ? 'configured_untested' : 'not_configured',
    last_tested_at: null,
    metadata: {
      endpoint: process.env.GOOGLE_TTS_ENDPOINT || 'https://texttospeech.googleapis.com/v1',
    },
  },
};

// Seeded Social Account
export const socialAccounts: SocialAccountRecord[] = [
  {
    id: 1,
    platform: 'tiktok',
    handle: '@plant.coaction',
    display_name: 'Plant Coaction',
    external_account_id: null,
    avatar_url: null,
    status: 'not_connected',
    affiliate_status: 'unverified',
    scopes: [],
    token_expires_at: null,
    connected_at: null,
    last_synced_at: null,
    last_error: null,
    profile_stats: null,
  },
];

// Seeded Content Pillars (from DatabaseSeeder)
export const contentPillars: ContentPillar[] = [
  { id: 1, slug: 'tips-perawatan-tanaman', name: 'Tips Perawatan Tanaman', goal: 'Membangun kepercayaan audiens lewat edukasi perawatan harian.', target_ratio_percent: 20, ideas_count: 0, is_active: true },
  { id: 2, slug: 'problem-solving-tanaman', name: 'Problem Solving Tanaman', goal: 'Mengatasi akar busuk, hama, dan stres repotting secara praktis.', target_ratio_percent: 20, ideas_count: 0, is_active: true },
  { id: 3, slug: 'review-media-tanam', name: 'Review & Racikan Media Tanam', goal: 'Edukasi cocopeat, perlite, pumice, pakis, dan media aroid.', target_ratio_percent: 15, ideas_count: 0, is_active: true },
  { id: 4, slug: 'perawatan-aroid-anthurium', name: 'Perawatan Aroid & Anthurium', goal: 'Mempertahankan identitas inti Plant Coaction sebagai praktisi aroid.', target_ratio_percent: 15, ideas_count: 0, is_active: true },
  { id: 5, slug: 'review-alat-berkebun', name: 'Review & Demo Alat Berkebun', goal: 'Demonstrasi objektif sprayer, gunting pruning, dan meteran pH.', target_ratio_percent: 15, ideas_count: 0, is_active: true },
  { id: 6, slug: 'greenhouse-mikroklimat', name: 'Greenhouse & Perlengkapan Kolektor', goal: 'Membahas grow light, hygrometer, sirkulasi udara, dan pot transparan.', target_ratio_percent: 15, ideas_count: 0, is_active: true },
];

// Seeded Agent Configurations (from DatabaseSeeder)
export const agentConfigurations: AgentConfiguration[] = [
  { id: 1, slug: 'tiktok-product-researcher', name: 'TikTok Affiliate Product Researcher', module: 'affiliate_product_research', role_description: 'Menilai kandidat produk TikTok Shop relevan untuk Plant Coaction.', status: 'draft', is_enabled: true },
  { id: 2, slug: 'tiktok-content-strategist', name: 'TikTok Affiliate Content Strategist', module: 'content_strategy', role_description: 'Menyusun ide, variasi hook, dan naskah edukasi-affiliate Bahasa Indonesia.', status: 'draft', is_enabled: true },
  { id: 3, slug: 'remotion-video-producer', name: 'Remotion Video Producer', module: 'video_production', role_description: 'Menyiapkan komposisi Remotion 9:16, sinkronisasi voiceover & subtitle.', status: 'draft', is_enabled: true },
  { id: 4, slug: 'content-qc-agent', name: 'Content Quality Control Agent', module: 'content_generation', role_description: 'Memeriksa kepatuhan klaim, disclosure affiliate, dan kualitas audio/visual.', status: 'draft', is_enabled: true },
  { id: 5, slug: 'tiktok-publishing-agent', name: 'TikTok Publishing Agent', module: 'publishing_workflow', role_description: 'Mengelola antrean jadwal publikasi resmi TikTok dan status keranjang kuning.', status: 'draft', is_enabled: true },
];

// Seeded Universal Product Categories (from ProductCategorySeeder)
const rawCategories = [
  { name: 'Electronics & Gadgets', slug: 'electronics-gadgets', theme_preset: 'tech_dark', accent_color: '#38BDF8', description: 'Gadget, audio, aksesoris smartphone, smart home, komputer, dan perangkat elektronik.' },
  { name: 'Fashion & Apparel', slug: 'fashion-apparel', theme_preset: 'fashion_editorial', accent_color: '#E2B49A', description: 'Pakaian harian, outerwear, tas, sepatu, jam tangan, dan aksesoris fashion.' },
  { name: 'Beauty & Skincare', slug: 'beauty-skincare', theme_preset: 'beauty_soft', accent_color: '#F472B6', description: 'Skincare, makeup, haircare, parfum, dan alat kecantikan.' },
  { name: 'Health & Personal Care', slug: 'health-personal-care', theme_preset: 'health_clean', accent_color: '#2DD4BF', description: 'Perawatan diri, kebersihan harian, oral care, dan perlengkapan kebugaran ringan.' },
  { name: 'Home & Living', slug: 'home-living', theme_preset: 'home_warm', accent_color: '#F59E0B', description: 'Dekorasi rumah, penyimpanan, bedding, pencahayaan, dan kenyamanan ruang.' },
  { name: 'Kitchen & Household', slug: 'kitchen-household', theme_preset: 'home_warm', accent_color: '#F59E0B', description: 'Peralatan masak, alat kebersihan, tumbler, dan perlengkapan dapur praktis.' },
  { name: 'Automotive & Accessories', slug: 'automotive-accessories', theme_preset: 'auto_carbon', accent_color: '#EF4444', description: 'Aksesoris mobil, motor, perawatan bodi/interior, dan perlengkapan berkendara.' },
  { name: 'Sports & Outdoor', slug: 'sports-outdoor', theme_preset: 'sports_energy', accent_color: '#F97316', description: 'Alat olahraga, fitness rumahan, camping, lari, dan aktivitas luar ruang.' },
  { name: 'Baby & Kids', slug: 'baby-kids', theme_preset: 'beauty_soft', accent_color: '#38BDF8', description: 'Perlengkapan bayi, mainan edukasi anak, pakaian anak, dan kebutuhan parenting.' },
  { name: 'Pet Supplies', slug: 'pet-supplies', theme_preset: 'home_warm', accent_color: '#FB923C', description: 'Kebutuhan kucing, anjing, grooming, mainan, dan perlengkapan hewan peliharaan.' },
  { name: 'Food & Beverage', slug: 'food-beverage', theme_preset: 'food_terracotta', accent_color: '#FB923C', description: 'Camilan, kopi, teh, bumbu masakan, dan minuman kemasan.' },
  { name: 'Books & Education', slug: 'books-education', theme_preset: 'neutral_studio', accent_color: '#6366F1', description: 'Buku, alat tulis, perlengkapan belajar, dan produktivitas.' },
  { name: 'Toys & Hobbies', slug: 'toys-hobbies', theme_preset: 'sports_energy', accent_color: '#A855F7', description: 'Koleksi hobi, board game, kerajinan DIY, dan mainan kreatif.' },
  { name: 'Plants & Gardening', slug: 'plants-gardening', theme_preset: 'botanical_green', accent_color: '#34D399', description: 'Tanaman hias, aroid, media tanam, pot, pupuk, grow light, dan perlengkapan berkebun.' },
  { name: 'Other / General', slug: 'other-general', theme_preset: 'neutral_studio', accent_color: '#6366F1', description: 'Kategori umum untuk produk lain di luar daftar utama TikTok Shop.' },
];

export const productCategories: ProductCategory[] = rawCategories.map((c, idx) => ({
  id: idx + 1,
  parent_id: null,
  name: c.name,
  slug: c.slug,
  theme_preset: c.theme_preset,
  accent_color: c.accent_color,
  description: c.description,
  sort_order: (idx + 1) * 10,
  is_active: true,
}));

// Collections (empty by default — honest zero-dummy policy matching original app)
export const affiliateProducts: AffiliateProduct[] = [];
export const contentIdeas: ContentIdea[] = [];
export const generatedContents: GeneratedContent[] = [];
export const videoProjects: VideoProject[] = [];
export const videoScenes: VideoScene[] = [];
export const subtitleSegments: SubtitleSegment[] = [];
export const videoRenderJobs: VideoRenderJob[] = [];
export const mediaAssets: MediaAsset[] = [];
export const contentApprovalLogs: ContentApprovalLog[] = [];
export const activityLogs: ActivityLog[] = [];
export const campaigns: Campaign[] = [];

export function addActivityLog(
  module: string,
  action: string,
  description: string,
  level: 'info' | 'warning' | 'error' = 'info',
  userId: number | null = 1,
): ActivityLog {
  const entry: ActivityLog = {
    id: nextId(),
    user_id: userId,
    module,
    action,
    level,
    description,
    created_at: new Date(),
  };
  activityLogs.unshift(entry);
  return entry;
}

export function getCategoryTree(): ProductCategory[] {
  const roots = productCategories.filter((c) => c.parent_id === null && c.is_active);
  return roots
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((r) => ({
      ...r,
      children: productCategories.filter((c) => c.parent_id === r.id && c.is_active),
    }));
}

export function resolveCategory(categoryId?: number | null, categoryName?: string | null): ProductCategory | null {
  if (categoryId) {
    const found = productCategories.find((c) => c.id === categoryId);
    if (found) return found;
  }
  if (categoryName) {
    const lower = categoryName.trim().toLowerCase();
    const found = productCategories.find((c) => c.name.toLowerCase() === lower || c.slug === lower);
    if (found) return found;
  }
  return productCategories.find((c) => c.slug === 'other-general') ?? productCategories[0] ?? null;
}

export function getOrCreateVideoProjectForContent(content: GeneratedContent): VideoProject {
  const existing = videoProjects.find((p) => p.generated_content_id === content.id);
  if (existing) return existing;

  const formatMap: Record<string, string> = {
    product_review: 'product_review',
    unboxing: 'unboxing_style',
    problem_solution: 'problem_solution',
    product_comparison: 'product_comparison',
    top_recommendations: 'top_recommendations',
    educational_content: 'educational_explainer',
    buying_guide: 'educational_explainer',
    faq: 'educational_explainer',
    tutorial: 'educational_explainer',
    product_showcase: 'product_showcase',
    product_introduction: 'product_showcase',
    features_benefits: 'product_features',
    deal_highlights: 'deal_highlights',
    storytelling: 'storytelling',
  };
  const templateSlug = formatMap[content.content_format] || 'product_showcase';
  const tpl = VIDEO_TEMPLATES.find((t) => t.value === templateSlug) ?? VIDEO_TEMPLATES[0];
  const cat = resolveCategory(content.product_category_id, content.category);
  const preset = cat?.theme_preset || resolvePresetFromName(content.category);
  const tokens = themeTokensForPreset(preset, cat?.accent_color);
  const duration = Math.max(10, content.target_duration_seconds || 30);

  const project: VideoProject = {
    id: nextId(),
    user_id: content.user_id,
    generated_content_id: content.id,
    title: content.title,
    composition_id: tpl.compositionId,
    template_slug: tpl.value,
    product_category_id: content.product_category_id,
    visual_theme_preset: preset,
    aspect_ratio: '9:16',
    width: 1080,
    height: 1920,
    fps: 30,
    duration_seconds: duration,
    status: 'draft',
    approval_status: 'draft',
    subtitle_enabled: true,
    subtitle_style: {
      position: 'bottom',
      fontSize: 44,
      highlightColor: tokens.accentColor,
    },
    cta_text: content.cta || 'Simpan video ini dan diskusi di komentar.',
    voiceover_asset_id: null,
    voiceover_volume: 1.0,
    bg_music_asset_id: null,
    bg_music_volume: 0.15,
    output_video_path: null,
    thumbnail_path: null,
    created_at: new Date(),
    updated_at: new Date(),
  };
  videoProjects.unshift(project);

  // Seed 3 initial scenes
  const effects: VideoScene['motion_effect'][] = ['zoom_in', 'pan_right', 'zoom_out'];
  const perScene = Math.round((duration / 3) * 10) / 10;
  const seedScenes = [
    {
      title: 'Hook',
      overlay_text: content.hook || content.title,
      narration_segment: content.hook || content.title,
      visual_recommendation: 'Close-up utama produk atau konteks masalah',
    },
    {
      title: 'Penjelasan Utama',
      overlay_text: (content.main_narration || content.title).slice(0, 90),
      narration_segment: content.main_narration || '',
      visual_recommendation: 'Detail fitur, bahan, atau cara penggunaan',
    },
    {
      title: 'Ringkasan & CTA',
      overlay_text: content.closing || content.cta || 'Ringkasan & rekomendasi',
      narration_segment: `${content.closing} ${content.cta}`.trim(),
      visual_recommendation: 'Tampilan produk utuh dan CTA',
    },
  ];
  const attachedAssets = mediaAssets.filter(
    (a) => a.generated_content_id === content.id && (a.asset_type === 'image' || a.asset_type === 'video'),
  );
  seedScenes.forEach((s, idx) => {
    videoScenes.push({
      id: nextId(),
      video_project_id: project.id,
      media_asset_id: attachedAssets[idx]?.id ?? null,
      scene_order: idx + 1,
      title: s.title,
      overlay_text: s.overlay_text,
      narration_segment: s.narration_segment,
      visual_recommendation: s.visual_recommendation,
      duration_seconds: perScene,
      transition_type: idx === 0 ? 'fade' : 'slide',
      motion_effect: effects[idx % effects.length],
    });
  });

  regenerateSubtitlesForProject(project, buildFullNarration(content), duration);
  return project;
}

export function buildFullNarration(content: GeneratedContent): string {
  return [content.hook, content.opening, content.main_narration, content.supporting_explanation, content.closing, content.cta]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' ');
}

export function regenerateSubtitlesForProject(project: VideoProject, narration: string, totalDuration: number): void {
  for (let i = subtitleSegments.length - 1; i >= 0; i -= 1) {
    if (subtitleSegments[i].video_project_id === project.id) {
      subtitleSegments.splice(i, 1);
    }
  }
  const words = narration.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return;

  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += 6) {
    chunks.push(words.slice(i, i + 6).join(' '));
  }
  const totalWords = words.length;
  let cursor = 0;
  chunks.forEach((chunk, idx) => {
    const chunkWords = chunk.split(/\s+/).length;
    const dur = Math.max(0.8, (chunkWords / totalWords) * totalDuration);
    const start = Math.round(cursor * 100) / 100;
    const end = idx === chunks.length - 1 ? Math.round(totalDuration * 100) / 100 : Math.round((cursor + dur) * 100) / 100;
    subtitleSegments.push({
      id: nextId(),
      video_project_id: project.id,
      segment_order: idx + 1,
      start_seconds: start,
      end_seconds: Math.max(start + 0.4, end),
      text: chunk,
      timing_source: 'auto_estimated',
    });
    cursor = end;
  });
}

export function getAiOverview() {
  const defaultAiSlug = (appSettings.get('ai.default_provider') || 'openrouter') as 'openrouter' | 'google_gemini';
  const fallbackEnabled = appSettings.get('ai.fallback_enabled') === '1';
  const openRouter = aiProviders.openrouter;
  const gemini = aiProviders.google_gemini;
  const activeAi = defaultAiSlug === 'google_gemini' ? gemini : openRouter;
  const defaultModel = aiModelConfigs.find((m) => m.provider_slug === defaultAiSlug && m.is_default) ?? null;

  const defaultTtsSlug = (appSettings.get('tts.default_provider') || 'google_gemini_tts') as 'google_gemini_tts' | 'google_cloud_tts';
  const activeTts = voiceProfiles[defaultTtsSlug];
  const ttsConfigured = defaultTtsSlug === 'google_gemini_tts' ? Boolean(gemini.api_key) : Boolean(activeTts.api_key);

  const counts = {
    content_ideas: contentIdeas.length,
    draft_contents: generatedContents.filter((c) => c.status === 'script_draft' || c.status === 'draft').length,
    pending_approval: generatedContents.filter((c) => c.status === 'pending_approval').length,
    rendered_videos: videoProjects.filter((p) => p.status === 'completed').length,
    scheduled_publications: 0,
    verified_products: affiliateProducts.filter((p) => p.approval_status === 'approved').length,
  };

  const tiktokAccount = socialAccounts[0];
  const tiktokConnected = tiktokAccount?.status === 'connected';

  return {
    counts,
    providers: {
      ai: {
        slug: defaultAiSlug,
        name: activeAi.name,
        configured: Boolean(activeAi.api_key),
        status: activeAi.connection_status,
        default_model: defaultModel?.model_id ?? null,
        last_tested_at: activeAi.last_tested_at,
        fallback_enabled: fallbackEnabled,
        openrouter_status: openRouter.connection_status,
        gemini_status: gemini.connection_status,
      },
      tts: {
        slug: defaultTtsSlug,
        name: defaultTtsSlug === 'google_gemini_tts' ? 'Google Gemini TTS' : 'Google Cloud TTS',
        configured: ttsConfigured,
        status: activeTts.connection_status,
        voice_id: activeTts.voice_id || null,
        language_code: activeTts.language_code,
        last_tested_at: activeTts.last_tested_at,
      },
      queue: {
        driver: 'in-memory',
        pending_jobs: videoRenderJobs.filter((j) => ['queued', 'preparing', 'rendering'].includes(j.status)).length,
        failed_jobs: videoRenderJobs.filter((j) => j.status === 'failed').length,
        timezone: appSettings.get('automation.timezone') || 'Asia/Jakarta',
      },
      video: {
        ready: true,
        node: true,
        ffmpeg: false,
        remotion_installed: false,
        message: 'Remotion studio tersedia di /remotion (preview interaktif aktif di browser).',
      },
      tiktok: {
        handle: tiktokAccount?.handle || '@plant.coaction',
        account_status: tiktokAccount?.status || 'not_connected',
        affiliate_status: tiktokAccount?.affiliate_status || 'unverified',
        message: tiktokConnected
          ? 'Akun TikTok terhubung via OAuth v2 resmi.'
          : 'Kredensial TikTok OAuth belum dikonfigurasi pada .env.',
      },
    },
    recent_activities: activityLogs.slice(0, 8),
  };
}

export function getStatusLabel(status: string): string {
  const map: Record<string, string> = {
    not_configured: 'Belum Dikonfigurasi',
    configured_untested: 'Belum Diuji',
    connected: 'Terhubung',
    failed: 'Gagal',
  };
  return map[status] || status;
}

export function formatFormatsHelper() {
  return CONTENT_FORMATS;
}
