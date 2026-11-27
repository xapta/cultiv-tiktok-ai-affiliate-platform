export interface User {
  id: number;
  name: string;
  email: string;
  password: string;
  role: string;
  timezone: string;
  is_active: boolean;
}

export interface AiModelConfig {
  id: number;
  provider_slug: string;
  model_id: string;
  display_name: string;
  is_default: boolean;
  is_fallback: boolean;
  is_free: boolean;
  input_token_limit?: number | null;
  output_token_limit?: number | null;
}

export interface AiProviderRecord {
  slug: 'openrouter' | 'google_gemini';
  name: string;
  driver: string;
  base_url: string;
  api_key: string;
  is_active: boolean;
  is_default: boolean;
  connection_status: 'not_configured' | 'configured_untested' | 'connected' | 'failed';
  last_tested_at: Date | null;
  settings: {
    timeout: number;
    max_retries?: number;
    temperature?: number;
    max_output_tokens?: number;
    test_history?: Array<{
      status: string;
      message: string;
      tested_at_wib: string;
    }>;
  };
}

export interface VoiceProfileRecord {
  provider_slug: 'google_gemini_tts' | 'google_cloud_tts';
  name: string;
  language_code: string;
  voice_id: string;
  api_key: string;
  speaking_rate: number;
  pitch: number;
  volume_gain_db: number;
  is_active: boolean;
  is_default: boolean;
  connection_status: 'not_configured' | 'configured_untested' | 'connected' | 'failed';
  last_tested_at: Date | null;
  metadata: {
    endpoint?: string;
    model_id?: string;
    style_instruction?: string;
    pace_preset?: 'slow' | 'normal' | 'fast';
  };
}

export interface SocialAccountRecord {
  id: number;
  platform: string;
  handle: string;
  display_name: string;
  external_account_id: string | null;
  avatar_url: string | null;
  status: 'not_connected' | 'connected' | 'token_expired' | 'revoked' | 'disconnected';
  affiliate_status: string;
  scopes: string[];
  token_expires_at: Date | null;
  connected_at: Date | null;
  last_synced_at: Date | null;
  last_error: string | null;
  profile_stats: Record<string, unknown> | null;
}

export interface ProductCategory {
  id: number;
  parent_id: number | null;
  name: string;
  slug: string;
  theme_preset: string;
  accent_color: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  children?: ProductCategory[];
}

export interface AffiliateProduct {
  id: number;
  user_id: number;
  product_category_id: number | null;
  category: string;
  subcategory: string | null;
  name: string;
  brand: string | null;
  seller_name: string | null;
  description: string | null;
  features: string[];
  specifications: Record<string, string>;
  target_audience: string | null;
  price: number | null;
  promo_price: number | null;
  commission_rate: number | null;
  commission_amount: number | null;
  rating: number | null;
  review_count: number | null;
  product_url: string | null;
  image_url: string | null;
  research_notes: string | null;
  data_source_type: 'official_api' | 'manual_input' | 'ai_analysis' | 'unverified';
  source_platform: string;
  verification_status: 'unverified' | 'partially_verified' | 'verified';
  affiliate_eligibility_status: 'unverified' | 'eligible' | 'not_eligible';
  approval_status: string;
  approval_notes: string | null;
  approved_by_name: string | null;
  approved_at: Date | null;
  quality_score: number | null;
  analysis_result: Record<string, unknown> | null;
  analysis_score_breakdown: Record<string, unknown> | null;
  created_at: Date;
  updated_at: Date;
}

export interface ContentIdea {
  id: number;
  user_id: number;
  affiliate_product_id: number | null;
  product_category_id: number | null;
  category: string;
  subcategory: string | null;
  product_name: string | null;
  title: string;
  hook_concept: string;
  concept_summary: string;
  visual_recommendation: string;
  cta_recommendation: string;
  content_format: string;
  marketing_angle: string;
  experience_mode: 'research_based' | 'first_hand';
  experience_notes: Record<string, string>;
  target_audience: string;
  estimated_duration_seconds: number;
  needs_fact_verification: boolean;
  saved_to_library: boolean;
  created_at: Date;
}

export interface MediaAsset {
  id: number;
  user_id: number;
  generated_content_id: number | null;
  affiliate_product_id: number | null;
  product_category_id: number | null;
  campaign_id: number | null;
  asset_type: 'image' | 'video' | 'bg_music' | 'voiceover';
  category_tag: string;
  original_name: string;
  mime_type: string;
  file_size_bytes: number;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  display_order: number;
  buffer: Buffer;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

export interface VideoScene {
  id: number;
  video_project_id: number;
  media_asset_id: number | null;
  scene_order: number;
  title: string;
  overlay_text: string;
  narration_segment: string;
  visual_recommendation: string;
  duration_seconds: number;
  transition_type: 'fade' | 'slide' | 'zoom' | 'cut';
  motion_effect: 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'static';
}

export interface SubtitleSegment {
  id: number;
  video_project_id: number;
  segment_order: number;
  start_seconds: number;
  end_seconds: number;
  text: string;
  timing_source: 'auto_estimated' | 'manual';
}

export interface VideoRenderJob {
  id: number;
  video_project_id: number;
  status: 'queued' | 'preparing' | 'rendering' | 'finalizing' | 'completed' | 'failed' | 'cancelled';
  progress_percent: number;
  stage: string;
  error_message: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface VideoProject {
  id: number;
  user_id: number;
  generated_content_id: number;
  title: string;
  composition_id: string;
  template_slug: string;
  product_category_id: number | null;
  visual_theme_preset: string;
  aspect_ratio: string;
  width: number;
  height: number;
  fps: number;
  duration_seconds: number;
  status: string;
  approval_status: string;
  subtitle_enabled: boolean;
  subtitle_style: {
    position: 'top' | 'center' | 'bottom';
    fontSize: number;
    highlightColor: string;
  };
  cta_text: string;
  voiceover_asset_id: number | null;
  voiceover_volume: number;
  bg_music_asset_id: number | null;
  bg_music_volume: number;
  output_video_path: string | null;
  thumbnail_path: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface ContentApprovalLog {
  id: number;
  user_id: number;
  generated_content_id: number;
  from_status: string;
  to_status: string;
  decision: string;
  notes: string | null;
  created_at: Date;
}

export interface GeneratedContent {
  id: number;
  user_id: number;
  content_idea_id: number | null;
  affiliate_product_id: number | null;
  product_category_id: number | null;
  category: string;
  subcategory: string | null;
  title: string;
  content_format: string;
  marketing_angle: string;
  narration_style: string;
  experience_mode: 'research_based' | 'first_hand';
  experience_notes: Record<string, string>;
  target_duration_seconds: number;
  target_audience: string;
  hook: string;
  opening: string;
  main_narration: string;
  supporting_explanation: string;
  closing: string;
  cta: string;
  caption: string;
  hashtags: string[];
  disclosure_text: string;
  status: string;
  approval_notes: string | null;
  revision_count: number;
  created_at: Date;
  updated_at: Date;
}

export interface ActivityLog {
  id: number;
  user_id: number | null;
  module: string;
  action: string;
  level: 'info' | 'warning' | 'error';
  description: string;
  created_at: Date;
}

export interface ContentPillar {
  id: number;
  slug: string;
  name: string;
  goal: string;
  target_ratio_percent: number;
  ideas_count: number;
  is_active: boolean;
}

export interface AgentConfiguration {
  id: number;
  slug: string;
  name: string;
  module: string;
  role_description: string;
  status: string;
  is_enabled: boolean;
}

export interface Campaign {
  id: number;
  name: string;
}

export interface ThemeTokens {
  preset: string;
  accentColor: string;
  bgPrimary: string;
  bgSecondary: string;
  badgeBg: string;
  badgeText: string;
}

export const CONTENT_FORMATS: Record<string, string> = {
  product_review: 'Product Review',
  product_introduction: 'Product Introduction',
  unboxing: 'Unboxing',
  problem_solution: 'Problem & Solution',
  product_comparison: 'Product Comparison',
  top_recommendations: 'Top Recommendations',
  educational_content: 'Educational Content',
  product_showcase: 'Product Showcase',
  features_benefits: 'Features & Benefits',
  deal_highlights: 'Best Deal / Product Highlights',
  buying_guide: 'Buying Guide',
  storytelling: 'Storytelling',
  faq: 'Frequently Asked Questions',
  tutorial: 'Tutorial / How to Use',
};

export const MARKETING_ANGLES: Record<string, string> = {
  auto: 'Otomatis (Dipilih AI sesuai produk)',
  problem_solving: 'Problem-Solving Angle',
  feature_focused: 'Feature-Focused Angle',
  price_value: 'Price-Value Angle',
  comparison: 'Comparison Angle',
  convenience: 'Convenience Angle',
  educational: 'Educational Angle',
  curiosity: 'Curiosity Angle',
  gift_recommendation: 'Gift Recommendation Angle',
  lifestyle: 'Lifestyle Angle',
  practical_demonstration: 'Practical Demonstration Angle',
};

export const VIDEO_TEMPLATES = [
  { value: 'product_showcase', compositionId: 'ProductShowcase', description: 'Full-bleed visual produk dengan gerak Ken Burns halus, palet warna sesuai kategori, dan tipografi editorial.' },
  { value: 'product_features', compositionId: 'ProductFeatures', description: 'Kartu daftar fitur terstruktur dengan indikator nomor fitur dan penekanan spesifikasi utama.' },
  { value: 'product_comparison', compositionId: 'ProductComparison', description: 'Tata letak perbandingan jelas (Opsi A vs B atau Kelebihan vs Keterbatasan) untuk membantu keputusan beli.' },
  { value: 'top_recommendations', compositionId: 'TopRecommendations', description: 'Format listicle bernomor (#01, #02, #03) untuk rekomendasi produk berdasarkan kebutuhan spesifik.' },
  { value: 'problem_solution', compositionId: 'ProblemSolution', description: 'Transisi berenergi dari Masalah → Penyebab → Solusi dengan aksen visual adaptif sesuai kategori produk.' },
  { value: 'product_review', compositionId: 'ProductReview', description: 'Framing fokus produk dengan badge kategori dinamis, poin fakta terverifikasi, dan catatan jujur.' },
  { value: 'educational_explainer', compositionId: 'EducationalExplainer', description: 'Struktur edukasi bersih dengan progress bar atas, poin penjelasan teratur, dan highlight kata kunci.' },
  { value: 'unboxing_style', compositionId: 'UnboxingStyle', description: 'Gaya first-impression bertahap (Paket → Isi → Detail → Kesan) dengan bingkai modern bersih.' },
  { value: 'deal_highlights', compositionId: 'DealHighlights', description: 'Sorotan nilai tambah produk & ringkasan harga (hanya menampilkan harga jika data asli tersedia).' },
  { value: 'storytelling', compositionId: 'Storytelling', description: 'Aliran bab cerita hangat (Bab 01, 02, 03) dengan crossfade lembut dan tema visual sesuai kategori.' },
];

export const THEME_PRESETS: Record<string, string> = {
  tech_dark: 'Tech Dark (Electronics & Gadgets)',
  fashion_editorial: 'Fashion Editorial (Apparel & Style)',
  beauty_soft: 'Beauty Soft (Skincare & Cosmetic)',
  health_clean: 'Health Clean (Wellness & Care)',
  home_warm: 'Home Warm (Living & Kitchen)',
  auto_carbon: 'Auto Carbon (Automotive)',
  sports_energy: 'Sports Energy (Fitness & Outdoor)',
  food_terracotta: 'Food Terracotta (Food & Beverage)',
  botanical_green: 'Botanical Green (Plants & Gardening)',
  neutral_studio: 'Neutral Studio (General Product)',
};

export const NARRATION_STYLES: Record<string, string> = {
  edukatif: 'Edukatif',
  santai: 'Santai dan Natural',
  storytelling: 'Storytelling',
  review_produk: 'Review Produk',
  persuasif: 'Persuasif',
  fun_facts: 'Fun Facts',
};

export const DURATIONS = [15, 30, 45, 60, 90];

export const REGENERABLE_SECTIONS: Record<string, string> = {
  hook: 'Hook (3 detik pertama)',
  opening: 'Opening',
  main_narration: 'Main Narration',
  supporting_explanation: 'Supporting Explanation',
  closing: 'Closing',
  cta: 'CTA',
};

export const PIPELINE_STATUSES = [
  { value: 'idea', label: 'Idea' },
  { value: 'script_draft', label: 'Script Draft' },
  { value: 'voiceover_ready', label: 'Voiceover Ready' },
  { value: 'ready_to_render', label: 'Ready to Render' },
  { value: 'rendering', label: 'Rendering' },
  { value: 'video_ready', label: 'Video Ready' },
  { value: 'pending_approval', label: 'Pending Approval' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'archived', label: 'Archived' },
];

export const PRODUCT_APPROVAL_STATUSES = [
  { value: 'discovered', label: 'Ditemukan (Discovered)' },
  { value: 'analyzed', label: 'Dianalisis AI (Analyzed)' },
  { value: 'pending_approval', label: 'Menunggu Persetujuan' },
  { value: 'approved', label: 'Disetujui (Approved)' },
  { value: 'rejected', label: 'Ditolak (Rejected)' },
  { value: 'archived', label: 'Diarsipkan (Archived)' },
];

export const CATEGORY_TAGS: Record<string, string> = {
  product_photo: 'Foto Produk Utama',
  detail_closeup: 'Foto Detail / Tekstur / Spesifikasi',
  usage_demo: 'Klip Demo / Penggunaan Produk',
  unboxing_clip: 'Klip Unboxing / Kemasan',
  lifestyle_shot: 'Foto / Klip Lifestyle & Konteks Ruang',
  plant_photo: 'Foto Tanaman / Berkebun',
  plant_video: 'Klip Video Tanaman',
  greenhouse: 'Suasana Kebun / Greenhouse',
  bg_music: 'Musik Latar Legal (Opsional)',
};

export const GEMINI_TTS_MODELS = [
  { id: 'gemini-2.5-flash-preview-tts', name: 'Gemini 2.5 Flash Preview TTS' },
  { id: 'gemini-2.5-pro-preview-tts', name: 'Gemini 2.5 Pro Preview TTS' },
];

export const GEMINI_TTS_VOICES = [
  { name: 'Kore', trait: 'Firm (Tegas & jernih)', recommended_for: 'Edukasi perawatan & review objektif' },
  { name: 'Charon', trait: 'Informative (Informatif & tenang)', recommended_for: 'Tutorial media tanam & aroid' },
  { name: 'Aoede', trait: 'Breezy (Santai & natural)', recommended_for: 'Storytelling & demonstrasi produk' },
  { name: 'Zephyr', trait: 'Bright (Cerah & ramah)', recommended_for: 'Pembukaan hook & edukasi pemula' },
  { name: 'Puck', trait: 'Upbeat (Ceria & energik)', recommended_for: 'Sorotan produk & CTA promosi natural' },
  { name: 'Sulafat', trait: 'Warm (Hangat & bersahabat)', recommended_for: 'Tips harian & interaksi audiens' },
  { name: 'Leda', trait: 'Youthful (Segar & ringan)', recommended_for: 'Video singkat 15–30 detik' },
  { name: 'Fenrir', trait: 'Excitable (Dinamis & antusias)', recommended_for: 'Highlight alat greenhouse & berkebun' },
  { name: 'Orus', trait: 'Firm (Mantap & jelas)', recommended_for: 'Penekanan manfaat & kesimpulan' },
];

export const PLANT_COACTION_NICHES = [
  'Tanaman Hias & Aroid',
  'Media Tanam & Pupuk',
  'Pot & Rak Tanaman',
  'Alat Berkebun & Grow Light',
  'Electronics & Gadgets',
  'Home & Living / Kitchen',
  'Beauty & Personal Care',
  'Fashion & Lifestyle',
];

export function themeTokensForPreset(preset: string, customAccent?: string | null): ThemeTokens {
  const map: Record<string, ThemeTokens> = {
    tech_dark: { preset: 'tech_dark', accentColor: '#38BDF8', bgPrimary: '#090D16', bgSecondary: '#111827', badgeBg: '#0EA5E9', badgeText: '#FFFFFF' },
    fashion_editorial: { preset: 'fashion_editorial', accentColor: '#E2B49A', bgPrimary: '#141214', bgSecondary: '#262124', badgeBg: '#F5EFEA', badgeText: '#1F1B1D' },
    beauty_soft: { preset: 'beauty_soft', accentColor: '#F472B6', bgPrimary: '#1B1118', bgSecondary: '#2E1A27', badgeBg: '#FDF2F8', badgeText: '#831843' },
    health_clean: { preset: 'health_clean', accentColor: '#2DD4BF', bgPrimary: '#0B161A', bgSecondary: '#12262D', badgeBg: '#CCFBF1', badgeText: '#115E59' },
    home_warm: { preset: 'home_warm', accentColor: '#F59E0B', bgPrimary: '#181410', bgSecondary: '#292119', badgeBg: '#FEF3C7', badgeText: '#78350F' },
    auto_carbon: { preset: 'auto_carbon', accentColor: '#EF4444', bgPrimary: '#0D0E12', bgSecondary: '#1C1E26', badgeBg: '#DC2626', badgeText: '#FFFFFF' },
    sports_energy: { preset: 'sports_energy', accentColor: '#F97316', bgPrimary: '#0E1217', bgSecondary: '#1A232E', badgeBg: '#EA580C', badgeText: '#FFFFFF' },
    food_terracotta: { preset: 'food_terracotta', accentColor: '#FB923C', bgPrimary: '#1C120D', bgSecondary: '#2E1D15', badgeBg: '#FFEDD5', badgeText: '#9A3412' },
    botanical_green: { preset: 'botanical_green', accentColor: '#34D399', bgPrimary: '#07130E', bgSecondary: '#0E231A', badgeBg: '#065F46', badgeText: '#ECFDF5' },
    neutral_studio: { preset: 'neutral_studio', accentColor: '#6366F1', bgPrimary: '#0F1117', bgSecondary: '#1A1E29', badgeBg: '#EEF2FF', badgeText: '#312E81' },
  };
  const tokens = { ...(map[preset] ?? map.neutral_studio) };
  if (customAccent && /^#[0-9A-Fa-f]{6}$/.test(customAccent)) {
    tokens.accentColor = customAccent;
  }
  return tokens;
}

export function resolvePresetFromName(categoryName?: string | null): string {
  const lower = (categoryName ?? '').trim().toLowerCase();
  if (!lower) return 'neutral_studio';
  if (/(electronic|gadget|tech|audio|aksesoris hp)/.test(lower)) return 'tech_dark';
  if (/(fashion|apparel|pakaian|sepatu|tas)/.test(lower)) return 'fashion_editorial';
  if (/(beauty|skincare|makeup|cosmetic)/.test(lower)) return 'beauty_soft';
  if (/(health|personal care|kesehatan)/.test(lower)) return 'health_clean';
  if (/(home|living|kitchen|household|rumah|dapur)/.test(lower)) return 'home_warm';
  if (/(automotive|otomotif|motor|mobil)/.test(lower)) return 'auto_carbon';
  if (/(sport|outdoor|olahraga)/.test(lower)) return 'sports_energy';
  if (/(food|beverage|makanan|minuman)/.test(lower)) return 'food_terracotta';
  if (/(plant|garden|tanaman|aroid|anthurium)/.test(lower)) return 'botanical_green';
  return 'neutral_studio';
}
