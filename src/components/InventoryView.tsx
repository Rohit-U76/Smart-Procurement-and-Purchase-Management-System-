import {
  AlertTriangle,
  ClipboardCheck,
  Package,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type {
  GoodsReceipt,
  InventoryItem,
  PurchaseOrder,
  UserRole,
} from '../types/procurement.ts';
import { formatCurrency, formatDate, getStatusTextClass } from '../utils/format.ts';

interface InventoryViewProps {
  inventory: InventoryItem[];
  goodsReceipts: GoodsReceipt[];
  purchaseOrders: PurchaseOrder[];
  userRole: UserRole;
  authToken: string;
  searchQuery: string;
  onRefreshSnapshot: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function InventoryView({
  inventory,
  goodsReceipts,
  purchaseOrders,
  userRole,
  authToken,
  searchQuery,
  onRefreshSnapshot,
  onNotify,
}: InventoryViewProps) {
  const [subTab, setSubTab] = useState<'stock' | 'grn'>('stock');
  const canManageInventory =
    userRole === 'Admin' || userRole === 'Inventory' || userRole === 'Buyer';
  const canAdjustStock = userRole === 'Admin' || userRole === 'Inventory';

  // New SKU Modal
  const [showSkuModal, setShowSkuModal] = useState(false);
  const [skuCode, setSkuCode] = useState('');
  const [skuName, setSkuName] = useState('');
  const [skuCategory, setSkuCategory] = useState('Industrial & MRO');
  const [skuUnit, setSkuUnit] = useState('Unit');
  const [skuQty, setSkuQty] = useState('10');
  const [skuReorder, setSkuReorder] = useState('5');
  const [skuPrice, setSkuPrice] = useState('15000');
  const [skuLocation, setSkuLocation] = useState('Pune Plant Bay A-01');
  const [skuSaving, setSkuSaving] = useState(false);
  const [skuError, setSkuError] = useState<string | null>(null);

  // Adjust Stock Modal
  const [adjustItem, setAdjustItem] = useState<InventoryItem | null>(null);
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustReorder, setAdjustReorder] = useState('');
  const [adjustLoc, setAdjustLoc] = useState('');
  const [adjustSaving, setAdjustSaving] = useState(false);

  // Record GRN Modal
  const receivablePos = purchaseOrders.filter(
    (p) =>
      p.status !== 'Cancelled' &&
      p.status !== 'Completed' &&
      p.items.some((i) => (i.receivedQuantity ?? 0) < i.quantity),
  );
  const [showGrnModal, setShowGrnModal] = useState(false);
  const [grnPoId, setGrnPoId] = useState(receivablePos[0]?.id ?? '');
  const [grnStatus, setGrnStatus] = useState<'Passed' | 'Partial' | 'Failed'>('Passed');
  const [grnNotes, setGrnNotes] = useState('');
  const [grnLines, setGrnLines] = useState<
    Record<string, { receivedQuantity: number; rejectedQuantity: number }>
  >({});
  const [grnSaving, setGrnSaving] = useState(false);
  const [grnError, setGrnError] = useState<string | null>(null);

  const lowStockItems = inventory.filter((i) => i.stockQuantity <= i.reorderLevel);

  const filteredStock = inventory.filter((item) => {
    const q = searchQuery.trim().toLowerCase();
    return (
      !q ||
      item.sku.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.warehouseLocation.toLowerCase().includes(q)
    );
  });

  const filteredGrns = goodsReceipts.filter((grn) => {
    const q = searchQuery.trim().toLowerCase();
    return (
      !q ||
      grn.grnNumber.toLowerCase().includes(q) ||
      grn.poNumber.toLowerCase().includes(q) ||
      grn.vendorName.toLowerCase().includes(q)
    );
  });

  function openGrnModal() {
    const firstPo = receivablePos[0];
    setGrnPoId(firstPo?.id ?? '');
    const initial: Record<string, { receivedQuantity: number; rejectedQuantity: number }> = {};
    if (firstPo) {
      for (const li of firstPo.items) {
        const remaining = Math.max(0, li.quantity - (li.receivedQuantity ?? 0));
        initial[li.id] = { receivedQuantity: remaining, rejectedQuantity: 0 };
      }
    }
    setGrnLines(initial);
    setGrnStatus('Passed');
    setGrnNotes('');
    setGrnError(null);
    setShowGrnModal(true);
  }

  function handlePoChangeInGrn(nextPoId: string) {
    setGrnPoId(nextPoId);
    const po = purchaseOrders.find((p) => p.id === nextPoId);
    const nextLines: Record<string, { receivedQuantity: number; rejectedQuantity: number }> = {};
    if (po) {
      for (const li of po.items) {
        const remaining = Math.max(0, li.quantity - (li.receivedQuantity ?? 0));
        nextLines[li.id] = { receivedQuantity: remaining, rejectedQuantity: 0 };
      }
    }
    setGrnLines(nextLines);
  }

  async function handleCreateSku(e: React.FormEvent) {
    e.preventDefault();
    setSkuSaving(true);
    setSkuError(null);
    try {
      const res = await fetch('/api/inventory', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          sku: skuCode,
          name: skuName,
          category: skuCategory,
          unit: skuUnit,
          stockQuantity: Number(skuQty) || 0,
          reorderLevel: Number(skuReorder) || 5,
          unitPrice: Number(skuPrice) || 0,
          warehouseLocation: skuLocation,
        }),
      });
      const data = (await res.json()) as InventoryItem & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to add inventory item.');
      setShowSkuModal(false);
      setSkuCode('');
      setSkuName('');
      await onRefreshSnapshot();
      onNotify(`Added SKU ${data.sku} to inventory ledger.`);
    } catch (err) {
      setSkuError(err instanceof Error ? err.message : 'Unable to save SKU.');
    } finally {
      setSkuSaving(false);
    }
  }

  async function handleSaveAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustItem) return;
    setAdjustSaving(true);
    try {
      const res = await fetch(`/api/inventory/${adjustItem.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          stockQuantity: Number(adjustQty),
          reorderLevel: Number(adjustReorder),
          warehouseLocation: adjustLoc,
        }),
      });
      const data = (await res.json()) as InventoryItem & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to adjust stock.');
      setAdjustItem(null);
      await onRefreshSnapshot();
      onNotify(`Updated stock for ${data.sku} (${data.stockQuantity} ${data.unit}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to adjust stock.');
    } finally {
      setAdjustSaving(false);
    }
  }

  async function handleSubmitGrn(e: React.FormEvent) {
    e.preventDefault();
    const selectedPo = purchaseOrders.find((p) => p.id === grnPoId);
    if (!selectedPo) return;
    setGrnSaving(true);
    setGrnError(null);
    try {
      const items = selectedPo.items.map((li) => ({
        lineItemId: li.id,
        receivedQuantity: grnLines[li.id]?.receivedQuantity ?? 0,
        rejectedQuantity: grnLines[li.id]?.rejectedQuantity ?? 0,
      }));
      const res = await fetch('/api/goods-receipts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          poId: selectedPo.id,
          inspectionStatus: grnStatus,
          notes: grnNotes,
          items,
        }),
      });
      const data = (await res.json()) as { grn?: GoodsReceipt; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to record GRN.');
      setShowGrnModal(false);
      await onRefreshSnapshot();
      onNotify(
        `Recorded ${data.grn?.grnNumber ?? 'GRN'} and automatically incremented warehouse inventory.`,
      );
    } catch (err) {
      setGrnError(err instanceof Error ? err.message : 'Unable to record GRN.');
    } finally {
      setGrnSaving(false);
    }
  }

  const selectedGrnPo = purchaseOrders.find((p) => p.id === grnPoId) ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('stock')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              subTab === 'stock'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Stock Levels ({inventory.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('grn')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              subTab === 'grn'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Goods Receipts / GRN ({goodsReceipts.length})
          </button>
        </div>

        {canManageInventory && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSkuModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add SKU
            </button>
            <button
              type="button"
              disabled={receivablePos.length === 0}
              onClick={openGrnModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Record GRN
            </button>
          </div>
        )}
      </div>

      {lowStockItems.length > 0 && (
        <div className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <span>
            <span className="font-semibold">Low Stock Alert ({lowStockItems.length} SKUs):</span>{' '}
            {lowStockItems
              .map((i) => `${i.sku} (${i.stockQuantity}/${i.reorderLevel} ${i.unit})`)
              .join(' · ')}
          </span>
        </div>
      )}

      {subTab === 'stock' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-3">Item Description</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Warehouse Bin</th>
                  <th className="py-3 px-3 text-right">On Hand</th>
                  <th className="py-3 px-3 text-right">Reorder At</th>
                  <th className="py-3 px-3 text-right">Valuation</th>
                  <th className="py-3 px-3">Status</th>
                  {canAdjustStock && <th className="py-3 px-4 text-right">Adjust</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredStock.map((item) => {
                  const isLow = item.stockQuantity <= item.reorderLevel;
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                        {item.sku}
                      </td>
                      <td className="py-3 px-3 text-xs font-medium text-slate-900 dark:text-slate-100">
                        {item.name}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                        {item.category}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-500 dark:text-slate-400">
                        {item.warehouseLocation}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {item.stockQuantity} {item.unit}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-500">
                        {item.reorderLevel} {item.unit}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                        {formatCurrency(item.stockQuantity * item.unitPrice)}
                      </td>
                      <td className="py-3 px-3 text-xs whitespace-nowrap">
                        <span className={getStatusTextClass(isLow ? 'Low Stock' : 'In Stock')}>
                          {isLow ? 'Low Stock' : 'In Stock'}
                        </span>
                      </td>
                      {canAdjustStock && (
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustItem(item);
                              setAdjustQty(String(item.stockQuantity));
                              setAdjustReorder(String(item.reorderLevel));
                              setAdjustLoc(item.warehouseLocation);
                            }}
                            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                            title="Adjust stock"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">GRN Number</th>
                  <th className="py-3 px-3">PO Reference</th>
                  <th className="py-3 px-3">Supplier</th>
                  <th className="py-3 px-3">Received Date</th>
                  <th className="py-3 px-3">Inspection</th>
                  <th className="py-3 px-3">Accepted Items</th>
                  <th className="py-3 px-4">Inspector & Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {filteredGrns.map((grn) => (
                  <tr key={grn.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {grn.grnNumber}
                    </td>
                    <td className="py-3 px-3 font-mono text-blue-700 dark:text-blue-400 whitespace-nowrap">
                      {grn.poNumber}
                    </td>
                    <td className="py-3 px-3 text-slate-800 dark:text-slate-200">
                      {grn.vendorName}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatDate(grn.receivedDate)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className={getStatusTextClass(grn.inspectionStatus)}>
                        {grn.inspectionStatus}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-300">
                      {grn.items
                        .map((i) => `${i.sku}: +${i.acceptedQuantity}${i.rejectedQuantity > 0 ? ` (${i.rejectedQuantity} rej)` : ''}`)
                        .join(', ')}
                    </td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                      <div>{grn.receivedBy}</div>
                      <div>{grn.notes}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Record GRN Modal */}
      {showGrnModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSubmitGrn}
            className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Record Goods Receipt Note (GRN)
              </h3>
              <button
                type="button"
                onClick={() => setShowGrnModal(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              {grnError && (
                <div className="p-3 text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {grnError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Open Purchase Order
                  </label>
                  <select
                    value={grnPoId}
                    onChange={(e) => handlePoChangeInGrn(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    {receivablePos.map((po) => (
                      <option key={po.id} value={po.id}>
                        {po.poNumber} · {po.vendorName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    QA Inspection Status
                  </label>
                  <select
                    value={grnStatus}
                    onChange={(e) => setGrnStatus(e.target.value as 'Passed' | 'Partial' | 'Failed')}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  >
                    <option value="Passed">Passed (All Accepted)</option>
                    <option value="Partial">Partial Delivery / Inspection</option>
                    <option value="Failed">Failed QA</option>
                  </select>
                </div>
              </div>

              {selectedGrnPo && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
                  {selectedGrnPo.items.map((li) => {
                    const remaining = Math.max(0, li.quantity - (li.receivedQuantity ?? 0));
                    return (
                      <div key={li.id} className="p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {li.description}
                          </div>
                          <div className="font-mono text-slate-500">
                            {li.sku} · Pending {remaining} of {li.quantity} {li.unit}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div>
                            <div className="text-[10px] text-slate-400">Received</div>
                            <input
                              type="number"
                              min={0}
                              max={remaining}
                              value={grnLines[li.id]?.receivedQuantity ?? 0}
                              onChange={(e) =>
                                setGrnLines((prev) => ({
                                  ...prev,
                                  [li.id]: {
                                    receivedQuantity: Number(e.target.value),
                                    rejectedQuantity: prev[li.id]?.rejectedQuantity ?? 0,
                                  },
                                }))
                              }
                              className="w-16 px-2 py-1 text-right font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                            />
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400">Rejected</div>
                            <input
                              type="number"
                              min={0}
                              max={grnLines[li.id]?.receivedQuantity ?? 0}
                              value={grnLines[li.id]?.rejectedQuantity ?? 0}
                              onChange={(e) =>
                                setGrnLines((prev) => ({
                                  ...prev,
                                  [li.id]: {
                                    receivedQuantity: prev[li.id]?.receivedQuantity ?? 0,
                                    rejectedQuantity: Number(e.target.value),
                                  },
                                }))
                              }
                              className="w-16 px-2 py-1 text-right font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Inspection Remarks & Bay Location
                </label>
                <input
                  type="text"
                  value={grnNotes}
                  onChange={(e) => setGrnNotes(e.target.value)}
                  placeholder="e.g. Packaging intact, serial tags scanned at Receiving Bay B"
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGrnModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={grnSaving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {grnSaving ? 'Recording...' : 'Confirm GRN & Update Stock'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add SKU Modal */}
      {showSkuModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateSku}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Add Inventory SKU</h3>
              <button
                type="button"
                onClick={() => setShowSkuModal(false)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3 text-xs">
              {skuError && (
                <div className="p-2.5 text-red-800 bg-red-50 border border-red-200 rounded">
                  {skuError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">SKU Code</label>
                  <input
                    type="text"
                    value={skuCode}
                    onChange={(e) => setSkuCode(e.target.value.toUpperCase())}
                    required
                    className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Category</label>
                  <input
                    type="text"
                    value={skuCategory}
                    onChange={(e) => setSkuCategory(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Item Name</label>
                <input
                  type="text"
                  value={skuName}
                  onChange={(e) => setSkuName(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium mb-1">Initial Qty</label>
                  <input
                    type="number"
                    min="0"
                    value={skuQty}
                    onChange={(e) => setSkuQty(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Reorder Level</label>
                  <input
                    type="number"
                    min="0"
                    value={skuReorder}
                    onChange={(e) => setSkuReorder(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Unit</label>
                  <input
                    type="text"
                    value={skuUnit}
                    onChange={(e) => setSkuUnit(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Unit Cost (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={skuPrice}
                    onChange={(e) => setSkuPrice(e.target.value)}
                    className="w-full px-2.5 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Warehouse Bin</label>
                  <input
                    type="text"
                    value={skuLocation}
                    onChange={(e) => setSkuLocation(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSkuModal(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={skuSaving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg cursor-pointer"
              >
                {skuSaving ? 'Saving...' : 'Save SKU'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Adjust Stock Modal */}
      {adjustItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSaveAdjust}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Adjust Stock · {adjustItem.sku}</h3>
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Physical Stock Quantity</label>
                <input
                  type="number"
                  min="0"
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Minimum Reorder Level</label>
                <input
                  type="number"
                  min="0"
                  value={adjustReorder}
                  onChange={(e) => setAdjustReorder(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Warehouse Location</label>
                <input
                  type="text"
                  value={adjustLoc}
                  onChange={(e) => setAdjustLoc(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adjustSaving}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg cursor-pointer"
              >
                {adjustSaving ? 'Saving...' : 'Update Stock'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
