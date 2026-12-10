import {
  AlertTriangle,
  BarChart3,
  Bot,
  Download,
  Printer,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import type {
  AiChatMessage,
  AiForecastResult,
  ProcurementSnapshot,
} from '../types/procurement.ts';
import {
  downloadCsv,
  formatCompactCurrency,
  formatCurrency,
  getStatusTextClass,
} from '../utils/format.ts';

interface AnalyticsAiViewProps {
  snapshot: ProcurementSnapshot;
  authToken: string;
}

const QUICK_PROMPTS = [
  'Which SKUs are below reorder level?',
  'Summarize held invoice discrepancies and recovery value',
  'Which contracts expire soon or need renewal?',
  'Which department has the highest remaining budget?',
];

export function AnalyticsAiView({ snapshot, authToken }: AnalyticsAiViewProps) {
  const [subTab, setSubTab] = useState<'analytics' | 'ai-assistant'>('analytics');

  const [forecast, setForecast] = useState<AiForecastResult | null>(null);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState<string | null>(null);

  const [chatHistory, setChatHistory] = useState<AiChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Spend Analytics Aggregations
  const deptSpend = snapshot.budgets.map((b) => ({
    label: b.department,
    committed: b.committedSpend,
    invoiced: b.invoicedSpend,
  }));
  const maxDeptSpend = Math.max(...deptSpend.map((d) => d.committed), 1);

  const vendorSpend = [...snapshot.vendors]
    .sort((a, b) => b.ytdSpend - a.ytdSpend)
    .slice(0, 5);
  const maxVendorSpend = Math.max(...vendorSpend.map((v) => v.ytdSpend), 1);

  const categoryMap = new Map<string, number>();
  for (const po of snapshot.purchaseOrders) {
    if (po.status === 'Cancelled') continue;
    for (const item of po.items) {
      const cat = item.category || 'General';
      categoryMap.set(cat, (categoryMap.get(cat) ?? 0) + item.quantity * item.unitPrice);
    }
  }
  const categorySpend = Array.from(categoryMap.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
  const maxCategorySpend = Math.max(...categorySpend.map((c) => c.amount), 1);

  // Monthly Spend Trend from POs (buckets by YYYY-MM)
  const monthMap = new Map<string, number>();
  for (const po of snapshot.purchaseOrders) {
    if (po.status === 'Cancelled') continue;
    const ym = po.issuedDate.slice(0, 7);
    monthMap.set(ym, (monthMap.get(ym) ?? 0) + po.totalAmount);
  }
  const monthlyTrend = Array.from(monthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, total]) => ({ month, total }));
  const maxMonthly = Math.max(...monthlyTrend.map((m) => m.total), 1);

  async function handleRunForecast() {
    setForecastLoading(true);
    setForecastError(null);
    try {
      const res = await fetch('/api/ai/forecast', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as AiForecastResult & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Forecast request failed.');
      setForecast(data);
    } catch (err) {
      setForecastError(err instanceof Error ? err.message : 'Unable to generate forecast.');
    } finally {
      setForecastLoading(false);
    }
  }

  async function handleSendChat(promptText?: string) {
    const message = (promptText ?? chatInput).trim();
    if (!message || chatLoading) return;

    const userMsg: AiChatMessage = {
      role: 'user',
      text: message,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...chatHistory, userMsg];
    setChatHistory(nextHistory);
    if (!promptText) setChatInput('');
    setChatLoading(true);
    setChatError(null);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ message, history: chatHistory }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) throw new Error(data.error || 'Assistant unavailable.');
      setChatHistory([
        ...nextHistory,
        {
          role: 'assistant',
          text: data.reply,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach assistant.');
    } finally {
      setChatLoading(false);
    }
  }

  function handleExportExecutiveReport() {
    const rows: string[][] = [
      ['Section', 'Name / Reference', 'Metric 1 (INR)', 'Metric 2 / Rate'],
      ...deptSpend.map((d) => [
        'Department Spend',
        d.label,
        String(d.committed),
        `Invoiced: ${d.invoiced}`,
      ]),
      ...vendorSpend.map((v) => [
        'Vendor Performance',
        v.name,
        String(v.ytdSpend),
        `On-Time: ${v.onTimeRate}% / Quality: ${v.qualityScore}%`,
      ]),
      ...categorySpend.map((c) => ['Category Spend', c.category, String(c.amount), '']),
    ];
    downloadCsv('meridian-executive-procurement-report.csv', rows);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('analytics')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              subTab === 'analytics'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Reports & Spend Analytics
          </button>
          <button
            type="button"
            onClick={() => setSubTab('ai-assistant')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              subTab === 'ai-assistant'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            AI Forecast & Assistant
          </button>
        </div>

        {subTab === 'analytics' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportExecutiveReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV Report
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Report
            </button>
          </div>
        )}
      </div>

      {subTab === 'analytics' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Spend by Department */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Spend by Department (INR)
              </h3>
              <div className="space-y-3">
                {deptSpend.map((d) => (
                  <div key={d.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {d.label}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatCompactCurrency(d.committed)}
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-700 dark:bg-blue-500 rounded-full"
                        style={{ width: `${(d.committed / maxDeptSpend) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Spend by Vendor */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Top Vendors by YTD Business Value
              </h3>
              <div className="space-y-3">
                {vendorSpend.map((v) => (
                  <div key={v.id} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {v.name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatCompactCurrency(v.ytdSpend)}
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full"
                        style={{ width: `${(v.ytdSpend / maxVendorSpend) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Spend by Category */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                PO Spend Breakdown by Category
              </h3>
              <div className="space-y-3">
                {categorySpend.map((c) => (
                  <div key={c.category} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {c.category}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatCompactCurrency(c.amount)}
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-700 dark:bg-slate-400 rounded-full"
                        style={{ width: `${(c.amount / maxCategorySpend) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Monthly PO Trend */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Monthly Purchase Order Volume
              </h3>
              <div className="flex items-end gap-4 h-40 pt-4 border-b border-slate-200 dark:border-slate-800">
                {monthlyTrend.map((m) => (
                  <div key={m.month} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatCompactCurrency(m.total)}
                    </span>
                    <div
                      className="w-full max-w-[56px] bg-blue-700 dark:bg-blue-500 rounded-t"
                      style={{ height: `${Math.max(12, (m.total / maxMonthly) * 100)}%` }}
                    />
                    <span className="text-[11px] font-mono text-slate-500 pb-1">{m.month}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Vendor Performance Table */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Supplier Delivery & Quality SLA Scorecard
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-3 px-5">Supplier</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3 text-right">Lead Time</th>
                    <th className="py-3 px-3 text-right">On-Time Delivery</th>
                    <th className="py-3 px-3 text-right">Quality Score</th>
                    <th className="py-3 px-5">Compliance Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {snapshot.vendors.map((v) => (
                    <tr key={v.id}>
                      <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100">
                        {v.name}
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{v.category}</td>
                      <td className="py-3 px-3 text-right font-mono">{v.leadTimeDays}d</td>
                      <td className="py-3 px-3 text-right font-mono">{v.onTimeRate.toFixed(1)}%</td>
                      <td className="py-3 px-3 text-right font-mono">{v.qualityScore.toFixed(1)}%</td>
                      <td className="py-3 px-5">
                        <span className={getStatusTextClass(v.status === 'Approved' ? 'ApprovedVendor' : v.status)}>
                          {v.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Demand & Anomaly Forecast */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  Demand Forecasting & Price Anomaly Engine
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Analyzes inventory stock, open POs, and invoice variances to forecast replenishment
                </p>
              </div>
              <button
                type="button"
                disabled={forecastLoading}
                onClick={() => void handleRunForecast()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${forecastLoading ? 'animate-spin' : ''}`} />
                {forecastLoading ? 'Forecasting...' : 'Generate Forecast'}
              </button>
            </div>

            {forecastError && (
              <div className="p-3 text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                {forecastError}
              </div>
            )}

            {!forecast && !forecastLoading && !forecastError && (
              <div className="p-5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-600 dark:text-slate-300 space-y-2">
                <p>
                  Click <span className="font-semibold">Generate Forecast</span> to compute next
                  quarter INR spend projections, low-stock SKU reorder quantities, and invoice
                  anomaly detections directly from live workspace records.
                </p>
              </div>
            )}

            {forecast && !forecastLoading && (
              <div className="space-y-4 text-xs">
                <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-between gap-4">
                  <div>
                    <div className="text-slate-500">Projected Next Quarter Spend</div>
                    <div className="text-lg font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatCurrency(forecast.projectedNextQuarterSpend)}
                    </div>
                  </div>
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {forecast.summary}
                </p>

                <div>
                  <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2">
                    Inventory Replenishment Recommendations
                  </h4>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                    {forecast.demandForecasts.map((df, i) => (
                      <div key={i} className="p-3 flex items-start justify-between gap-3">
                        <div>
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {df.sku} · Order +{df.recommendedOrderQty} units
                          </div>
                          <div className="text-slate-500 mt-0.5">{df.reason}</div>
                        </div>
                        <span className={getStatusTextClass(df.urgency === 'High' ? 'Critical' : df.urgency)}>
                          {df.urgency}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {forecast.priceAnomalies.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2">
                      Detected Price & Invoice Anomalies
                    </h4>
                    <div className="space-y-2">
                      {forecast.priceAnomalies.map((pa, i) => (
                        <div
                          key={i}
                          className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg flex items-start gap-2"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-semibold">
                              {pa.reference} · {pa.vendorName}
                            </div>
                            <div className="text-slate-600 dark:text-slate-300">{pa.varianceNote}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Procurement AI Chatbot */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-col h-[540px] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Bot className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                Meridian Procurement Assistant
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Ask questions grounded on live PRs, POs, vendors, inventory, contracts, and budgets
              </p>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
              {chatHistory.length === 0 && (
                <div className="space-y-3">
                  <p className="text-slate-500 dark:text-slate-400">
                    Try one of these operational queries:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_PROMPTS.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        onClick={() => void handleSendChat(qp)}
                        className="px-3 py-1.5 text-left bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {qp}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {chatHistory.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] px-3.5 py-2.5 rounded-lg whitespace-pre-wrap leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-blue-700 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))}

              {chatLoading && (
                <div className="text-slate-400 font-mono">Analyzing procurement records...</div>
              )}
              {chatError && (
                <div className="p-3 text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg">
                  {chatError}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendChat();
              }}
              className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask about PRs, POs, low stock SKUs, invoices, or contracts..."
                className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Ask
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
