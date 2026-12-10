package com.meridian.procurement.controller;

import com.meridian.procurement.dto.ApprovalDtos.CreateDelegationRequest;
import com.meridian.procurement.dto.ApprovalDtos.SaveApprovalRulesRequest;
import com.meridian.procurement.entity.ApprovalDelegation;
import com.meridian.procurement.entity.ApprovalRule;
import com.meridian.procurement.entity.UserAccount;
import com.meridian.procurement.service.ApprovalWorkflowService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class ApprovalRuleController {

    private final ApprovalWorkflowService workflowService;

    public ApprovalRuleController(ApprovalWorkflowService workflowService) {
        this.workflowService = workflowService;
    }

    @GetMapping("/approval-rules")
    public Map<String, List<ApprovalRule>> listRules() {
        return Map.of("rules", workflowService.listRules());
    }

    @PutMapping("/approval-rules")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, List<ApprovalRule>> saveRules(
        @Valid @RequestBody SaveApprovalRulesRequest req
    ) {
        return Map.of("rules", workflowService.replaceRules(req.rules()));
    }

    @PostMapping("/delegations")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN','APPROVER','BUYER','FINANCE')")
    public ApprovalDelegation createDelegation(
        @AuthenticationPrincipal UserAccount actor,
        @Valid @RequestBody CreateDelegationRequest req
    ) {
        return workflowService.createDelegation(actor, req);
    }

    @DeleteMapping("/delegations/{id}")
    public Map<String, Boolean> revokeDelegation(
        @AuthenticationPrincipal UserAccount actor,
        @PathVariable String id
    ) {
        workflowService.revokeDelegation(actor, id);
        return Map.of("revoked", true);
    }
}
