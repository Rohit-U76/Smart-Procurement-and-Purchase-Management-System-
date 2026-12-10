import { GoogleGenAI, Type, type GenerateContentParameters } from '@google/genai';
import type {
  AiChatMessage,
  AiForecastResult,
  AiQuoteEvaluation,
  AiRequisitionDraft,
  AiSpendInsights,
  ProcurementSnapshot,
} from '../src/types/procurement.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Settings > Secrets to use smart procurement analysis.',
    );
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientHighDemandError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED')
  );
}

function formatReadableAiError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; status?: string; code?: number } };
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    const jsonStart = raw.indexOf('{');
    if (jsonStart !== -1) {
      try {
        const inner = JSON.parse(raw.slice(jsonStart)) as { error?: { message?: string } };
        if (inner?.error?.message) {
          return inner.error.message;
        }
      } catch {
        // fall through
      }
    }
  }
  return raw;
}

async function generateWithRetry(
  params: Omit<GenerateContentParameters, 'model'>,
): Promise<string> {
  const ai = getAiClient();
  const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  let lastError: unknown;

  for (const model of modelsToTry) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          ...params,
          model,
        });
        const text = (response.text ?? '').trim();
        if (!text) {
          throw new Error('Model returned an empty response.');
        }
        return text;
      } catch (err) {
        lastError = err;
        if (!isTransientHighDemandError(err)) {
          throw new Error(formatReadableAiError(err));
        }
        await sleep(500 * (attempt + 1));
      }
    }
  }

  throw new Error(formatReadableAiError(lastError));
}

function buildSnapshotDigest(snapshot: ProcurementSnapshot) {
  return {
    currency: 'INR',
    budgets: snapshot.budgets,
    openRequisitions: snapshot.requisitions.map((r) => ({
      prNumber: r.prNumber,
      title: r.title,
      department: r.department,
      status: r.status,
      priority: r.priority,
      totalAmountINR: r.totalAmount,
      vendor: r.preferredVendorName,
      currentApprovalLevel: r.currentApprovalLevel,
    })),
    purchaseOrders: snapshot.purchaseOrders.map((p) => ({
      poNumber: p.poNumber,
      vendor: p.vendorName,
      department: p.department,
      status: p.status,
      matchStatus: p.matchStatus,
      totalAmountINR: p.totalAmount,
      invoicedAmountINR: p.invoicedAmount,
      notes: p.notes,
    })),
    vendors: snapshot.vendors.map((v) => ({
      code: v.code,
      name: v.name,
      category: v.category,
      status: v.status,
      onTimeRate: v.onTimeRate,
      qualityScore: v.qualityScore,
      paymentTerms: v.paymentTerms,
      ytdSpendINR: v.ytdSpend,
    })),
    contracts: snapshot.contracts.map((c) => ({
      contractNumber: c.contractNumber,
      vendorName: c.vendorName,
      annualValueINR: c.annualValue,
      endDate: c.endDate,
      status: c.status,
    })),
    inventoryLowStock: snapshot.inventory
      .filter((i) => i.stockQuantity <= i.reorderLevel)
      .map((i) => ({
        sku: i.sku,
        name: i.name,
        stockQuantity: i.stockQuantity,
        reorderLevel: i.reorderLevel,
        unitPriceINR: i.unitPrice,
      })),
    invoices: snapshot.invoices.map((inv) => ({
      invoiceNumber: inv.invoiceNumber,
      poNumber: inv.poNumber,
      vendorName: inv.vendorName,
      totalAmountINR: inv.totalAmount,
      paidAmountINR: inv.paidAmount,
      matchStatus: inv.matchStatus,
      paymentStatus: inv.paymentStatus,
      discrepancyNote: inv.discrepancyNote,
    })),
  };
}

export async function generateRequisitionDraft(
  prompt: string,
  vendorNames: string[],
  departments: string[],
): Promise<AiRequisitionDraft> {
  const text = await generateWithRetry({
    contents: `Convert this internal procurement request into a structured purchase requisition draft in Indian Rupees (INR).
Request: "${prompt}"
Available departments: ${departments.join(', ')}
Approved vendors: ${vendorNames.join(', ')}`,
    config: {
      systemInstruction:
        'You are a senior enterprise procurement specialist in India. Produce realistic SKU codes, accurate B2B line-item unit prices in Indian Rupees (INR), appropriate department assignment, and concise business justification. Prefer matching one of the approved vendors when relevant.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Concise requisition title.' },
          department: { type: Type.STRING, description: 'Matching department name.' },
          priority: {
            type: Type.STRING,
            description: 'One of Standard, Urgent, or Critical.',
          },
          suggestedVendorName: {
            type: Type.STRING,
            description: 'Best matching vendor from the approved vendor list or a fitting supplier name.',
          },
          justification: {
            type: Type.STRING,
            description: 'Clear 1-2 sentence business justification.',
          },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sku: { type: Type.STRING },
                description: { type: Type.STRING },
                category: { type: Type.STRING },
                quantity: { type: Type.NUMBER },
                unit: { type: Type.STRING },
                unitPrice: { type: Type.NUMBER, description: 'Unit price in INR (Indian Rupees).' },
              },
              required: ['sku', 'description', 'category', 'quantity', 'unit', 'unitPrice'],
            },
          },
        },
        required: ['title', 'department', 'priority', 'suggestedVendorName', 'justification', 'items'],
      },
    },
  });

  return JSON.parse(text) as AiRequisitionDraft;
}

export async function evaluateVendorQuotes(
  rfqSummary: string,
  quotes: Array<{
    vendorName: string;
    quotedSubtotal: number;
    shippingCost: number;
    leadTimeDays: number;
    paymentTerms: string;
    notes: string;
  }>,
): Promise<AiQuoteEvaluation> {
  const text = await generateWithRetry({
    contents: `Evaluate these competing supplier quotes (all monetary figures in INR / ₹) for the following RFQ and recommend the optimal award.
RFQ Context: ${rfqSummary}
Submitted Quotes: ${JSON.stringify(quotes)}`,
    config: {
      systemInstruction:
        'You are a strategic sourcing lead. Calculate total landed cost in INR (quotedSubtotal + shippingCost), weigh lead time, payment terms working-capital impact, and delivery risk. Format savings strings with the ₹ symbol (INR).',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommendedVendor: { type: Type.STRING },
          estimatedSavings: {
            type: Type.STRING,
            description: 'Short savings comparison string in INR, e.g. "₹1,45,000 vs highest bid (7.2%)"',
          },
          summary: {
            type: Type.STRING,
            description: '2-3 sentence executive award recommendation.',
          },
          vendorScores: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                vendorName: { type: Type.STRING },
                totalLandedCost: { type: Type.NUMBER },
                leadTimeDays: { type: Type.NUMBER },
                riskLevel: { type: Type.STRING, description: 'Low, Medium, or High' },
                strengths: { type: Type.STRING },
                watchouts: { type: Type.STRING },
              },
              required: [
                'vendorName',
                'totalLandedCost',
                'leadTimeDays',
                'riskLevel',
                'strengths',
                'watchouts',
              ],
            },
          },
          negotiationPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'recommendedVendor',
          'estimatedSavings',
          'summary',
          'vendorScores',
          'negotiationPoints',
        ],
      },
    },
  });

  return JSON.parse(text) as AiQuoteEvaluation;
}

export async function generateSpendInsights(snapshot: ProcurementSnapshot): Promise<AiSpendInsights> {
  const digest = buildSnapshotDigest(snapshot);

  const text = await generateWithRetry({
    contents: `Analyze this live enterprise procurement snapshot (all amounts in Indian Rupees INR / ₹) and produce 3 concrete operational recommendations covering savings, supplier/contract risk, and 3-way match compliance.
Snapshot: ${JSON.stringify(digest)}`,
    config: {
      systemInstruction:
        'You are a Chief Procurement Officer advisor. Reference exact PO numbers, PR numbers, contract IDs, vendor names, and rupee figures (₹) from the snapshot. Avoid generic filler.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveSummary: { type: Type.STRING },
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                impact: { type: Type.STRING, description: 'Quantified INR impact e.g. "₹38,000 recovery"' },
                category: { type: Type.STRING, description: 'Savings, Risk, or Compliance' },
                detail: { type: Type.STRING },
              },
              required: ['title', 'impact', 'category', 'detail'],
            },
          },
        },
        required: ['executiveSummary', 'recommendations'],
      },
    },
  });

  return JSON.parse(text) as AiSpendInsights;
}

export async function generateDemandForecast(snapshot: ProcurementSnapshot): Promise<AiForecastResult> {
  const digest = {
    ...buildSnapshotDigest(snapshot),
    inventory: snapshot.inventory,
    quotations: snapshot.quotations.map((q) => ({
      rfqNumber: q.rfqNumber,
      title: q.title,
      status: q.status,
      quotes: q.quotes.map((b) => ({
        vendorName: b.vendorName,
        totalPriceINR: b.totalPrice,
        deliveryDays: b.deliveryDays,
        evaluatedScore: b.evaluatedScore,
      })),
    })),
  };

  const text = await generateWithRetry({
    contents: `Perform an enterprise procurement forecast, anomaly detection, and supplier optimization review using this live database snapshot (currency: INR / ₹).
Snapshot: ${JSON.stringify(digest)}`,
    config: {
      systemInstruction:
        'You are Meridian Procure AI Forecasting Engine. Forecast next quarter spend in INR, flag low-stock SKUs requiring replenishment quantities, detect invoice/price anomalies, and recommend best-fit vendors by category using exact SKUs, PO numbers, and vendor names from the snapshot.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          projectedNextQuarterSpend: { type: Type.NUMBER, description: 'Projected Q1 spend in INR' },
          demandForecasts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING },
                sku: { type: Type.STRING },
                recommendedOrderQty: { type: Type.NUMBER },
                reason: { type: Type.STRING },
                urgency: { type: Type.STRING, description: 'Low, Medium, or High' },
              },
              required: ['category', 'sku', 'recommendedOrderQty', 'reason', 'urgency'],
            },
          },
          priceAnomalies: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                reference: { type: Type.STRING },
                vendorName: { type: Type.STRING },
                varianceNote: { type: Type.STRING },
                severity: { type: Type.STRING, description: 'Low, Medium, or High' },
              },
              required: ['reference', 'vendorName', 'varianceNote', 'severity'],
            },
          },
          vendorRecommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING },
                recommendedVendor: { type: Type.STRING },
                rationale: { type: Type.STRING },
              },
              required: ['category', 'recommendedVendor', 'rationale'],
            },
          },
        },
        required: [
          'summary',
          'projectedNextQuarterSpend',
          'demandForecasts',
          'priceAnomalies',
          'vendorRecommendations',
        ],
      },
    },
  });

  return JSON.parse(text) as AiForecastResult;
}

export async function chatProcurementAssistant(
  message: string,
  history: AiChatMessage[],
  snapshot: ProcurementSnapshot,
): Promise<string> {
  const digest = buildSnapshotDigest(snapshot);
  const recentHistory = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
    .join('\n');

  return generateWithRetry({
    contents: `Live Procurement Snapshot (INR):
${JSON.stringify(digest)}

Conversation History:
${recentHistory || '(new conversation)'}

User Question: ${message}`,
    config: {
      systemInstruction:
        'You are the Meridian Procure Enterprise Assistant. Answer concisely and factually based ONLY on the provided live procurement snapshot. Always format monetary values in Indian Rupees (₹). Reference exact PR/PO/Invoice/Contract/SKU codes where applicable.',
    },
  });
}
