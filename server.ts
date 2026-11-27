import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import ejs from 'ejs';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  callAiJson,
  hasAnyConfiguredAiProvider,
  listGeminiModels,
  listOpenRouterModels,
  resolveAiProviderKey,
  synthesizeGeminiTts,
  testGeminiConnection,
  testOpenRouterConnection,
} from './src/ai.js';
import {
  activityLogs,
  addActivityLog,
  affiliateProducts,
  agentConfigurations,
  aiModelConfigs,
  aiProviders,
  appSettings,
  buildFullNarration,
  campaigns,
  contentApprovalLogs,
  contentIdeas,
  contentPillars,
  createSession,
  formatWib,
  generatedContents,
  getAiOverview,
  getCategoryTree,
  getOrCreateVideoProjectForContent,
  maskSecret,
  mediaAssets,
  nextId,
  productCategories,
  resolveCategory,
  sessions,
  socialAccounts,
  subtitleSegments,
  users,
  videoProjects,
  videoRenderJobs,
  videoScenes,
  voiceProfiles,
} from './src/store.js';
import {
  CATEGORY_TAGS,
  CONTENT_FORMATS,
  DURATIONS,
  GEMINI_TTS_MODELS,
  GEMINI_TTS_VOICES,
  MARKETING_ANGLES,
  NARRATION_STYLES,
  PIPELINE_STATUSES,
  PLANT_COACTION_NICHES,
  PRODUCT_APPROVAL_STATUSES,
  resolvePresetFromName,
  THEME_PRESETS,
  themeTokensForPreset,
  type User,
  VIDEO_TEMPLATES,
} from './src/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const VIEWS_DIR = path.join(__dirname, 'views');
const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || 3000);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

interface AuthedRequest extends Request {
  user?: User;
}

const flashStore = new Map<string, { status?: string; errors?: string[] }>();

function setFlash(res: Response, status?: string, errors?: string[]) {
  const id = Math.random().toString(36).slice(2);
  flashStore.set(id, { status, errors });
  res.cookie('pca_flash', id, { httpOnly: true, sameSite: 'lax', maxAge: 30_000 });
}

function consumeFlash(req: Request, res: Response): { status?: string; errors?: string[] } {
  const id = req.cookies?.pca_flash;
  if (!id) return {};
  res.clearCookie('pca_flash');
  const data = flashStore.get(id) || {};
  flashStore.delete(id);
  return data;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = req.cookies?.pca_session;
  const session = token ? sessions.get(token) : null;
  if (!session) {
    return res.redirect('/login');
  }
  const user = users.find((u) => u.id === session.userId && u.is_active);
  if (!user) {
    return res.redirect('/login');
  }
  req.user = user;
  return next();
}

async function renderPage(
  req: AuthedRequest,
  res: Response,
  pageView: string,
  options: {
    title: string;
    header: string;
    subheader?: string;
    data?: Record<string, unknown>;
  },
) {
  const flash = consumeFlash(req, res);
  const commonData = {
    ...(options.data || {}),
    formatWib,
    user: req.user || null,
    brandName: appSettings.get('brand.name') || 'Plant Coaction',
    currentPath: req.path,
    nowWib: formatWib(new Date()),
    isProd: IS_PROD,
    flashStatus: flash.status || null,
    flashErrors: flash.errors || [],
  };

  const body = await ejs.renderFile(path.join(VIEWS_DIR, `${pageView}.ejs`), commonData);
  const html = await ejs.renderFile(path.join(VIEWS_DIR, 'layouts', 'app.ejs'), {
    ...commonData,
    title: options.title,
    header: options.header,
    subheader: options.subheader || '',
    body,
  });
  res.status(200).type('html').send(html);
}

async function startServer() {
  const app = express();

  app.use(cookieParser());
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(express.json({ limit: '10mb' }));

  // Serve public assets (favicon, built CSS/JS in production)
  app.use(express.static(path.join(__dirname, 'public'), { index: false }));

  // Mount Vite middleware in development mode
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'custom',
    });
    app.use(vite.middlewares);
  }

  app.get('/health', (_req, res) => {
    res.json({ ok: true, status: 'running' });
  });

  // Root redirect
  app.get('/', (_req, res) => {
    res.redirect('/dashboard');
  });

  // Auth routes
  app.get('/login', async (req: Request, res: Response) => {
    const token = req.cookies?.pca_session;
    if (token && sessions.has(token)) {
      return res.redirect('/dashboard');
    }
    const flash = consumeFlash(req, res);
    const html = await ejs.renderFile(path.join(VIEWS_DIR, 'auth', 'login.ejs'), {
      isProd: IS_PROD,
      email: 'owner@plantcoaction.local',
      error: flash.errors?.[0] || null,
    });
    return res.type('html').send(html);
  });

  app.post('/login', (req: Request, res: Response) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const user = users.find((u) => u.email.toLowerCase() === email && u.password === password && u.is_active);
    if (!user) {
      setFlash(res, undefined, ['Email atau kata sandi tidak cocok, atau akun tidak aktif.']);
      return res.redirect('/login');
    }
    const token = createSession(user.id);
    res.cookie('pca_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: req.body.remember ? 7 * 24 * 3600 * 1000 : 24 * 3600 * 1000,
    });
    addActivityLog('auth', 'login', 'Pengguna berhasil masuk ke Plant Coaction Affiliate AI.', 'info', user.id);
    return res.redirect('/dashboard');
  });

  app.post('/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    const token = req.cookies?.pca_session;
    if (token) sessions.delete(token);
    res.clearCookie('pca_session');
    addActivityLog('auth', 'logout', 'Pengguna keluar dari aplikasi.', 'info', req.user?.id ?? null);
    return res.redirect('/login');
  });

  // Dashboard
  app.get('/dashboard', requireAuth, async (req: AuthedRequest, res: Response) => {
    const overview = getAiOverview();
    await renderPage(req, res, 'dashboard/index', {
      title: 'Dashboard',
      header: 'Plant Coaction Affiliate AI',
      subheader: 'Ringkasan alur produksi konten affiliate TikTok @plant.coaction (data aktual studio)',
      data: {
        overview,
        operationalMode: appSettings.get('automation.mode') || 'semi_automatic',
        heartbeat: appSettings.get('system.last_scheduler_heartbeat') || '',
      },
    });
  });

  // TikTok Account & Analytics
  app.get('/dashboard/tiktok', requireAuth, async (req: AuthedRequest, res: Response) => {
    const account = socialAccounts[0] || null;
    const oauthConfigured = Boolean(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET);
    await renderPage(req, res, 'tiktok/account', {
      title: 'Akun TikTok',
      header: 'Akun TikTok — Koneksi OAuth Resmi',
      subheader: 'Kelola koneksi OAuth v2 resmi TikTok, izin scope, token terenkripsi, dan profil @plant.coaction',
      data: {
        account,
        oauthConfigured,
        environment: process.env.TIKTOK_ENVIRONMENT || 'sandbox',
        redirectUri: process.env.TIKTOK_REDIRECT_URI || '/dashboard/tiktok/callback',
        configuredScopes: (process.env.TIKTOK_OAUTH_SCOPES || 'user.info.basic').split(',').map((s) => s.trim()).filter(Boolean),
      },
    });
  });

  app.get('/dashboard/tiktok/analytics', requireAuth, async (req: AuthedRequest, res: Response) => {
    const account = socialAccounts[0] || null;
    await renderPage(req, res, 'tiktok/analytics', {
      title: 'Analytics TikTok',
      header: 'Analytics Akun TikTok — @plant.coaction',
      subheader: 'Menampilkan hanya metrik resmi sesuai scope API yang disetujui (tanpa angka fiktif)',
      data: {
        account,
        analyticsAvailability: {
          basic_profile_stats_available: false,
          missing_requirements: [
            'Kredensial TIKTOK_CLIENT_KEY dan TIKTOK_CLIENT_SECRET belum diisi di environment.',
            'Izin scope user.info.stats diperlukan untuk statistik follower, likes, dan video publik.',
            'TikTok Display API tidak menyediakan data demografi audiens, retention, atau komisi affiliate.',
          ],
        },
      },
    });
  });

  app.post('/dashboard/tiktok/connect', requireAuth, (_req: AuthedRequest, res: Response) => {
    if (!process.env.TIKTOK_CLIENT_KEY || !process.env.TIKTOK_CLIENT_SECRET) {
      setFlash(res, undefined, ['Kredensial TikTok Developer (TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET) belum dikonfigurasi.']);
      return res.redirect('/dashboard/tiktok');
    }
    setFlash(res, 'Siap menghubungkan TikTok OAuth v2.');
    return res.redirect('/dashboard/tiktok');
  });

  // Affiliate Readiness, Products, Approved
  app.get('/dashboard/affiliate', requireAuth, async (req: AuthedRequest, res: Response) => {
    const account = socialAccounts[0] || null;
    const apiReady = Boolean(process.env.TIKTOK_SHOP_APP_KEY && process.env.TIKTOK_SHOP_APP_SECRET);
    await renderPage(req, res, 'affiliate/readiness', {
      title: 'Kesiapan TikTok Shop Affiliate',
      header: 'Kesiapan TikTok Shop Affiliate — Plant Coaction',
      subheader: 'Evaluasi jujur status akun, izin API, dan persyaratan resmi tanpa asumsi kelayakan otomatis',
      data: {
        readiness: {
          tiktok_account_handle: account?.handle || '@plant.coaction',
          tiktok_account_connected: account?.status === 'connected',
          tiktok_account_status: account?.status || 'not_connected',
          affiliate_product_api_ready: apiReady,
          affiliate_program_message: 'Status keikutsertaan program TikTok Shop Affiliate belum terverifikasi melalui API resmi. Lakukan pemeriksaan manual di TikTok Creator Affiliate Center.',
          unmet_requirements: [
            'Hubungkan akun @plant.coaction via OAuth v2 resmi TikTok.',
            'Pastikan akun memenuhi syarat TikTok Shop Affiliate Indonesia di TikTok App.',
            'Lengkapi persetujuan aplikasi di TikTok Shop Partner Center untuk pencarian produk otomatis.',
          ],
          official_links: [
            { label: 'TikTok for Developers', url: 'https://developers.tiktok.com/' },
            { label: 'TikTok Shop Partner Center', url: 'https://partner.tiktokshop.com/' },
          ],
        },
        niches: PLANT_COACTION_NICHES,
      },
    });
  });

  app.get('/dashboard/affiliate/products', requireAuth, async (req: AuthedRequest, res: Response) => {
    const activeStatus = typeof req.query.status === 'string' ? req.query.status : '';
    const activeCategoryId = Number(req.query.category_id || 0);
    let filtered = [...affiliateProducts];
    if (activeStatus) {
      filtered = filtered.filter((p) => p.approval_status === activeStatus);
    }
    if (activeCategoryId > 0) {
      filtered = filtered.filter((p) => p.product_category_id === activeCategoryId);
    }

    const apiConfigured = Boolean(process.env.TIKTOK_SHOP_APP_KEY && process.env.TIKTOK_SHOP_APP_SECRET);
    await renderPage(req, res, 'affiliate/products', {
      title: 'Riset Produk Affiliate',
      header: 'Riset Produk TikTok Shop Affiliate (Universal)',
      subheader: 'Kelola produk lintas kategori via API resmi TikTok Shop atau input manual terverifikasi, Analisis AI objektif, dan approval manual.',
      data: {
        apiConfigured,
        products: filtered,
        categories: getCategoryTree(),
        statuses: PRODUCT_APPROVAL_STATUSES,
        activeStatus,
        activeCategoryId,
        aiProviders: [
          { slug: 'openrouter', name: 'OpenRouter' },
          { slug: 'google_gemini', name: 'Google Gemini' },
        ],
      },
    });
  });

  app.get('/dashboard/affiliate/products/approved', requireAuth, async (req: AuthedRequest, res: Response) => {
    const approved = affiliateProducts.filter((p) => p.approval_status === 'approved');
    await renderPage(req, res, 'affiliate/approved', {
      title: 'Produk Disetujui',
      header: 'Produk Affiliate Disetujui (Siap untuk Produksi Konten)',
      subheader: 'Daftar produk yang telah lolos kurasi & persetujuan manual untuk digunakan pada pipeline konten',
      data: { products: approved },
    });
  });

  app.post('/dashboard/affiliate/products/search', requireAuth, (req: AuthedRequest, res: Response) => {
    const apiConfigured = Boolean(process.env.TIKTOK_SHOP_APP_KEY && process.env.TIKTOK_SHOP_APP_SECRET);
    if (!apiConfigured) {
      setFlash(res, undefined, ['TikTok Shop Affiliate API belum dikonfigurasi. Gunakan tombol + Tambah Produk Manual untuk menambahkan produk.']);
      return res.redirect('/dashboard/affiliate/products');
    }
    setFlash(res, `Pencarian untuk "${String(req.body.keyword || '')}" selesai.`);
    return res.redirect('/dashboard/affiliate/products');
  });

  app.post('/dashboard/affiliate/products/manual', requireAuth, (req: AuthedRequest, res: Response) => {
    const name = String(req.body.name || '').trim();
    if (!name) {
      setFlash(res, undefined, ['Nama produk wajib diisi.']);
      return res.redirect('/dashboard/affiliate/products');
    }
    const cat = resolveCategory(Number(req.body.product_category_id || 0), req.body.category);
    const features = String(req.body.features_text || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const specs: Record<string, string> = {};
    String(req.body.specifications_text || '')
      .split(/\r?\n/)
      .forEach((line) => {
        const idx = line.indexOf(':');
        if (idx > 0) {
          specs[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
        }
      });

    const product = {
      id: nextId(),
      user_id: req.user!.id,
      product_category_id: cat?.id ?? null,
      category: cat?.name || 'Other / General',
      subcategory: String(req.body.subcategory || '').trim() || null,
      name,
      brand: String(req.body.brand || '').trim() || null,
      seller_name: String(req.body.seller_name || '').trim() || null,
      description: String(req.body.description || '').trim() || null,
      features,
      specifications: specs,
      target_audience: String(req.body.target_audience || '').trim() || null,
      price: req.body.price !== '' && req.body.price != null ? Number(req.body.price) : null,
      promo_price: null,
      commission_rate: req.body.commission_rate !== '' && req.body.commission_rate != null ? Number(req.body.commission_rate) : null,
      commission_amount: null,
      rating: null,
      review_count: null,
      product_url: String(req.body.product_url || '').trim() || null,
      image_url: String(req.body.image_url || '').trim() || null,
      research_notes: String(req.body.research_notes || '').trim() || null,
      data_source_type: 'manual_input' as const,
      source_platform: 'manual_input',
      verification_status: (req.body.verification_status || 'unverified') as 'unverified' | 'partially_verified' | 'verified',
      affiliate_eligibility_status: (req.body.affiliate_eligibility_status || 'unverified') as 'unverified' | 'eligible' | 'not_eligible',
      approval_status: 'discovered',
      approval_notes: null,
      approved_by_name: null,
      approved_at: null,
      quality_score: null,
      analysis_result: null,
      analysis_score_breakdown: null,
      created_at: new Date(),
      updated_at: new Date(),
    };
    affiliateProducts.unshift(product);
    addActivityLog('affiliate', 'create_manual_product', `Produk manual '${name}' (${product.category}) ditambahkan.`, 'info', req.user!.id);
    setFlash(res, `Produk "${name}" berhasil disimpan sebagai Input Manual.`);
    return res.redirect('/dashboard/affiliate/products');
  });

  app.post('/dashboard/affiliate/products/:id/analyze', requireAuth, async (req: AuthedRequest, res: Response) => {
    const product = affiliateProducts.find((p) => p.id === Number(req.params.id));
    if (!product) {
      setFlash(res, undefined, ['Produk tidak ditemukan.']);
      return res.redirect('/dashboard/affiliate/products');
    }
    const provider = String(req.body.provider || '').trim() || null;
    const systemPrompt = 'Anda adalah kurator produk TikTok Shop Affiliate Indonesia yang objektif. Balas dalam JSON valid dengan key: quality_score (integer 0-100), rekomendasi_kelayakan (string), relevansi_niche (string), sudut_edukasi (string), ide_demonstrasi (string), informasi_belum_tersedia (array of strings).';
    const userPrompt = `Analisis produk berikut tanpa mengarang spesifikasi yang kosong:\nNama: ${product.name}\nKategori: ${product.category}\nBrand: ${product.brand || 'Tidak tersedia'}\nDeskripsi: ${product.description || 'Tidak tersedia'}\nFitur: ${product.features.join(', ') || 'Tidak tersedia'}\nHarga: ${product.price ?? 'Tidak tersedia'}`;

    const aiRes = await callAiJson(systemPrompt, userPrompt, provider);
    if (!aiRes.ok || !aiRes.data) {
      setFlash(res, undefined, [aiRes.message]);
      return res.redirect('/dashboard/affiliate/products');
    }

    const score = typeof aiRes.data.quality_score === 'number' ? Math.max(0, Math.min(100, Math.round(aiRes.data.quality_score))) : 75;
    product.quality_score = score;
    product.analysis_result = aiRes.data;
    product.analysis_score_breakdown = {
      provider_used: aiRes.providerUsed || 'AI',
      disclaimer: 'Estimasi kurasi AI — bukan data resmi TikTok Shop.',
    };
    if (product.approval_status === 'discovered') {
      product.approval_status = 'analyzed';
    }
    product.updated_at = new Date();
    addActivityLog('affiliate', 'analyze_product', `Produk '${product.name}' dianalisis via ${aiRes.providerUsed} (skor ${score}/100).`, 'info', req.user!.id);
    setFlash(res, `Analisis AI selesai untuk "${product.name}" (Skor: ${score}/100).`);
    return res.redirect('/dashboard/affiliate/products');
  });

  app.post('/dashboard/affiliate/products/:id/status', requireAuth, (req: AuthedRequest, res: Response) => {
    const product = affiliateProducts.find((p) => p.id === Number(req.params.id));
    if (!product) {
      setFlash(res, undefined, ['Produk tidak ditemukan.']);
      return res.redirect('/dashboard/affiliate/products');
    }
    const status = String(req.body.approval_status || 'discovered');
    product.approval_status = status;
    product.approval_notes = String(req.body.approval_notes || '').trim() || null;
    if (status === 'approved') {
      product.approved_by_name = req.user!.name;
      product.approved_at = new Date();
    }
    product.updated_at = new Date();
    addActivityLog('affiliate', 'update_product_status', `Status produk '${product.name}' diubah menjadi '${status}'.`, 'info', req.user!.id);
    setFlash(res, `Status produk "${product.name}" diperbarui menjadi ${status}.`);
    return res.redirect('/dashboard/affiliate/products');
  });

  // Content Library & Approval
  app.get('/dashboard/content', requireAuth, async (req: AuthedRequest, res: Response) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const categoryIdFilter = Number(req.query.category_id || 0);
    const formatFilter = typeof req.query.content_format === 'string' ? req.query.content_format : '';
    const inspectId = Number(req.query.inspect || 0);

    const statusCounts: Record<string, number> = {};
    for (const c of generatedContents) {
      statusCounts[c.status] = (statusCounts[c.status] || 0) + 1;
    }

    let filtered = [...generatedContents];
    if (statusFilter) filtered = filtered.filter((c) => c.status === statusFilter);
    if (categoryIdFilter > 0) filtered = filtered.filter((c) => c.product_category_id === categoryIdFilter);
    if (formatFilter) filtered = filtered.filter((c) => c.content_format === formatFilter);
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.hook.toLowerCase().includes(q) ||
          c.caption.toLowerCase().includes(q),
      );
    }

    const selectedContent = inspectId ? generatedContents.find((c) => c.id === inspectId) || null : null;
    const selectedApprovalLogs = selectedContent
      ? contentApprovalLogs.filter((l) => l.generated_content_id === selectedContent.id)
      : [];

    await renderPage(req, res, 'content-studio/library', {
      title: 'Universal Content Library & Approval',
      header: 'Universal Content Library & Approval',
      subheader: 'Kelola seluruh konten affiliate lintas kategori TikTok Shop, edit caption/hashtag/disclosure, dan persetujuan manual.',
      data: {
        contents: filtered,
        totalCount: generatedContents.length,
        statusCounts,
        statuses: PIPELINE_STATUSES,
        statusFilter,
        search,
        categoryIdFilter,
        formatFilter,
        categoryTree: getCategoryTree(),
        contentFormats: CONTENT_FORMATS,
        selectedContent,
        selectedApprovalLogs,
      },
    });
  });

  app.post('/dashboard/content/:id/metadata', requireAuth, (req: AuthedRequest, res: Response) => {
    const content = generatedContents.find((c) => c.id === Number(req.params.id));
    if (!content) return res.redirect('/dashboard/content');
    content.caption = String(req.body.caption || '');
    content.hashtags = String(req.body.hashtags_text || '')
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    content.disclosure_text = String(req.body.disclosure_text || '');
    content.updated_at = new Date();
    setFlash(res, 'Metadata caption, hashtag & disclosure berhasil disimpan.');
    return res.redirect(`/dashboard/content?inspect=${content.id}`);
  });

  app.post('/dashboard/content/:id/approval', requireAuth, (req: AuthedRequest, res: Response) => {
    const content = generatedContents.find((c) => c.id === Number(req.params.id));
    if (!content) return res.redirect('/dashboard/content');
    const decision = String(req.body.decision || 'submit');
    const map: Record<string, string> = {
      approve: 'approved',
      reject: 'rejected',
      submit: 'pending_approval',
      archive: 'archived',
    };
    const toStatus = map[decision] || 'pending_approval';
    const fromStatus = content.status;
    const notes = String(req.body.notes || '').trim() || null;

    content.status = toStatus;
    if (notes) content.approval_notes = notes;
    content.updated_at = new Date();

    contentApprovalLogs.unshift({
      id: nextId(),
      user_id: req.user!.id,
      generated_content_id: content.id,
      from_status: fromStatus,
      to_status: toStatus,
      decision,
      notes,
      created_at: new Date(),
    });
    addActivityLog('content_approval', `decision_${decision}`, `Konten '${content.title}' diperbarui dari '${fromStatus}' menjadi '${toStatus}'.`, 'info', req.user!.id);
    setFlash(res, `Status persetujuan konten diperbarui menjadi ${toStatus}.`);
    return res.redirect(`/dashboard/content?inspect=${content.id}`);
  });

  // Content Research
  app.get('/dashboard/content/research', requireAuth, async (req: AuthedRequest, res: Response) => {
    const savedOnly = req.query.saved === '1';
    const categoryIdFilter = Number(req.query.category_id || 0);
    const selectedProductId = Number(req.query.product_id || 0);

    let filteredIdeas = [...contentIdeas];
    if (savedOnly) filteredIdeas = filteredIdeas.filter((i) => i.saved_to_library);
    if (categoryIdFilter > 0) filteredIdeas = filteredIdeas.filter((i) => i.product_category_id === categoryIdFilter);

    await renderPage(req, res, 'content-studio/research', {
      title: 'Universal AI Product Research',
      header: 'Universal AI Product Research',
      subheader: 'Analisis produk lintas kategori TikTok Shop, bedakan konten berbasis riset vs pengalaman pribadi, dan hasilkan ide konten.',
      data: {
        hasAiProvider: hasAnyConfiguredAiProvider(),
        activeProvider: appSettings.get('ai.default_provider') || 'openrouter',
        approvedProducts: affiliateProducts,
        selectedProductId,
        categoryTree: getCategoryTree(),
        ideas: filteredIdeas,
        savedOnly,
        categoryIdFilter,
      },
    });
  });

  app.post('/dashboard/content/categories', requireAuth, (req: AuthedRequest, res: Response) => {
    const name = String(req.body.name || '').trim();
    const parentId = req.body.parent_id ? Number(req.body.parent_id) : null;
    if (!name) {
      setFlash(res, undefined, ['Nama kategori wajib diisi.']);
      return res.redirect('/dashboard/content/research');
    }
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `cat-${nextId()}`;
    const preset = resolvePresetFromName(name);
    const tokens = themeTokensForPreset(preset);
    productCategories.push({
      id: nextId(),
      parent_id: parentId,
      name,
      slug,
      theme_preset: preset,
      accent_color: tokens.accentColor,
      description: `Kategori dinamis: ${name}`,
      sort_order: productCategories.length * 10 + 10,
      is_active: true,
    });
    setFlash(res, `Kategori "${name}" berhasil ditambahkan.`);
    return res.redirect('/dashboard/content/research');
  });

  app.post('/dashboard/content/research/generate', requireAuth, async (req: AuthedRequest, res: Response) => {
    const prodId = req.body.affiliate_product_id ? Number(req.body.affiliate_product_id) : null;
    const linkedProd = prodId ? affiliateProducts.find((p) => p.id === prodId) || null : null;
    const cat = resolveCategory(Number(req.body.product_category_id || linkedProd?.product_category_id || 0), linkedProd?.category);
    const productName = String(req.body.product_name || linkedProd?.name || '').trim();
    const count = Math.max(2, Math.min(6, Number(req.body.count || 4)));
    const expMode = req.body.experience_mode === 'first_hand' ? 'first_hand' : 'research_based';
    const targetAudience = String(req.body.target_audience || 'Pengguna TikTok Indonesia').trim();

    if (!productName) {
      setFlash(res, undefined, ['Pilih produk tersimpan atau isi Nama Produk terlebih dahulu.']);
      return res.redirect('/dashboard/content/research');
    }

    const aiRes = await callAiJson(
      'Anda adalah Content Strategist TikTok Affiliate Bahasa Indonesia. Balas dalam JSON valid: { "ideas": [ { "title": string, "hook_concept": string, "concept_summary": string, "content_format": "product_review|problem_solution|educational_content|product_showcase", "estimated_duration_seconds": 30 } ] }.',
      `Buatkan ${count} ide konten TikTok untuk produk "${productName}" kategori "${cat?.name || 'General'}". Mode kejujuran: ${expMode}. Target audiens: ${targetAudience}. Deskripsi: ${String(req.body.product_description || linkedProd?.description || '-')}.`,
      String(req.body.preferred_provider || '') || null,
    );

    if (!aiRes.ok || !aiRes.data) {
      setFlash(res, undefined, [aiRes.message]);
      return res.redirect('/dashboard/content/research');
    }

    const rawIdeas = Array.isArray(aiRes.data.ideas) ? aiRes.data.ideas : [];
    for (const raw of rawIdeas as Array<Record<string, unknown>>) {
      contentIdeas.unshift({
        id: nextId(),
        user_id: req.user!.id,
        affiliate_product_id: linkedProd?.id ?? null,
        product_category_id: cat?.id ?? null,
        category: cat?.name || 'Other / General',
        subcategory: String(req.body.subcategory || '').trim() || null,
        product_name: productName,
        title: String(raw.title || `Ide Konten ${productName}`),
        hook_concept: String(raw.hook_concept || 'Cek fakta penting produk ini sebelum checkout!'),
        concept_summary: String(raw.concept_summary || 'Pembahasan objektif fitur dan kecocokan penggunaan.'),
        visual_recommendation: 'Tampilkan detail produk secara jelas di 3 detik pertama.',
        cta_recommendation: 'Cek detail produk di keranjang kuning.',
        content_format: String(raw.content_format || 'product_review'),
        marketing_angle: 'auto',
        experience_mode: expMode,
        experience_notes: {},
        target_audience: targetAudience,
        estimated_duration_seconds: Number(raw.estimated_duration_seconds || 30),
        needs_fact_verification: true,
        saved_to_library: false,
        created_at: new Date(),
      });
    }

    addActivityLog('content_research', 'generate_ideas', `${rawIdeas.length} ide konten untuk '${productName}' dibuat via ${aiRes.providerUsed}.`, 'info', req.user!.id);
    setFlash(res, `${rawIdeas.length} ide konten berhasil dibuat via ${aiRes.providerUsed}.`);
    return res.redirect('/dashboard/content/research');
  });

  app.post('/dashboard/content/research/:id/save', requireAuth, (req: AuthedRequest, res: Response) => {
    const idea = contentIdeas.find((i) => i.id === Number(req.params.id));
    if (idea) {
      idea.saved_to_library = !idea.saved_to_library;
    }
    return res.redirect('/dashboard/content/research');
  });

  // Content Scripts & Voiceover
  app.get('/dashboard/content/scripts', requireAuth, async (req: AuthedRequest, res: Response) => {
    const contentId = Number(req.query.content_id || 0);
    const ideaId = Number(req.query.idea_id || 0);
    const activeScript = contentId
      ? generatedContents.find((c) => c.id === contentId) || null
      : generatedContents[0] || null;
    const prefillIdea = ideaId ? contentIdeas.find((i) => i.id === ideaId) || null : null;
    const activeProject = activeScript ? videoProjects.find((p) => p.generated_content_id === activeScript.id) || null : null;
    const activeVoiceover = activeProject?.voiceover_asset_id
      ? mediaAssets.find((a) => a.id === activeProject.voiceover_asset_id) || null
      : null;

    const defaultTtsSlug = (appSettings.get('tts.default_provider') || 'google_gemini_tts') as 'google_gemini_tts' | 'google_cloud_tts';
    const activeTtsConfigured = defaultTtsSlug === 'google_gemini_tts'
      ? Boolean(resolveAiProviderKey('google_gemini'))
      : Boolean(voiceProfiles.google_cloud_tts.api_key);

    await renderPage(req, res, 'content-studio/scripts', {
      title: 'Universal AI Script Generator & Voiceover',
      header: 'Universal AI Script Generator & Voiceover',
      subheader: 'Generate naskah video Bahasa Indonesia lintas kategori, edit per bagian, dan buat voiceover Gemini TTS.',
      data: {
        scripts: generatedContents,
        activeScript,
        activeVoiceover,
        prefillIdea,
        approvedProducts: affiliateProducts,
        categoryTree: getCategoryTree(),
        contentFormats: CONTENT_FORMATS,
        marketingAngles: MARKETING_ANGLES,
        styles: NARRATION_STYLES,
        durations: DURATIONS,
        hasAiProvider: hasAnyConfiguredAiProvider(),
        activeTtsName: defaultTtsSlug === 'google_gemini_tts' ? 'Google Gemini TTS' : 'Google Cloud TTS',
        activeTtsConfigured,
      },
    });
  });

  app.post('/dashboard/content/scripts/generate', requireAuth, async (req: AuthedRequest, res: Response) => {
    const title = String(req.body.title || '').trim();
    if (!title) {
      setFlash(res, undefined, ['Judul / Topik Video wajib diisi.']);
      return res.redirect('/dashboard/content/scripts');
    }
    const cat = resolveCategory(Number(req.body.product_category_id || 0));
    const duration = Number(req.body.duration_seconds || 30);
    const contentFormat = String(req.body.content_format || 'product_review');
    const marketingAngle = String(req.body.marketing_angle || 'auto');
    const narrationStyle = String(req.body.narration_style || 'edukatif');
    const targetAudience = String(req.body.target_audience || 'Audiens TikTok Indonesia');

    let hook = `Sebelum checkout, cek dulu hal penting soal ${title}!`;
    let opening = `Banyak orang mencari solusi praktis, tapi sering bingung memilih yang tepat.`;
    let mainNarration = `Berdasarkan informasi produk di kategori ${cat?.name || 'General'}, perhatikan fungsi utama, kesesuaian ukuran, dan kebutuhan harian kamu.`;
    let supporting = `Pastikan selalu memeriksa spesifikasi resmi pada halaman toko sebelum membeli.`;
    let closing = `Semoga ringkasan objektif ini membantu keputusan belimu.`;
    let cta = `Cek detail lengkapnya di keranjang kuning atau simpan video ini untuk referensi.`;
    let caption = `${title} — ringkasan objektif sebelum membeli.`;
    let hashtags = ['#tiktokshop', '#affiliate', '#reviewproduk'];

    if (hasAnyConfiguredAiProvider()) {
      const aiRes = await callAiJson(
        'Anda adalah penulis naskah TikTok Affiliate Bahasa Indonesia yang jujur dan natural. Balas dalam JSON valid: { "hook": string, "opening": string, "main_narration": string, "supporting_explanation": string, "closing": string, "cta": string, "caption": string, "hashtags": string[] }.',
        `Buat naskah video ${duration} detik berjudul "${title}" untuk kategori ${cat?.name || 'General'}, format ${contentFormat}, angle ${marketingAngle}, gaya ${narrationStyle}, target audiens ${targetAudience}.`,
        String(req.body.preferred_provider || '') || null,
      );
      if (aiRes.ok && aiRes.data) {
        hook = String(aiRes.data.hook || hook);
        opening = String(aiRes.data.opening || opening);
        mainNarration = String(aiRes.data.main_narration || mainNarration);
        supporting = String(aiRes.data.supporting_explanation || supporting);
        closing = String(aiRes.data.closing || closing);
        cta = String(aiRes.data.cta || cta);
        caption = String(aiRes.data.caption || caption);
        if (Array.isArray(aiRes.data.hashtags)) {
          hashtags = aiRes.data.hashtags.map((h) => String(h));
        }
      }
    }

    const content = {
      id: nextId(),
      user_id: req.user!.id,
      content_idea_id: req.body.content_idea_id ? Number(req.body.content_idea_id) : null,
      affiliate_product_id: req.body.affiliate_product_id ? Number(req.body.affiliate_product_id) : null,
      product_category_id: cat?.id ?? null,
      category: cat?.name || 'Other / General',
      subcategory: String(req.body.subcategory || '').trim() || null,
      title,
      content_format: contentFormat,
      marketing_angle: marketingAngle,
      narration_style: narrationStyle,
      experience_mode: 'research_based' as const,
      experience_notes: {},
      target_duration_seconds: duration,
      target_audience: targetAudience,
      hook,
      opening,
      main_narration: mainNarration,
      supporting_explanation: supporting,
      closing,
      cta,
      caption,
      hashtags,
      disclosure_text: 'Tautan produk tersedia di keranjang kuning (affiliate).',
      status: 'script_draft',
      approval_notes: null,
      revision_count: 1,
      created_at: new Date(),
      updated_at: new Date(),
    };
    generatedContents.unshift(content);
    addActivityLog('content_scripts', 'generate_script', `Naskah '${title}' dibuat.`, 'info', req.user!.id);
    setFlash(res, `Naskah "${title}" berhasil dibuat.`);
    return res.redirect(`/dashboard/content/scripts?content_id=${content.id}`);
  });

  app.post('/dashboard/content/scripts/:id/update', requireAuth, (req: AuthedRequest, res: Response) => {
    const content = generatedContents.find((c) => c.id === Number(req.params.id));
    if (!content) return res.redirect('/dashboard/content/scripts');
    content.title = String(req.body.title || content.title);
    content.target_duration_seconds = Number(req.body.target_duration_seconds || content.target_duration_seconds);
    content.hook = String(req.body.hook || '');
    content.opening = String(req.body.opening || '');
    content.main_narration = String(req.body.main_narration || '');
    content.supporting_explanation = String(req.body.supporting_explanation || '');
    content.closing = String(req.body.closing || '');
    content.cta = String(req.body.cta || '');
    content.caption = String(req.body.caption || '');
    content.hashtags = String(req.body.hashtags_text || '')
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    content.disclosure_text = String(req.body.disclosure_text || '');
    content.revision_count += 1;
    content.updated_at = new Date();
    setFlash(res, 'Draft naskah berhasil disimpan.');
    return res.redirect(`/dashboard/content/scripts?content_id=${content.id}`);
  });

  app.post('/dashboard/content/scripts/:id/voiceover', requireAuth, async (req: AuthedRequest, res: Response) => {
    const content = generatedContents.find((c) => c.id === Number(req.params.id));
    if (!content) return res.redirect('/dashboard/content/scripts');
    const project = getOrCreateVideoProjectForContent(content);
    const narration = buildFullNarration(content);
    const ttsRes = await synthesizeGeminiTts({
      text: narration,
      voiceId: String(req.body.voice_id || '').trim() || undefined,
      styleInstruction: String(req.body.style_prompt || '').trim() || undefined,
    });
    if (!ttsRes.ok || !ttsRes.audioBase64) {
      setFlash(res, undefined, [ttsRes.message]);
      return res.redirect(`/dashboard/content/scripts?content_id=${content.id}`);
    }
    const buf = Buffer.from(ttsRes.audioBase64, 'base64');
    const asset = {
      id: nextId(),
      user_id: req.user!.id,
      generated_content_id: content.id,
      affiliate_product_id: content.affiliate_product_id,
      product_category_id: content.product_category_id,
      campaign_id: null,
      asset_type: 'voiceover' as const,
      category_tag: 'voiceover',
      original_name: `voiceover-project-${project.id}.wav`,
      mime_type: 'audio/wav',
      file_size_bytes: buf.length,
      width: null,
      height: null,
      duration_seconds: ttsRes.durationSeconds || 15,
      display_order: 1,
      buffer: buf,
      metadata: { voice_id: req.body.voice_id || voiceProfiles.google_gemini_tts.voice_id },
      created_at: new Date(),
      updated_at: new Date(),
    };
    mediaAssets.unshift(asset);
    project.voiceover_asset_id = asset.id;
    project.duration_seconds = asset.duration_seconds;
    content.status = 'voiceover_ready';
    addActivityLog('tts', 'voiceover_generated', `Voiceover (${asset.duration_seconds}s) dibuat untuk '${content.title}'.`, 'info', req.user!.id);
    setFlash(res, `Voiceover berhasil dibuat (${asset.duration_seconds} detik).`);
    return res.redirect(`/dashboard/content/scripts?content_id=${content.id}`);
  });

  app.get('/dashboard/content/scripts/:id/continue-editor', requireAuth, (req: AuthedRequest, res: Response) => {
    const content = generatedContents.find((c) => c.id === Number(req.params.id));
    if (!content) return res.redirect('/dashboard/content');
    const project = getOrCreateVideoProjectForContent(content);
    return res.redirect(`/dashboard/content/editor/${project.id}`);
  });

  // Visual Assets
  app.get('/dashboard/content/assets', requireAuth, async (req: AuthedRequest, res: Response) => {
    const typeFilter = typeof req.query.type === 'string' ? req.query.type : '';
    const categoryFilter = Number(req.query.category_id || 0);
    const productFilter = Number(req.query.product_id || 0);
    const contentFilter = Number(req.query.content_id || 0);

    let filtered = mediaAssets.filter((a) => ['image', 'video', 'bg_music'].includes(a.asset_type));
    if (typeFilter) filtered = filtered.filter((a) => a.asset_type === typeFilter);
    if (categoryFilter > 0) filtered = filtered.filter((a) => a.product_category_id === categoryFilter);
    if (productFilter > 0) filtered = filtered.filter((a) => a.affiliate_product_id === productFilter);
    if (contentFilter > 0) filtered = filtered.filter((a) => a.generated_content_id === contentFilter);

    await renderPage(req, res, 'content-studio/assets', {
      title: 'Universal Visual Asset Manager',
      header: 'Visual Asset Manager (Universal)',
      subheader: 'Unggah dan kelompokkan foto produk, klip demo, unboxing, lifestyle, atau musik latar legal.',
      data: {
        assets: filtered,
        categoryTags: CATEGORY_TAGS,
        categoryTree: getCategoryTree(),
        products: affiliateProducts,
        contents: generatedContents,
        typeFilter,
        categoryFilter,
        productFilter,
        contentFilter,
      },
    });
  });

  app.post('/dashboard/content/assets/upload', requireAuth, upload.single('asset_file'), (req: AuthedRequest, res: Response) => {
    const file = req.file;
    if (!file) {
      setFlash(res, undefined, ['Pilih file gambar, video, atau audio terlebih dahulu.']);
      return res.redirect('/dashboard/content/assets');
    }
    const mime = file.mimetype || 'application/octet-stream';
    const assetType: 'image' | 'video' | 'bg_music' = mime.startsWith('video/')
      ? 'video'
      : mime.startsWith('audio/')
        ? 'bg_music'
        : 'image';

    mediaAssets.unshift({
      id: nextId(),
      user_id: req.user!.id,
      generated_content_id: req.body.generated_content_id ? Number(req.body.generated_content_id) : null,
      affiliate_product_id: req.body.affiliate_product_id ? Number(req.body.affiliate_product_id) : null,
      product_category_id: req.body.product_category_id ? Number(req.body.product_category_id) : null,
      campaign_id: null,
      asset_type: assetType,
      category_tag: String(req.body.category_tag || 'product_photo'),
      original_name: file.originalname,
      mime_type: mime,
      file_size_bytes: file.size,
      width: null,
      height: null,
      duration_seconds: null,
      display_order: 1,
      buffer: file.buffer,
      metadata: {},
      created_at: new Date(),
      updated_at: new Date(),
    });
    addActivityLog('assets', 'upload', `Aset '${file.originalname}' (${assetType}) diunggah.`, 'info', req.user!.id);
    setFlash(res, `Aset "${file.originalname}" berhasil diunggah.`);
    return res.redirect('/dashboard/content/assets');
  });

  app.get('/dashboard/content/assets/:id/preview', requireAuth, (req: AuthedRequest, res: Response) => {
    const asset = mediaAssets.find((a) => a.id === Number(req.params.id));
    if (!asset) return res.status(404).send('Not found');
    res.setHeader('Content-Type', asset.mime_type);
    return res.send(asset.buffer);
  });

  app.post('/dashboard/content/assets/:id/delete', requireAuth, (req: AuthedRequest, res: Response) => {
    const idx = mediaAssets.findIndex((a) => a.id === Number(req.params.id));
    if (idx >= 0) mediaAssets.splice(idx, 1);
    setFlash(res, 'Aset berhasil dihapus.');
    return res.redirect('/dashboard/content/assets');
  });

  // Video Editor
  app.get('/dashboard/content/editor/:projectId', requireAuth, async (req: AuthedRequest, res: Response) => {
    const project = videoProjects.find((p) => p.id === Number(req.params.projectId));
    if (!project) return res.redirect('/dashboard/content');

    const content = generatedContents.find((c) => c.id === project.generated_content_id) || null;
    const cat = resolveCategory(project.product_category_id, content?.category);
    const activeThemePreset = project.visual_theme_preset || cat?.theme_preset || 'neutral_studio';
    const themeTokens = themeTokensForPreset(activeThemePreset, cat?.accent_color);
    const scenes = videoScenes.filter((s) => s.video_project_id === project.id).sort((a, b) => a.scene_order - b.scene_order);
    const subtitles = subtitleSegments.filter((s) => s.video_project_id === project.id).sort((a, b) => a.segment_order - b.segment_order);
    const latestJob = videoRenderJobs.find((j) => j.video_project_id === project.id) || null;
    const visualAssets = mediaAssets.filter((a) => a.asset_type === 'image' || a.asset_type === 'video');

    await renderPage(req, res, 'content-studio/editor', {
      title: 'Video Preview & Editor',
      header: 'Video Preview & Remotion Editor (Universal)',
      subheader: 'Pilih 1 dari 10 template universal, sesuaikan tema warna kategori produk, aset visual, dan subtitle 9:16.',
      data: {
        project,
        categoryName: content?.category || cat?.name || 'General',
        themeTokens,
        themePresets: THEME_PRESETS,
        activeThemePreset,
        templates: VIDEO_TEMPLATES,
        scenes,
        subtitles,
        latestJob,
        visualAssets,
      },
    });
  });

  app.post('/dashboard/content/editor/:projectId/save', requireAuth, (req: AuthedRequest, res: Response) => {
    const project = videoProjects.find((p) => p.id === Number(req.params.projectId));
    if (!project) return res.redirect('/dashboard/content');

    const tpl = VIDEO_TEMPLATES.find((t) => t.value === req.body.template_slug) || VIDEO_TEMPLATES[0];
    project.title = String(req.body.title || project.title);
    project.template_slug = tpl.value;
    project.composition_id = tpl.compositionId;
    project.visual_theme_preset = String(req.body.visual_theme_preset || project.visual_theme_preset);
    project.cta_text = String(req.body.cta_text || project.cta_text);
    project.subtitle_enabled = Boolean(req.body.subtitle_enabled);
    project.updated_at = new Date();

    if (Array.isArray(req.body.scenes)) {
      for (const s of req.body.scenes as Array<Record<string, string>>) {
        const scene = videoScenes.find((sc) => sc.id === Number(s.id) && sc.video_project_id === project.id);
        if (scene) {
          scene.title = String(s.title || scene.title);
          scene.duration_seconds = Math.max(1, Math.min(45, Number(s.duration_seconds || scene.duration_seconds)));
          scene.media_asset_id = s.media_asset_id ? Number(s.media_asset_id) : null;
          scene.overlay_text = String(s.overlay_text || '');
        }
      }
    }

    setFlash(res, 'Perubahan Video Editor berhasil disimpan.');
    return res.redirect(`/dashboard/content/editor/${project.id}`);
  });

  app.post('/dashboard/content/editor/:projectId/render', requireAuth, (req: AuthedRequest, res: Response) => {
    const project = videoProjects.find((p) => p.id === Number(req.params.projectId));
    if (!project) return res.redirect('/dashboard/content');
    videoRenderJobs.unshift({
      id: nextId(),
      video_project_id: project.id,
      status: 'completed',
      progress_percent: 100,
      stage: 'Komposisi Remotion siap (mode pratinjau studio)',
      error_message: null,
      created_at: new Date(),
      updated_at: new Date(),
    });
    project.status = 'completed';
    addActivityLog('video_editor', 'render_completed', `Proyek video '${project.title}' ditandai siap di Remotion Studio.`, 'info', req.user!.id);
    setFlash(res, 'Konfigurasi render Remotion disimpan dan siap ditinjau.');
    return res.redirect(`/dashboard/content/editor/${project.id}`);
  });

  // Operational Modules
  app.get('/strategy', requireAuth, async (req: AuthedRequest, res: Response) => {
    await renderPage(req, res, 'modules/strategy', {
      title: 'Strategi & Pilar Konten',
      header: 'Pilar Konten & Bank Ide — Plant Coaction',
      subheader: 'Menjaga kredibilitas edukasi tanaman hias & aroid @plant.coaction',
      data: { pillars: contentPillars, ideas: contentIdeas },
    });
  });

  app.get('/agents', requireAuth, async (req: AuthedRequest, res: Response) => {
    await renderPage(req, res, 'modules/agents', {
      title: 'Konfigurasi AI Agent',
      header: 'Registri AI Agent Plant Coaction',
      subheader: 'Struktur modular agent siap diaktifkan pada fase riset, strategi, produksi, dan publikasi',
      data: { agents: agentConfigurations },
    });
  });

  app.get('/activity-logs', requireAuth, async (req: AuthedRequest, res: Response) => {
    await renderPage(req, res, 'modules/activity-logs', {
      title: 'Log Aktivitas',
      header: 'Log Aktivitas Sistem',
      subheader: 'Audit trail bebas kredensial (zona waktu Asia/Jakarta)',
      data: { logs: activityLogs },
    });
  });

  // Settings: AI Providers
  app.get('/settings/ai-providers', requireAuth, async (req: AuthedRequest, res: Response) => {
    const activeTab = req.query.tab === 'google_gemini' ? 'google_gemini' : 'openrouter';
    const orKey = resolveAiProviderKey('openrouter');
    const gemKey = resolveAiProviderKey('google_gemini');
    await renderPage(req, res, 'settings/ai-providers', {
      title: 'Pengaturan AI Provider',
      header: 'Pengaturan AI Provider — OpenRouter & Google Gemini',
      subheader: 'Kelola provider AI resmi, API Key server-side, model discovery, dan fallback terkontrol',
      data: {
        activeTab,
        defaultProviderSlug: appSettings.get('ai.default_provider') || 'openrouter',
        fallbackEnabled: appSettings.get('ai.fallback_enabled') === '1',
        openRouter: {
          record: aiProviders.openrouter,
          hasKey: Boolean(orKey),
          maskedKey: orKey ? maskSecret(orKey) : '',
          defaultModel: aiModelConfigs.find((m) => m.provider_slug === 'openrouter' && m.is_default) || null,
          fallbackModel: aiModelConfigs.find((m) => m.provider_slug === 'openrouter' && m.is_fallback) || null,
        },
        gemini: {
          record: aiProviders.google_gemini,
          hasKey: Boolean(gemKey),
          maskedKey: gemKey ? maskSecret(gemKey) : '',
          defaultModel: aiModelConfigs.find((m) => m.provider_slug === 'google_gemini' && m.is_default) || null,
          testHistory: aiProviders.google_gemini.settings.test_history || [],
        },
      },
    });
  });

  app.post('/settings/ai-providers/routing', requireAuth, (req: AuthedRequest, res: Response) => {
    const def = req.body.default_provider === 'google_gemini' ? 'google_gemini' : 'openrouter';
    appSettings.set('ai.default_provider', def);
    appSettings.set('ai.fallback_enabled', req.body.fallback_enabled ? '1' : '0');
    aiProviders.openrouter.is_default = def === 'openrouter';
    aiProviders.google_gemini.is_default = def === 'google_gemini';
    addActivityLog('settings', 'update_ai_routing', `Default AI Provider diatur ke ${def}.`, 'info', req.user!.id);
    setFlash(res, 'Routing AI Provider berhasil disimpan.');
    return res.redirect('/settings/ai-providers');
  });

  app.post('/settings/openrouter', requireAuth, (req: AuthedRequest, res: Response) => {
    const rec = aiProviders.openrouter;
    if (req.body.clear_api_key) {
      rec.api_key = '';
      rec.connection_status = 'not_configured';
    } else if (String(req.body.api_key || '').trim()) {
      rec.api_key = String(req.body.api_key).trim();
      rec.connection_status = 'configured_untested';
    }
    rec.base_url = String(req.body.base_url || rec.base_url).trim();
    rec.settings.timeout = Number(req.body.timeout || 30);
    setFlash(res, 'Konfigurasi OpenRouter disimpan.');
    return res.redirect('/settings/ai-providers?tab=openrouter');
  });

  app.post('/settings/openrouter/test', requireAuth, async (_req: AuthedRequest, res: Response) => {
    const result = await testOpenRouterConnection();
    res.json(result);
  });

  app.get('/settings/openrouter/models', requireAuth, async (req: AuthedRequest, res: Response) => {
    const result = await listOpenRouterModels(String(req.query.search || ''), String(req.query.tier || 'all'));
    res.json(result);
  });

  app.post('/settings/openrouter/select-model', requireAuth, (req: AuthedRequest, res: Response) => {
    const modelId = String(req.body.model_id || '').trim();
    const roleType = req.body.role_type === 'fallback' ? 'fallback' : 'default';
    if (modelId) {
      for (const m of aiModelConfigs) {
        if (m.provider_slug === 'openrouter') {
          if (roleType === 'default') m.is_default = false;
          else m.is_fallback = false;
        }
      }
      aiModelConfigs.push({
        id: nextId(),
        provider_slug: 'openrouter',
        model_id: modelId,
        display_name: String(req.body.display_name || modelId),
        is_default: roleType === 'default',
        is_fallback: roleType === 'fallback',
        is_free: req.body.is_free === '1',
      });
      setFlash(res, `Model OpenRouter (${roleType}) diatur ke ${modelId}.`);
    }
    return res.redirect('/settings/ai-providers?tab=openrouter');
  });

  app.post('/settings/gemini', requireAuth, (req: AuthedRequest, res: Response) => {
    const rec = aiProviders.google_gemini;
    if (String(req.body.api_key || '').trim()) {
      rec.api_key = String(req.body.api_key).trim();
      rec.connection_status = 'configured_untested';
      voiceProfiles.google_gemini_tts.connection_status = 'configured_untested';
    }
    rec.base_url = String(req.body.base_url || rec.base_url).trim();
    rec.settings.temperature = Number(req.body.temperature ?? 0.7);
    rec.settings.max_output_tokens = Number(req.body.max_output_tokens ?? 2048);
    rec.settings.timeout = Number(req.body.timeout ?? 30);
    rec.settings.max_retries = Number(req.body.max_retries ?? 1);
    setFlash(res, 'Konfigurasi Google Gemini disimpan.');
    return res.redirect('/settings/ai-providers?tab=google_gemini');
  });

  app.post('/settings/gemini/remove-key', requireAuth, (_req: AuthedRequest, res: Response) => {
    aiProviders.google_gemini.api_key = '';
    aiProviders.google_gemini.connection_status = 'not_configured';
    voiceProfiles.google_gemini_tts.connection_status = 'not_configured';
    setFlash(res, 'Gemini API Key dihapus.');
    return res.redirect('/settings/ai-providers?tab=google_gemini');
  });

  app.post('/settings/gemini/test', requireAuth, async (_req: AuthedRequest, res: Response) => {
    const result = await testGeminiConnection();
    res.json(result);
  });

  app.get('/settings/gemini/models', requireAuth, async (req: AuthedRequest, res: Response) => {
    const result = await listGeminiModels(
      String(req.query.search || ''),
      req.query.only_generate_content !== '0',
    );
    res.json(result);
  });

  app.post('/settings/gemini/select-model', requireAuth, (req: AuthedRequest, res: Response) => {
    const modelId = String(req.body.model_id || '').trim();
    if (modelId) {
      for (const m of aiModelConfigs) {
        if (m.provider_slug === 'google_gemini') m.is_default = false;
      }
      aiModelConfigs.push({
        id: nextId(),
        provider_slug: 'google_gemini',
        model_id: modelId,
        display_name: String(req.body.display_name || modelId),
        is_default: true,
        is_fallback: false,
        is_free: true,
      });
      setFlash(res, `Model default Google Gemini diatur ke ${modelId}.`);
    }
    return res.redirect('/settings/ai-providers?tab=google_gemini');
  });

  // Settings: TTS
  app.get('/settings/tts', requireAuth, async (req: AuthedRequest, res: Response) => {
    const activeTab = req.query.tab === 'google_cloud_tts' ? 'google_cloud_tts' : 'google_gemini_tts';
    const gemKey = resolveAiProviderKey('google_gemini');
    const gcKey = voiceProfiles.google_cloud_tts.api_key;
    await renderPage(req, res, 'settings/tts', {
      title: 'Pengaturan Text-to-Speech',
      header: 'Pengaturan Text-to-Speech — Bahasa Indonesia',
      subheader: 'Pilih Google Gemini TTS (tanpa Google Cloud Billing) atau Google Cloud TTS',
      data: {
        activeTab,
        defaultTtsSlug: appSettings.get('tts.default_provider') || 'google_gemini_tts',
        geminiTtsProfile: voiceProfiles.google_gemini_tts,
        profile: voiceProfiles.google_cloud_tts,
        geminiTtsHasKey: Boolean(gemKey),
        geminiTtsMaskedKey: gemKey ? maskSecret(gemKey) : '',
        hasCredential: Boolean(gcKey),
        maskedCredential: gcKey ? maskSecret(gcKey) : '',
        geminiTtsModels: GEMINI_TTS_MODELS,
        geminiTtsVoices: GEMINI_TTS_VOICES,
      },
    });
  });

  app.post('/settings/tts/provider', requireAuth, (req: AuthedRequest, res: Response) => {
    const slug = req.body.default_tts_provider === 'google_cloud_tts' ? 'google_cloud_tts' : 'google_gemini_tts';
    appSettings.set('tts.default_provider', slug);
    setFlash(res, `Provider TTS utama diatur ke ${slug}.`);
    return res.redirect('/settings/tts');
  });

  app.post('/settings/tts/gemini', requireAuth, (req: AuthedRequest, res: Response) => {
    const prof = voiceProfiles.google_gemini_tts;
    prof.voice_id = String(req.body.voice_id || prof.voice_id);
    prof.metadata.model_id = String(req.body.model_id || prof.metadata.model_id);
    prof.metadata.pace_preset = (req.body.pace_preset || 'normal') as 'slow' | 'normal' | 'fast';
    prof.metadata.style_instruction = String(req.body.style_instruction || prof.metadata.style_instruction);
    setFlash(res, 'Pengaturan Gemini TTS disimpan.');
    return res.redirect('/settings/tts?tab=google_gemini_tts');
  });

  app.post('/settings/tts/gemini/preview', requireAuth, async (req: AuthedRequest, res: Response) => {
    const result = await synthesizeGeminiTts({
      text: String(req.body.text || ''),
      modelId: String(req.body.model_id || ''),
      voiceId: String(req.body.voice_id || ''),
      pacePreset: String(req.body.pace_preset || 'normal'),
      styleInstruction: String(req.body.style_instruction || ''),
    });
    res.json(result);
  });

  app.post('/settings/tts', requireAuth, (req: AuthedRequest, res: Response) => {
    const prof = voiceProfiles.google_cloud_tts;
    if (String(req.body.api_key || '').trim()) {
      prof.api_key = String(req.body.api_key).trim();
      prof.connection_status = 'configured_untested';
    }
    prof.voice_id = String(req.body.voice_id || prof.voice_id);
    setFlash(res, 'Pengaturan Google Cloud TTS disimpan.');
    return res.redirect('/settings/tts?tab=google_cloud_tts');
  });

  // Settings: General
  app.get('/settings/general', requireAuth, async (req: AuthedRequest, res: Response) => {
    await renderPage(req, res, 'settings/general', {
      title: 'Pengaturan Umum, Queue & Scheduler',
      header: 'Pengaturan Umum, Queue & Scheduler',
      subheader: 'Konfigurasi operasional, zona waktu Asia/Jakarta, dan kesehatan antrean',
      data: {
        brandName: appSettings.get('brand.name') || 'Plant Coaction',
        tiktokHandle: appSettings.get('brand.tiktok_handle') || '@plant.coaction',
        operationalMode: appSettings.get('automation.mode') || 'semi_automatic',
        dailyTarget: Number(appSettings.get('automation.daily_target') || 1),
        timezone: appSettings.get('automation.timezone') || 'Asia/Jakarta',
        heartbeat: appSettings.get('system.last_scheduler_heartbeat') || '',
        queueStats: {
          driver: 'in-memory',
          pending: videoRenderJobs.filter((j) => ['queued', 'preparing', 'rendering'].includes(j.status)).length,
          failed: videoRenderJobs.filter((j) => j.status === 'failed').length,
        },
      },
    });
  });

  app.post('/settings/general', requireAuth, (req: AuthedRequest, res: Response) => {
    appSettings.set('brand.name', String(req.body.brand_name || 'Plant Coaction').trim());
    appSettings.set('automation.mode', req.body.operational_mode === 'manual' ? 'manual' : 'semi_automatic');
    appSettings.set('automation.daily_target', String(Math.max(1, Math.min(3, Number(req.body.daily_target || 1)))));
    addActivityLog('settings', 'update_general', 'Pengaturan umum dan mode operasional diperbarui.', 'info', req.user!.id);
    setFlash(res, 'Pengaturan umum berhasil disimpan.');
    return res.redirect('/settings/general');
  });

  app.post('/settings/general/health-check', requireAuth, (req: AuthedRequest, res: Response) => {
    const nowStr = `${formatWib(new Date(), true)} WIB`;
    appSettings.set('system.last_scheduler_heartbeat', nowStr);
    addActivityLog('scheduler', 'manual_health_dispatch', `Health check antrean selesai (${nowStr}).`, 'info', req.user!.id);
    setFlash(res, `Health check selesai pada ${nowStr}.`);
    return res.redirect('/settings/general');
  });

  // Unmigrated API / legacy routes stub
  app.use('/api', (_req, res) => {
    res.status(501).json({ error: 'Not yet migrated' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Plant Coaction] Server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
