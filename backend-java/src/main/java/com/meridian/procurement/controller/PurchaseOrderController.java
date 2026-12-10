package com.meridian.procurement.controller;

import com.meridian.procurement.dto.EnterpriseModuleDtos.DispatchPoRequest;
import com.meridian.procurement.dto.PurchaseOrderDtos.ReceiveAndMatchRequest;
import com.meridian.procurement.entity.PurchaseOrder;
import com.meridian.procurement.entity.UserAccount;
import com.meridian.procurement.service.EnterpriseOperationsService;
import com.meridian.procurement.service.ProcurementService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/purchase-orders")
public class PurchaseOrderController {

    private final ProcurementService procurementService;
    private final EnterpriseOperationsService enterpriseService;

    public PurchaseOrderController(
        ProcurementService procurementService,
        EnterpriseOperationsService enterpriseService
    ) {
        this.procurementService = procurementService;
        this.enterpriseService = enterpriseService;
    }

    @GetMapping
    public List<PurchaseOrder> listAll() {
        return procurementService.listPurchaseOrders();
    }

    @PostMapping("/{id}/send")
    @PreAuthorize("hasAnyRole('ADMIN','BUYER')")
    public PurchaseOrder dispatch(
        @AuthenticationPrincipal UserAccount actor,
        @PathVariable String id,
        @Valid @RequestBody DispatchPoRequest req
    ) {
        return enterpriseService.dispatchPurchaseOrder(actor, id, req);
    }

    @PatchMapping("/{id}/receive")
    @PreAuthorize("hasAnyRole('ADMIN','INVENTORY','FINANCE','BUYER')")
    public PurchaseOrder receiveAndMatch(
        @AuthenticationPrincipal UserAccount actor,
        @PathVariable String id,
        @Valid @RequestBody ReceiveAndMatchRequest req
    ) {
        return procurementService.receiveAndMatch(actor, id, req);
    }

    @PatchMapping("/{id}/cancel")
    @PreAuthorize("hasAnyRole('ADMIN','BUYER')")
    public PurchaseOrder cancel(
        @AuthenticationPrincipal UserAccount actor,
        @PathVariable String id
    ) {
        return enterpriseService.cancelPurchaseOrder(actor, id);
    }
}
