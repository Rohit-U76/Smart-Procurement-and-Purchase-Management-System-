package com.meridian.procurement.controller;

import com.meridian.procurement.dto.EnterpriseModuleDtos.*;
import com.meridian.procurement.entity.*;
import com.meridian.procurement.service.EnterpriseOperationsService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class EnterpriseOperationsController {

    private final EnterpriseOperationsService service;

    public EnterpriseOperationsController(EnterpriseOperationsService service) {
        this.service = service;
    }

    @GetMapping("/quotations")
    public List<QuotationComparison> listQuotations() {
        return service.listQuotations();
    }

    @PostMapping("/quotations")
    @PreAuthorize("hasAnyRole('ADMIN','BUYER')")
    public QuotationComparison createQuotation(
        @AuthenticationPrincipal UserAccount actor,
        @Valid @RequestBody CreateQuotationRequest req
    ) {
        return service.createQuotation(actor, req);
    }

    @PatchMapping("/quotations/{id}/select")
    @PreAuthorize("hasAnyRole('ADMIN','BUYER','APPROVER')")
    public QuotationComparison awardQuotation(
        @AuthenticationPrincipal UserAccount actor,
        @PathVariable String id,
        @Valid @RequestBody AwardQuotationRequest req
    ) {
        return service.awardQuotation(actor, id, req);
    }

    @GetMapping("/inventory")
    public List<InventoryItem> listInventory() {
        return service.listInventory();
    }

    @PostMapping("/inventory")
    @PreAuthorize("hasAnyRole('ADMIN','INVENTORY','BUYER')")
    public InventoryItem saveInventory(
        @AuthenticationPrincipal UserAccount actor,
        @Valid @RequestBody InventoryItemRequest req
    ) {
        return service.upsertInventory(actor, req);
    }

    @GetMapping("/goods-receipts")
    public List<GoodsReceipt> listGoodsReceipts() {
        return service.listGoodsReceipts();
    }

    @PostMapping("/goods-receipts")
    @PreAuthorize("hasAnyRole('ADMIN','INVENTORY','BUYER')")
    public GoodsReceipt recordGoodsReceipt(
        @AuthenticationPrincipal UserAccount actor,
        @Valid @RequestBody CreateGoodsReceiptRequest req
    ) {
        return service.recordGoodsReceipt(actor, req);
    }

    @GetMapping("/invoices")
    public List<VendorInvoice> listInvoices() {
        return service.listInvoices();
    }

    @PostMapping("/invoices")
    @PreAuthorize("hasAnyRole('ADMIN','FINANCE','BUYER')")
    public VendorInvoice createInvoice(
        @AuthenticationPrincipal UserAccount actor,
        @Valid @RequestBody CreateInvoiceRequest req
    ) {
        return service.createInvoice(actor, req);
    }

    @PostMapping("/invoices/{id}/payments")
    @PreAuthorize("hasAnyRole('ADMIN','FINANCE')")
    public VendorInvoice recordPayment(
        @AuthenticationPrincipal UserAccount actor,
        @PathVariable String id,
        @Valid @RequestBody RecordPaymentRequest req
    ) {
        return service.recordPayment(actor, id, req);
    }
}
