package com.meridian.procurement.dto;

import jakarta.validation.constraints.NotBlank;
import java.math.BigDecimal;
import java.util.Map;

public final class PurchaseOrderDtos {
    private PurchaseOrderDtos() {}

    public record ReceiveAndMatchRequest(
        Map<String, Integer> receivedQuantities,
        BigDecimal invoicedAmount,
        @NotBlank String invoiceReference
    ) {}
}
