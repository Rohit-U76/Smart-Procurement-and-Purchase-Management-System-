package com.meridian.procurement.dto;

import com.meridian.procurement.enums.VendorStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public final class EnterpriseModuleDtos {
    private EnterpriseModuleDtos() {}

    public record VendorRequest(
        @NotBlank String name,
        String category,
        String specialization,
        @NotBlank String contactName,
        @NotBlank String contactEmail,
        String phone,
        String address,
        String paymentTerms,
        String gstin,
        String pan,
        String bankAccountName,
        String bankAccountNumber,
        String bankIfsc,
        String bankName,
        Integer leadTimeDays,
        VendorStatus status
    ) {}

    public record VendorStatusRequest(@NotNull VendorStatus status) {}

    public record QuoteBidRequest(
        @NotBlank String vendorName,
        @NotNull BigDecimal unitPrice,
        Integer quantity,
        BigDecimal discountAmount,
        Double gstRate,
        BigDecimal shippingCost,
        Integer deliveryDays,
        String warranty,
        Double qualityScore,
        String paymentTerms,
        String notes
    ) {}

    public record CreateQuotationRequest(
        @NotBlank String title,
        String department,
        String requisitionId,
        @NotEmpty List<QuoteBidRequest> bids
    ) {}

    public record AwardQuotationRequest(
        @NotBlank String selectedVendorName,
        @NotBlank String selectionReason
    ) {}

    public record DispatchPoRequest(@NotBlank String recipientEmail, String message) {}

    public record InventoryItemRequest(
        @NotBlank String sku,
        @NotBlank String name,
        String category,
        String unit,
        Integer stockQuantity,
        Integer reorderLevel,
        BigDecimal unitPrice,
        String warehouseLocation
    ) {}

    public record GoodsReceiptLineRequest(
        @NotBlank String sku,
        String description,
        int orderedQty,
        int receivedQty,
        int damagedQty,
        String remarks
    ) {}

    public record CreateGoodsReceiptRequest(
        @NotBlank String poId,
        String qualityStatus,
        String notes,
        @NotEmpty List<GoodsReceiptLineRequest> items
    ) {}

    public record CreateInvoiceRequest(
        @NotBlank String invoiceNumber,
        @NotBlank String poId,
        String grnNumber,
        @NotNull BigDecimal subtotal,
        BigDecimal gstAmount,
        LocalDate dueDate
    ) {}

    public record RecordPaymentRequest(
        @NotNull BigDecimal amount,
        @NotBlank String method,
        String transactionRef,
        LocalDate paidDate
    ) {}
}
