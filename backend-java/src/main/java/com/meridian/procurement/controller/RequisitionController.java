package com.meridian.procurement.controller;

import com.meridian.procurement.dto.RequisitionDtos.CreateRequisitionRequest;
import com.meridian.procurement.dto.RequisitionDtos.RequisitionActionRequest;
import com.meridian.procurement.entity.Requisition;
import com.meridian.procurement.entity.UserAccount;
import com.meridian.procurement.service.ProcurementService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/requisitions")
public class RequisitionController {

    private final ProcurementService procurementService;

    public RequisitionController(ProcurementService procurementService) {
        this.procurementService = procurementService;
    }

    @GetMapping
    public List<Requisition> listAll() {
        return procurementService.listRequisitions();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Requisition create(
        @AuthenticationPrincipal UserAccount actor,
        @Valid @RequestBody CreateRequisitionRequest req
    ) {
        return procurementService.createRequisition(actor, req);
    }

    @PatchMapping("/{id}/action")
    public Requisition handleAction(
        @AuthenticationPrincipal UserAccount actor,
        @PathVariable String id,
        @Valid @RequestBody RequisitionActionRequest req
    ) {
        return procurementService.handleRequisitionAction(actor, id, req);
    }
}
