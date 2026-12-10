package com.meridian.procurement.controller;

import com.meridian.procurement.dto.EnterpriseModuleDtos.VendorRequest;
import com.meridian.procurement.dto.EnterpriseModuleDtos.VendorStatusRequest;
import com.meridian.procurement.entity.DepartmentBudget;
import com.meridian.procurement.entity.UserAccount;
import com.meridian.procurement.entity.Vendor;
import com.meridian.procurement.entity.VendorContract;
import com.meridian.procurement.service.EnterpriseOperationsService;
import com.meridian.procurement.service.ProcurementService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class VendorContractController {

    private final ProcurementService procurementService;
    private final EnterpriseOperationsService enterpriseService;

    public VendorContractController(
        ProcurementService procurementService,
        EnterpriseOperationsService enterpriseService
    ) {
        this.procurementService = procurementService;
        this.enterpriseService = enterpriseService;
    }

    @GetMapping("/vendors")
    public List<Vendor> listVendors(@AuthenticationPrincipal UserAccount actor) {
        return enterpriseService.listVendors(actor);
    }

    @PostMapping("/vendors")
    @PreAuthorize("hasAnyRole('ADMIN','BUYER')")
    public Vendor createVendor(
        @AuthenticationPrincipal UserAccount actor,
        @Valid @RequestBody VendorRequest req
    ) {
        return enterpriseService.saveVendor(actor, null, req);
    }

    @PutMapping("/vendors/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','BUYER')")
    public Vendor updateVendor(
        @AuthenticationPrincipal UserAccount actor,
        @PathVariable String id,
        @Valid @RequestBody VendorRequest req
    ) {
        return enterpriseService.saveVendor(actor, id, req);
    }

    @PatchMapping("/vendors/{id}/status")
    @PreAuthorize("hasAnyRole('ADMIN','BUYER')")
    public Vendor updateVendorStatus(
        @AuthenticationPrincipal UserAccount actor,
        @PathVariable String id,
        @Valid @RequestBody VendorStatusRequest req
    ) {
        return enterpriseService.updateVendorStatus(actor, id, req.status());
    }

    @DeleteMapping("/vendors/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, Boolean> deleteVendor(
        @AuthenticationPrincipal UserAccount actor,
        @PathVariable String id
    ) {
        enterpriseService.deleteVendor(actor, id);
        return Map.of("deleted", true);
    }

    @GetMapping("/contracts")
    public List<VendorContract> listContracts() {
        return procurementService.listContracts();
    }

    @GetMapping("/budgets")
    public List<DepartmentBudget> listBudgets() {
        return procurementService.listBudgets();
    }
}
