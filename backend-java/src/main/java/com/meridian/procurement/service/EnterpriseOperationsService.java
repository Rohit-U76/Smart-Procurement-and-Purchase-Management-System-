package com.meridian.procurement.service;

import com.meridian.procurement.dto.EnterpriseModuleDtos.*;
import com.meridian.procurement.entity.*;
import com.meridian.procurement.enums.*;
import com.meridian.procurement.exception.ResourceNotFoundException;
import com.meridian.procurement.repository.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class EnterpriseOperationsService {

    private final VendorRepository vendorRepository;
    private final QuotationComparisonRepository quotationRepository;
    private final PurchaseOrderRepository purchaseOrderRepository;
    private final InventoryItemRepository inventoryRepository;
    private final GoodsReceiptRepository goodsReceiptRepository;
    private final VendorInvoiceRepository invoiceRepository;
    private final DepartmentBudgetRepository budgetRepository;
    private final AuditLogRepository auditLogRepository;

    public EnterpriseOperationsService(
        VendorRepository vendorRepository,
        QuotationComparisonRepository quotationRepository,
        PurchaseOrderRepository purchaseOrderRepository,
        InventoryItemRepository inventoryRepository,
        GoodsReceiptRepository goodsReceiptRepository,
        VendorInvoiceRepository invoiceRepository,
        DepartmentBudgetRepository budgetRepository,
        AuditLogRepository auditLogRepository
    ) {
        this.vendorRepository = vendorRepository;
        this.quotationRepository = quotationRepository;
        this.purchaseOrderRepository = purchaseOrderRepository;
        this.inventoryRepository = inventoryRepository;
        this.goodsReceiptRepository = goodsReceiptRepository;
        this.invoiceRepository = invoiceRepository;
        this.budgetRepository = budgetRepository;
        this.auditLogRepository = auditLogRepository;
    }

    // --- Module 4: Vendor Management with Role-Based Bank Masking ---
    public List<Vendor> listVendors(UserAccount actor) {
        boolean canViewBank = actor != null && (actor.getRole() == UserRole.ADMIN
            || actor.getRole() == UserRole.FINANCE
            || actor.getRole() == UserRole.BUYER);
        return vendorRepository.findAll().stream().map(v -> {
            if (!canViewBank && v.getBankAccountNumber() != null && v.getBankAccountNumber().length() > 4) {
                v.setBankAccountNumber("XXXX-XXXX-" + v.getBankAccountNumber().substring(v.getBankAccountNumber().length() - 4));
                v.setBankIfsc("RESTRICTED");
            }
            return v;
        }).toList();
    }

    @Transactional
    public Vendor saveVendor(UserAccount actor, String id, VendorRequest req) {
        Vendor v = id != null
            ? vendorRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Vendor not found."))
            : new Vendor();
        if (id == null) {
            v.setCode("VND-" + (100 + vendorRepository.count() + 1));
        }
        v.setName(req.name().trim());
        v.setCategory(req.category());
        v.setSpecialization(req.specialization());
        v.setContactName(req.contactName().trim());
        v.setContactEmail(req.contactEmail().trim());
        v.setPhone(req.phone());
        v.setAddress(req.address());
        v.setPaymentTerms(req.paymentTerms() != null ? req.paymentTerms() : "Net 30");
        v.setGstin(req.gstin());
        v.setPan(req.pan());
        v.setBankAccountName(req.bankAccountName());
        v.setBankAccountNumber(req.bankAccountNumber());
        v.setBankIfsc(req.bankIfsc());
        v.setBankName(req.bankName());
        v.setLeadTimeDays(req.leadTimeDays() != null ? req.leadTimeDays() : 7);
        v.setStatus(req.status() != null ? req.status() : VendorStatus.ACTIVE);
        Vendor saved = vendorRepository.save(v);
        audit(actor, "Vendor", saved.getCode(), id == null ? "Onboarded Vendor" : "Updated Vendor", saved.getStatus().name());
        return saved;
    }

    @Transactional
    public Vendor updateVendorStatus(UserAccount actor, String id, VendorStatus status) {
        Vendor v = vendorRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Vendor not found."));
        v.setStatus(status);
        Vendor saved = vendorRepository.save(v);
        audit(actor, "Vendor", saved.getCode(), "Changed Vendor Status", status.name());
        return saved;
    }

    @Transactional
    public void deleteVendor(UserAccount actor, String id) {
        Vendor v = vendorRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Vendor not found."));
        boolean hasOpenOrders = purchaseOrderRepository.findAll().stream()
            .anyMatch(po -> po.getVendor() != null && id.equals(po.getVendor().getId())
                && po.getStatus() != PurchaseOrderStatus.CANCELLED
                && po.getStatus() != PurchaseOrderStatus.COMPLETED);
        if (hasOpenOrders) {
            throw new IllegalStateException("Cannot delete vendor with active purchase orders.");
        }
        vendorRepository.delete(v);
        audit(actor, "Vendor", v.getCode(), "Deleted Vendor", v.getName());
    }

    // --- Module 5: Smart Quotation Comparison ---
    public List<QuotationComparison> listQuotations() {
        return quotationRepository.findAll();
    }

    @Transactional
    public QuotationComparison createQuotation(UserAccount actor, CreateQuotationRequest req) {
        QuotationComparison qc = new QuotationComparison();
        qc.setRfqNumber("RFQ-2026-" + (100 + quotationRepository.count() + 1));
        qc.setTitle(req.title().trim());
        qc.setDepartment(req.department());
        qc.setRequisitionId(req.requisitionId());
        qc.setStatus("Open");

        for (QuoteBidRequest b : req.bids()) {
            VendorQuoteBid bid = new VendorQuoteBid();
            bid.setComparison(qc);
            bid.setVendorName(b.vendorName().trim());
            int qty = b.quantity() != null && b.quantity() > 0 ? b.quantity() : 1;
            bid.setQuantity(qty);
            bid.setUnitPrice(b.unitPrice());
            BigDecimal discount = b.discountAmount() != null ? b.discountAmount() : BigDecimal.ZERO;
            bid.setDiscountAmount(discount);
            double gstRate = b.gstRate() != null ? b.gstRate() : 18.0;
            bid.setGstRate(gstRate);
            BigDecimal shipping = b.shippingCost() != null ? b.shippingCost() : BigDecimal.ZERO;
            bid.setShippingCost(shipping);

            BigDecimal base = b.unitPrice().multiply(BigDecimal.valueOf(qty)).subtract(discount).max(BigDecimal.ZERO);
            BigDecimal tax = base.multiply(BigDecimal.valueOf(gstRate / 100.0));
            bid.setTotalPrice(base.add(tax).add(shipping).setScale(2, RoundingMode.HALF_UP));
            bid.setDeliveryDays(b.deliveryDays() != null ? b.deliveryDays() : 7);
            bid.setWarranty(b.warranty());
            bid.setQualityScore(b.qualityScore() != null ? b.qualityScore() : 4.5);
            bid.setPaymentTerms(b.paymentTerms());
            bid.setNotes(b.notes());
            qc.getBids().add(bid);
        }

        BigDecimal minTotal = qc.getBids().stream()
            .map(VendorQuoteBid::getTotalPrice)
            .min(Comparator.naturalOrder())
            .orElse(BigDecimal.ONE);
        int minDays = qc.getBids().stream()
            .mapToInt(VendorQuoteBid::getDeliveryDays)
            .min()
            .orElse(1);

        for (VendorQuoteBid bid : qc.getBids()) {
            double priceRatio = bid.getTotalPrice().compareTo(BigDecimal.ZERO) > 0
                ? minTotal.divide(bid.getTotalPrice(), 4, RoundingMode.HALF_UP).doubleValue()
                : 1.0;
            double speedRatio = bid.getDeliveryDays() > 0 ? (double) minDays / bid.getDeliveryDays() : 1.0;
            double qualityRatio = Math.min(1.0, bid.getQualityScore() / 5.0);
            double composite = Math.round((priceRatio * 55.0 + speedRatio * 25.0 + qualityRatio * 20.0) * 10.0) / 10.0;
            bid.setEvaluatedScore(composite);
        }

        QuotationComparison saved = quotationRepository.save(qc);
        audit(actor, "Quotation", saved.getRfqNumber(), "Created Quotation Matrix", saved.getBids().size() + " bids");
        return saved;
    }

    @Transactional
    public QuotationComparison awardQuotation(UserAccount actor, String id, AwardQuotationRequest req) {
        QuotationComparison qc = quotationRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Quotation not found."));
        qc.setSelectedVendorName(req.selectedVendorName().trim());
        qc.setSelectionReason(req.selectionReason().trim());
        qc.setStatus("Awarded");
        QuotationComparison saved = quotationRepository.save(qc);
        audit(actor, "Quotation", saved.getRfqNumber(), "Awarded Vendor", req.selectedVendorName());
        return saved;
    }

    // --- Module 6: PO Dispatch & Cancellation ---
    @Transactional
    public PurchaseOrder dispatchPurchaseOrder(UserAccount actor, String id, DispatchPoRequest req) {
        PurchaseOrder po = purchaseOrderRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Purchase order not found."));
        if (po.getStatus() == PurchaseOrderStatus.CANCELLED) {
            throw new IllegalStateException("Cancelled POs cannot be dispatched.");
        }
        po.setStatus(PurchaseOrderStatus.SENT_TO_VENDOR);
        po.setLastDispatchedAt(Instant.now());
        po.setLastDispatchedTo(req.recipientEmail().trim());
        PurchaseOrder saved = purchaseOrderRepository.save(po);
        audit(actor, "PurchaseOrder", saved.getPoNumber(), "Dispatched PO Email", req.recipientEmail());
        return saved;
    }

    @Transactional
    public PurchaseOrder cancelPurchaseOrder(UserAccount actor, String id) {
        PurchaseOrder po = purchaseOrderRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Purchase order not found."));
        if (po.getStatus() == PurchaseOrderStatus.RECEIVED || po.getStatus() == PurchaseOrderStatus.COMPLETED) {
            throw new IllegalStateException("Delivered POs cannot be cancelled.");
        }
        po.setStatus(PurchaseOrderStatus.CANCELLED);
        budgetRepository.findByDepartment(po.getDepartment()).ifPresent(b -> {
            b.setCommittedSpend(b.getCommittedSpend().subtract(po.getTotalAmount()).max(BigDecimal.ZERO));
            budgetRepository.save(b);
        });
        PurchaseOrder saved = purchaseOrderRepository.save(po);
        audit(actor, "PurchaseOrder", saved.getPoNumber(), "Cancelled PO", "Budget released");
        return saved;
    }

    // --- Module 9: Inventory & Goods Receipts ---
    public List<InventoryItem> listInventory() {
        return inventoryRepository.findAll();
    }

    public List<GoodsReceipt> listGoodsReceipts() {
        return goodsReceiptRepository.findAll();
    }

    @Transactional
    public InventoryItem upsertInventory(UserAccount actor, InventoryItemRequest req) {
        InventoryItem item = inventoryRepository.findBySkuIgnoreCase(req.sku().trim()).orElse(new InventoryItem());
        item.setSku(req.sku().trim().toUpperCase());
        item.setName(req.name().trim());
        item.setCategory(req.category() != null ? req.category() : "General");
        item.setUnit(req.unit() != null ? req.unit() : "Unit");
        item.setStockQuantity(req.stockQuantity() != null ? req.stockQuantity() : 0);
        item.setReorderLevel(req.reorderLevel() != null ? req.reorderLevel() : 5);
        item.setUnitPrice(req.unitPrice() != null ? req.unitPrice() : BigDecimal.ZERO);
        item.setWarehouseLocation(req.warehouseLocation());
        item.setLastRestockedDate(LocalDate.now());
        InventoryItem saved = inventoryRepository.save(item);
        audit(actor, "Inventory", saved.getSku(), "Saved Inventory SKU", "Qty " + saved.getStockQuantity());
        return saved;
    }

    @Transactional
    public GoodsReceipt recordGoodsReceipt(UserAccount actor, CreateGoodsReceiptRequest req) {
        PurchaseOrder po = purchaseOrderRepository.findById(req.poId())
            .orElseThrow(() -> new ResourceNotFoundException("Purchase order not found."));

        GoodsReceipt grn = new GoodsReceipt();
        grn.setGrnNumber("GRN-2026-" + (100 + goodsReceiptRepository.count() + 1));
        grn.setPoId(po.getId());
        grn.setPoNumber(po.getPoNumber());
        grn.setVendorName(po.getVendor() != null ? po.getVendor().getName() : "Vendor");
        grn.setReceivedBy(actor.getFullName());
        grn.setQualityStatus(req.qualityStatus() != null ? req.qualityStatus() : "Passed");
        grn.setNotes(req.notes());

        for (GoodsReceiptLineRequest line : req.items()) {
            GoodsReceiptItem gi = new GoodsReceiptItem();
            gi.setGoodsReceipt(grn);
            gi.setSku(line.sku().trim());
            gi.setDescription(line.description());
            gi.setOrderedQty(line.orderedQty());
            gi.setReceivedQty(Math.max(0, line.receivedQty()));
            gi.setDamagedQty(Math.max(0, line.damagedQty()));
            gi.setRemarks(line.remarks());
            grn.getItems().add(gi);

            int accepted = Math.max(0, line.receivedQty() - line.damagedQty());
            if (accepted > 0) {
                InventoryItem inv = inventoryRepository.findBySkuIgnoreCase(line.sku().trim()).orElseGet(() -> {
                    InventoryItem created = new InventoryItem();
                    created.setSku(line.sku().trim().toUpperCase());
                    created.setName(line.description() != null ? line.description() : line.sku().trim());
                    created.setCategory("Procured Stock");
                    created.setReorderLevel(5);
                    return created;
                });
                inv.setStockQuantity(inv.getStockQuantity() + accepted);
                inv.setLastRestockedDate(LocalDate.now());
                inventoryRepository.save(inv);
            }
        }

        po.setStatus(PurchaseOrderStatus.RECEIVED);
        purchaseOrderRepository.save(po);
        GoodsReceipt saved = goodsReceiptRepository.save(grn);
        audit(actor, "GoodsReceipt", saved.getGrnNumber(), "Recorded GRN & Stock Intake", po.getPoNumber());
        return saved;
    }

    // --- Module 10: Invoices & Payments ---
    public List<VendorInvoice> listInvoices() {
        return invoiceRepository.findAll();
    }

    @Transactional
    public VendorInvoice createInvoice(UserAccount actor, CreateInvoiceRequest req) {
        PurchaseOrder po = purchaseOrderRepository.findById(req.poId())
            .orElseThrow(() -> new ResourceNotFoundException("Purchase order not found."));
        BigDecimal gst = req.gstAmount() != null ? req.gstAmount() : BigDecimal.ZERO;
        BigDecimal total = req.subtotal().add(gst).setScale(2, RoundingMode.HALF_UP);
        boolean matched = total.subtract(po.getTotalAmount()).abs().compareTo(new BigDecimal("10.00")) <= 0;

        VendorInvoice inv = new VendorInvoice();
        inv.setInvoiceNumber(req.invoiceNumber().trim());
        inv.setPoId(po.getId());
        inv.setPoNumber(po.getPoNumber());
        inv.setVendorId(po.getVendor() != null ? po.getVendor().getId() : null);
        inv.setVendorName(po.getVendor() != null ? po.getVendor().getName() : "Vendor");
        inv.setGrnNumber(req.grnNumber());
        inv.setSubtotal(req.subtotal());
        inv.setGstAmount(gst);
        inv.setTotalAmount(total);
        inv.setDueDate(req.dueDate() != null ? req.dueDate() : LocalDate.now().plusDays(30));
        inv.setMatchStatus(matched ? "3-Way Matched" : "Discrepancy");
        inv.setDiscrepancyNote(matched ? null : "Invoice total differs from PO total ₹" + po.getTotalAmount());

        VendorInvoice saved = invoiceRepository.save(inv);
        audit(actor, "Invoice", saved.getInvoiceNumber(), "Logged Vendor Invoice", saved.getMatchStatus());
        return saved;
    }

    @Transactional
    public VendorInvoice recordPayment(UserAccount actor, String invoiceId, RecordPaymentRequest req) {
        VendorInvoice inv = invoiceRepository.findById(invoiceId)
            .orElseThrow(() -> new ResourceNotFoundException("Invoice not found."));
        BigDecimal newPaid = inv.getPaidAmount().add(req.amount());
        if (newPaid.compareTo(inv.getTotalAmount()) > 0) {
            throw new IllegalArgumentException("Payment exceeds outstanding invoice balance.");
        }
        PaymentRecord rec = new PaymentRecord();
        rec.setInvoice(inv);
        rec.setAmount(req.amount());
        rec.setMethod(req.method());
        rec.setTransactionRef(req.transactionRef());
        rec.setPaidDate(req.paidDate() != null ? req.paidDate() : LocalDate.now());
        rec.setRecordedBy(actor.getFullName());
        inv.getPayments().add(rec);

        inv.setPaidAmount(newPaid);
        inv.setPaymentStatus(newPaid.compareTo(inv.getTotalAmount()) >= 0 ? "Paid" : "Partially Paid");
        VendorInvoice saved = invoiceRepository.save(inv);
        audit(actor, "Payment", saved.getInvoiceNumber(), "Recorded Payment", "₹" + req.amount());
        return saved;
    }

    private void audit(UserAccount actor, String entityType, String entityId, String action, String value) {
        if (actor == null) return;
        AuditLog log = new AuditLog();
        log.setActorId(actor.getId());
        log.setActorName(actor.getFullName());
        log.setActorRole(actor.getRole());
        log.setEntityType(entityType);
        log.setEntityId(entityId);
        log.setAction(action);
        log.setNewValue(value);
        auditLogRepository.save(log);
    }
}
