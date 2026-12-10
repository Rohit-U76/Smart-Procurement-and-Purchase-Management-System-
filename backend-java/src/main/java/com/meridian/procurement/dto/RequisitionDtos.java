package com.meridian.procurement.dto;

import com.meridian.procurement.enums.PriorityLevel;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Positive;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public final class RequisitionDtos {
    private RequisitionDtos() {}

    public record LineItemRequest(
        @NotBlank String sku,
        @NotBlank String description,
        String category,
        @Positive int quantity,
        String unit,
        BigDecimal unitPrice,
        LocalDate requiredDate
    ) {}

    public record CreateRequisitionRequest(
        @NotBlank String title,
        @NotBlank String department,
        String preferredVendorId,
        PriorityLevel priority,
        LocalDate neededBy,
        String justification,
        boolean submitImmediately,
        @NotEmpty @Valid List<LineItemRequest> items
    ) {}

    public record RequisitionActionRequest(
        @NotBlank String action,
        String note,
        boolean budgetExceptionApproved
    ) {}
}
