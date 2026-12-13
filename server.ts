import 'dotenv/config';
import express from 'express';
import path from 'path';
import {GoogleGenAI, Type} from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_LENGTH = 5_500_000;

const DAILY_LIMITS = {
  ocr_purchase_bill: 40,
  business_insights: 30,
} as const;

type AiAction = keyof typeof DAILY_LIMITS;

// Per-business daily rate-limit counter for local server proxy
const dailyUsageMap = new Map<string, number>();

function checkLocalRateLimit(businessId: string, action: AiAction) {
  const today = new Date().toISOString().slice(0, 10);
  const key = `${businessId}:${today}:${action}`;
  const limit = DAILY_LIMITS[action];
  const current = dailyUsageMap.get(key) ?? 0;

  if (current >= limit) {
    return {allowed: false, used: current, limit, remaining: 0};
  }

  const next = current + 1;
  dailyUsageMap.set(key, next);
  return {allowed: true, used: next, limit, remaining: Math.max(0, limit - next)};
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({limit: '6mb'}));

  app.post('/api/ai-proxy', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Add your key in Settings > Secrets.',
        });
      }

      const body = (req.body ?? {}) as {
        action?: string;
        business_id?: string;
        image_base64?: string;
        mime_type?: string;
        inventory_snapshot?: unknown;
      };

      const action = body.action;
      if (action !== 'ocr_purchase_bill' && action !== 'business_insights') {
        return res.status(400).json({
          error: 'Invalid action. Supported actions: ocr_purchase_bill, business_insights.',
        });
      }

      const businessId =
        typeof body.business_id === 'string' && body.business_id.trim().length > 0
          ? body.business_id.trim().slice(0, 80)
          : 'local-default-business';

      const quota = checkLocalRateLimit(businessId, action);
      if (!quota.allowed) {
        res.setHeader('Retry-After', '3600');
        return res.status(429).json({
          error: `Daily AI limit reached (${quota.used}/${quota.limit} for ${action}). Please try again tomorrow.`,
          quota,
        });
      }

      if (action === 'ocr_purchase_bill') {
        const mimeType = typeof body.mime_type === 'string' ? body.mime_type : 'image/jpeg';
        const base64 = typeof body.image_base64 === 'string' ? body.image_base64 : '';

        if (!ALLOWED_MIME_TYPES.has(mimeType)) {
          return res.status(400).json({
            error: 'Unsupported image format. Please upload a JPEG, PNG, or WebP photo.',
          });
        }

        if (!base64 || base64.length > MAX_BASE64_LENGTH) {
          return res.status(400).json({
            error: 'Bill photo is missing or exceeds the 4MB compressed image limit.',
          });
        }

        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64,
                },
              },
              {
                text:
                  'Extract all supplier purchase bill details from this Indian retail/wholesale invoice image. ' +
                  'Return structured JSON with supplier name, invoice_no, invoice_date (YYYY-MM-DD if visible), ' +
                  'and items array where each item has name, qty (number), purchase_price (per-unit cost in INR), ' +
                  'gst_percent (0, 5, 12, 18, or 28), optional batch_no, and optional expiry_date (YYYY-MM-DD).',
              },
            ],
          },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                supplier: {type: Type.STRING},
                invoice_no: {type: Type.STRING},
                invoice_date: {type: Type.STRING},
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: {type: Type.STRING},
                      qty: {type: Type.NUMBER},
                      purchase_price: {type: Type.NUMBER},
                      gst_percent: {type: Type.NUMBER},
                      batch_no: {type: Type.STRING},
                      expiry_date: {type: Type.STRING},
                    },
                    required: ['name', 'qty', 'purchase_price', 'gst_percent'],
                  },
                },
              },
              required: ['supplier', 'invoice_no', 'items'],
            },
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim());
        return res.status(200).json({
          ok: true,
          action,
          data: parsed,
          quota,
          provider: 'server_proxy',
        });
      }

      // action === 'business_insights'
      const snapshotStr = JSON.stringify(body.inventory_snapshot ?? {}).slice(0, 24000);
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents:
          'You are an Indian retail inventory and profit advisor. Analyze this shop inventory and sales snapshot and return actionable Smart Reorder recommendations and Dead-Stock tips in concise, practical language.\n\n' +
          snapshotStr,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {type: Type.STRING},
              reorder_alerts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    product_name: {type: Type.STRING},
                    recommended_qty: {type: Type.NUMBER},
                    reason: {type: Type.STRING},
                  },
                  required: ['product_name', 'recommended_qty', 'reason'],
                },
              },
              dead_stock_alerts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    product_name: {type: Type.STRING},
                    action_tip: {type: Type.STRING},
                  },
                  required: ['product_name', 'action_tip'],
                },
              },
            },
            required: ['summary', 'reorder_alerts', 'dead_stock_alerts'],
          },
        },
      });

      const insights = JSON.parse((response.text ?? '{}').trim());
      return res.status(200).json({
        ok: true,
        action,
        data: insights,
        quota,
        provider: 'server_proxy',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI request failed.';
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        return res.status(429).json({
          error: 'Gemini quota temporarily exhausted. Please retry shortly.',
        });
      }
      if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
        return res.status(403).json({
          error: 'Gemini API key was rejected. Check Settings > Secrets.',
        });
      }
      console.error('/api/ai-proxy error:', msg);
      return res.status(500).json({error: 'Could not process AI bill scan. Please retry.'});
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StockSmart AI server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
