/**
 * StockSmart AI — Secure Supabase Edge Function (Deno)
 * Deploy: supabase functions deploy ai-proxy --no-verify-jwt=false
 * Required Supabase Secrets:
 *   - GEMINI_API_KEY
 *   - SUPABASE_URL (auto-injected)
 *   - SUPABASE_SERVICE_ROLE_KEY (auto-injected)
 *   - ALLOWED_ORIGIN (optional, e.g. https://your-shop-domain.com)
 */
import {GoogleGenAI, Type} from 'npm:@google/genai@^2.29.1';
import {createClient} from 'npm:@supabase/supabase-js@^2.49.0';

const MODEL_NAME = 'gemini-4-hydrogen';
const DAILY_LIMITS: Record<'ocr_purchase_bill' | 'business_insights', number> = {
  ocr_purchase_bill: 40,
  business_insights: 30,
};
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BASE64_LENGTH = 5_500_000; // ~4MB image cap

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function buildCorsHeaders(req: Request): Record<string, string> {
  const configuredOrigin = Deno.env.get('ALLOWED_ORIGIN')?.trim();
  const requestOrigin = req.headers.get('origin') ?? '';
  const allowOrigin =
    configuredOrigin && requestOrigin === configuredOrigin
      ? configuredOrigin
      : configuredOrigin || requestOrigin || 'null';

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders,
      ...(extraHeaders ?? {}),
    },
  });
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', {status: 204, headers: corsHeaders});
  }

  if (req.method !== 'POST') {
    return jsonResponse({error: 'Method not allowed. Use POST.'}, 405, corsHeaders);
  }

  try {
    // 1. Verify Server Secrets
    const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!geminiApiKey) {
      return jsonResponse(
        {error: 'Server GEMINI_API_KEY secret is not configured.'},
        503,
        corsHeaders,
      );
    }
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(
        {error: 'Supabase environment credentials are missing on Edge runtime.'},
        503,
        corsHeaders,
      );
    }

    // 2. Verify Supabase Auth JWT from Authorization: Bearer <token>
    const authHeader = req.headers.get('authorization') ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return jsonResponse(
        {error: 'Missing Authorization Bearer token.'},
        401,
        corsHeaders,
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {persistSession: false, autoRefreshToken: false},
    });

    const {
      data: {user},
      error: authError,
    } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      return jsonResponse(
        {error: 'Invalid or expired authentication token.'},
        401,
        corsHeaders,
      );
    }

    // 3. Parse and Validate Request Body
    const body = (await req.json()) as {
      action?: string;
      business_id?: string;
      image_base64?: string;
      mime_type?: string;
      inventory_snapshot?: unknown;
    };

    const action = body.action;
    const businessId = body.business_id;

    if (action !== 'ocr_purchase_bill' && action !== 'business_insights') {
      return jsonResponse(
        {error: 'Invalid action. Supported: ocr_purchase_bill, business_insights.'},
        400,
        corsHeaders,
      );
    }

    if (!businessId || !UUID_REGEX.test(businessId)) {
      return jsonResponse({error: 'Valid UUID business_id is required.'}, 400, corsHeaders);
    }

    // 4. Verify Authenticated User Belongs to business_id
    const {data: membership, error: memberError} = await supabaseAdmin
      .from('business_members')
      .select('role, is_active')
      .eq('business_id', businessId)
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle();

    if (memberError || !membership) {
      return jsonResponse(
        {error: 'Access denied: you are not an active member of this business.'},
        403,
        corsHeaders,
      );
    }

    // 5. Enforce Per-Business Daily Rate Limiting via PostgreSQL Counter RPC
    const dailyLimit = DAILY_LIMITS[action];
    const {data: quotaData, error: quotaError} = await supabaseAdmin.rpc(
      'check_and_increment_ai_quota',
      {
        p_business_id: businessId,
        p_action: action,
        p_daily_limit: dailyLimit,
      },
    );

    if (quotaError) {
      return jsonResponse(
        {error: 'Failed to check daily AI quota.'},
        500,
        corsHeaders,
      );
    }

    const quota = quotaData as {
      allowed: boolean;
      used: number;
      limit: number;
      remaining: number;
    };

    if (!quota?.allowed) {
      return jsonResponse(
        {
          error: `Daily AI limit reached (${quota?.used ?? dailyLimit}/${dailyLimit} for ${action}). Please try again tomorrow.`,
          quota,
        },
        429,
        corsHeaders,
        {'Retry-After': '3600'},
      );
    }

    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    // 6A. Action: ocr_purchase_bill (Gemini Vision structured extraction)
    if (action === 'ocr_purchase_bill') {
      const mimeType = body.mime_type ?? 'image/jpeg';
      const base64 = body.image_base64 ?? '';

      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        return jsonResponse(
          {error: 'Unsupported image format. Upload JPEG, PNG, or WebP.'},
          400,
          corsHeaders,
        );
      }
      if (!base64 || base64.length > MAX_BASE64_LENGTH) {
        return jsonResponse(
          {error: 'Image is missing or exceeds the 4MB compressed upload limit.'},
          400,
          corsHeaders,
        );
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
                'Extract all wholesale/supplier purchase bill details from this Indian retail invoice photo. ' +
                'Return clean JSON with supplier name, invoice_no, invoice_date (YYYY-MM-DD if visible), ' +
                'and items array (name, qty as number, purchase_price per unit in INR as number, gst_percent as number like 0/5/12/18/28, optional batch_no, optional expiry_date as YYYY-MM-DD). ' +
                'If a field is unreadable, omit it or use 0 for GST.',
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
      return jsonResponse({ok: true, action, data: parsed, quota}, 200, corsHeaders);
    }

    // 6B. Action: business_insights (Smart Reorder + Dead-Stock Advisor)
    const snapshotStr = JSON.stringify(body.inventory_snapshot ?? {}).slice(0, 24000);
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents:
        'You are an Indian retail inventory & profit advisor for Kirana/Pharmacy shopkeepers. ' +
        'Analyze this store inventory and sales snapshot and return actionable Smart Reorder recommendations, Dead-Stock alerts, and Margin tips.\n\n' +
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
    return jsonResponse({ok: true, action, data: insights, quota}, 200, corsHeaders);
  } catch (err) {
    console.error('ai-proxy error:', err);
    return jsonResponse(
      {error: 'AI processing failed. Please try again.'},
      500,
      corsHeaders,
    );
  }
});
