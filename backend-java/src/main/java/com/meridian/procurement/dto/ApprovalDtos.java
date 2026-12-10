package com.meridian.procurement.dto;

import com.meridian.procurement.enums.UserRole;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public final class ApprovalDtos {
    private ApprovalDtos() {}

    public record ApprovalRuleRequest(
        String id,
        @NotBlank String name,
        @NotNull BigDecimal minAmount,
        BigDecimal maxAmount,
        @NotEmpty List<UserRole> requiredRoles
    ) {}

    public record SaveApprovalRulesRequest(
        @NotEmpty List<ApprovalRuleRequest> rules
    ) {}

    public record CreateDelegationRequest(
        @NotBlank String toUserId,
        @NotNull LocalDate validUntil
    ) {}
}
