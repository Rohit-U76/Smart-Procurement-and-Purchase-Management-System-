package com.meridian.procurement.service;

import com.meridian.procurement.dto.PurchaseOrderDtos.ReceiveAndMatchRequest;
import com.meridian.procurement.dto.RequisitionDtos.CreateRequisitionRequest;
import com.meridian.procurement.dto.RequisitionDtos.LineItemRequest;
import com.meridian.procurement.dto.RequisitionDtos.RequisitionActionRequest;
import com.meridian.procurement.entity.*;
import com.meridian.procurement.enums.*;
import com.meridian.procurement.exception.BudgetExceededException;
import com.meridian.procurement.exception.ResourceNotFoundException;
import com.meridian.procurement.exception.UnauthorizedActionException;
import com.meridian.procurement.repository.*;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProcurementService {

    private static final BigDecimal GST_RATE = new BigDecimal("0.18");

    private final RequisitionRepository requisitionRepository;
    private final PurchaseOrderRepository purchaseOrderRepository;
    private final VendorRepository vendorRepository;
    private final VendorContractRepository contractRepository;
    private final DepartmentBudgetRepository budgetRepository;
    private final AuditLogRepository auditLogRepository;
    private final AppNotificationRepository notificationRepository;
    private final ApprovalWorkflowService approvalWorkflowService;

    public ProcurementService(
        RequisitionRepository requisitionRepository,
        PurchaseOrderRepository purchaseOrderRepository,
        VendorRepository vendorRepository,
        VendorContractRepository contractRepository,
        DepartmentBudgetRepository budgetRepository,
        AuditLogRepository auditLogRepository,
        AppNotificationRepository notificationRepository,
        ApprovalWorkflowService approvalWorkflowService
    ) {
        this.requisitionRepository = requisitionRepository;
        this.purchaseOrderRepository = purchaseOrderRepository;
        this.vendorRepository = vendorRepository;
        this.contractRepository = contractRepository;
        this.budgetRepository = budgetRepository;
        this.auditLogRepository = auditLogRepository;
        this.notificationRepository = notificationRepository;
        this.approvalWorkflowService = approvalWorkflowService;
    }

    public List<Requisition> listRequisitions() {
        return requisitionRepository.findAll();
    }

    public List<PurchaseOrder> listPurchaseOrders() {
        return purchaseOrderRepository.findAll();
    }

    public List<Vendor> listVendors() {
        return vendorRepository.findAll();
    }

    public List<VendorContract> listContracts() {
        return contractRepository.findAll();
    }

    public List<DepartmentBudget> listBudgets() {
        return budgetRepository.findAll();
    }

    @Transactional
    public Requisition createRequisition(UserAccount actor, CreateRequisitionRequest req) {
        DepartmentBudget budget = budgetRepository.findByDepartment(req.department())
            .orElse(null);

        Requisition entity = new Requisition();
        entity.setPrNumber("PR-2026-" + (1000 + requisitionRepository.count() + 1));
        entity.setTitle(req.title().trim());
        entity.setDepartment(req.department().trim());
        entity.setCostCenter(budget != null ? budget.getCostCenter() : "CC-4100");
        entity.setRequester(actor);
        entity.setPriority(req.priority() != null ? req.priority() : PriorityLevel.STANDARD);
        entity.setNeededBy(req.neededBy() != null ? req.neededBy() : LocalDate.now().plusDays(14));
        entity.setJustification(req.justification());
        entity.setStatus(req.submitImmediately() ? RequisitionStatus.PENDING_APPROVAL : RequisitionStatus.DRAFT);

        if (req.preferredVendorId() != null && !req.preferredVendorId().isBlank()) {
            vendorRepository.findById(req.preferredVendorId()).ifPresent(entity::setPreferredVendor);
        }

        BigDecimal total = BigDecimal.ZERO;
        for (LineItemRequest itemReq : req.items()) {
            LineItem item = new LineItem();
            item.setRequisition(entity);
            item.setSku(itemReq.sku().trim());
            item.setDescription(itemReq.description().trim());
            item.setCategory(itemReq.category());
            item.setQuantity(itemReq.quantity());
            item.setUnit(itemReq.unit() != null ? itemReq.unit() : "Unit");
            item.setUnitPrice(itemReq.unitPrice() != null ? itemReq.unitPrice() : BigDecimal.ZERO);
            item.setRequiredDate(itemReq.requiredDate());
            entity.getItems().add(item);

            total = total.add(item.getUnitPrice().multiply(BigDecimal.valueOf(item.getQuantity())));
        }
        entity.setTotalAmount(total.setScale(2, RoundingMode.HALF_UP));

        List<ApprovalStep> steps = approvalWorkflowService.buildApprovalSteps(entity, entity.getTotalAmount());
        entity.setApprovalSteps(steps);
        entity.setCurrentApprovalLevel(1);

        Requisition saved = requisitionRepository.save(entity);
        recordAudit(actor, "Requisition", saved.getPrNumber(), "Created Requisition", null, saved.getStatus().name());
        return saved;
    }

    @Transactional
    public Requisition handleRequisitionAction(UserAccount actor, String id, RequisitionActionRequest req) {
        Requisition requisition = requisitionRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Requisition not found."));

        String action = req.action().toLowerCase();
        if ("submit".equals(action)) {
            if (requisition.getStatus() != RequisitionStatus.DRAFT
                && requisition.getStatus() != RequisitionStatus.SUBMITTED) {
                throw new IllegalStateException("Only Draft or Submitted requisitions can be submitted.");
            }
            requisition.setStatus(RequisitionStatus.PENDING_APPROVAL);
            requisition.setCurrentApprovalLevel(1);
            requisition.setUpdatedAt(Instant.now());
            recordAudit(actor, "Requisition", requisition.getPrNumber(), "Submitted for Approval", "DRAFT", "PENDING_APPROVAL");
            return requisitionRepository.save(requisition);
        }

        if ("cancel".equals(action)) {
            if (actor.getRole() != UserRole.ADMIN
                && !requisition.getRequester().getId().equals(actor.getId())) {
                throw new UnauthorizedActionException("Only the requester or Admin can cancel this requisition.");
            }
            if (requisition.getStatus() == RequisitionStatus.APPROVED
                || requisition.getStatus() == RequisitionStatus.CONVERTED_TO_PO) {
                throw new IllegalStateException("Approved or PO-converted requisitions cannot be cancelled.");
            }
            String prev = requisition.getStatus().name();
            requisition.setStatus(RequisitionStatus.CANCELLED);
            requisition.setApproverNote(req.note());
            requisition.setUpdatedAt(Instant.now());
            recordAudit(actor, "Requisition", requisition.getPrNumber(), "Cancelled Requisition", prev, "CANCELLED");
            return requisitionRepository.save(requisition);
        }

        if ("approve".equals(action) || "reject".equals(action)) {
            if (requisition.getStatus() != RequisitionStatus.PENDING_APPROVAL) {
                throw new IllegalStateException("Requisition is not pending approval.");
            }
            ApprovalStep currentStep = requisition.getApprovalSteps().stream()
                .filter(s -> s.getLevel() == requisition.getCurrentApprovalLevel())
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("Current approval step missing."));

            if (!approvalWorkflowService.canActOnStep(actor, currentStep)) {
                throw new UnauthorizedActionException("Current step requires " + currentStep.getRequiredRole());
            }

            if ("reject".equals(action)) {
                if (req.note() == null || req.note().isBlank()) {
                    throw new IllegalArgumentException("Rejection reason is required.");
                }
                currentStep.setStatus(ApprovalStatus.REJECTED);
                currentStep.setDecidedBy(actor.getFullName());
                currentStep.setDecidedAt(Instant.now());
                currentStep.setComment(req.note().trim());
                requisition.setStatus(RequisitionStatus.REJECTED);
                requisition.setApproverNote(req.note().trim());
                requisition.setUpdatedAt(Instant.now());
                recordAudit(actor, "Requisition", requisition.getPrNumber(), "Rejected Level " + currentStep.getLevel(), "PENDING_APPROVAL", "REJECTED");
                return requisitionRepository.save(requisition);
            }

            currentStep.setStatus(ApprovalStatus.APPROVED);
            currentStep.setDecidedBy(actor.getFullName());
            currentStep.setDecidedAt(Instant.now());
            currentStep.setComment(req.note() != null && !req.note().isBlank() ? req.note().trim() : "Approved");

            ApprovalStep nextStep = requisition.getApprovalSteps().stream()
                .filter(s -> s.getLevel() == requisition.getCurrentApprovalLevel() + 1)
                .findFirst()
                .orElse(null);

            if (nextStep != null) {
                requisition.setCurrentApprovalLevel(nextStep.getLevel());
                pushNotification("Level " + nextStep.getLevel() + " Approval Required",
                    requisition.getPrNumber() + " awaiting " + nextStep.getRequiredRole(),
                    List.of(UserRole.ADMIN, nextStep.getRequiredRole()), requisition.getPrNumber());
            } else {
                requisition.setStatus(RequisitionStatus.APPROVED);
                requisition.setApproverNote("All approval tiers completed.");
            }
            requisition.setUpdatedAt(Instant.now());
            return requisitionRepository.save(requisition);
        }

        if ("convert_to_po".equals(action)) {
            if (actor.getRole() != UserRole.ADMIN && actor.getRole() != UserRole.BUYER) {
                throw new UnauthorizedActionException("Only Buyer or Admin can convert PRs to POs.");
            }
            if (requisition.getStatus() != RequisitionStatus.APPROVED) {
                throw new IllegalStateException("Only Approved requisitions can be converted to PO.");
            }
            BigDecimal subtotal = requisition.getTotalAmount();
            BigDecimal tax = subtotal.multiply(GST_RATE).setScale(2, RoundingMode.HALF_UP);
            BigDecimal grandTotal = subtotal.add(tax);

            DepartmentBudget budget = budgetRepository.findByDepartment(requisition.getDepartment()).orElse(null);
            if (budget != null) {
                BigDecimal remaining = budget.getAllocatedAnnual().subtract(budget.getCommittedSpend());
                if (grandTotal.compareTo(remaining) > 0
                    && !(req.budgetExceptionApproved() && actor.getRole() == UserRole.ADMIN)) {
                    throw new BudgetExceededException("PO total exceeds remaining department budget.");
                }
                budget.setCommittedSpend(budget.getCommittedSpend().add(grandTotal));
                budgetRepository.save(budget);
            }

            Vendor preferredVendor = requisition.getPreferredVendor();
            if (preferredVendor != null && (preferredVendor.getStatus() == VendorStatus.SUSPENDED
                || preferredVendor.getStatus() == VendorStatus.BLACKLISTED)) {
                throw new IllegalStateException("Cannot convert PR to PO: vendor is " + preferredVendor.getStatus());
            }

            PurchaseOrder po = new PurchaseOrder();
            po.setPoNumber("PO-2026-" + (500 + purchaseOrderRepository.count() + 1));
            po.setRequisition(requisition);
            po.setVendor(preferredVendor);
            po.setDepartment(requisition.getDepartment());
            po.setCostCenter(requisition.getCostCenter());
            po.setExpectedDelivery(requisition.getNeededBy());
            po.setSubtotal(subtotal);
            po.setTaxAmount(tax);
            po.setTotalAmount(grandTotal);
            po.setStatus(PurchaseOrderStatus.SENT_TO_VENDOR);
            po.setMatchStatus(MatchStatus.PENDING_RECEIPT);
            PurchaseOrder savedPo = purchaseOrderRepository.save(po);

            requisition.setStatus(RequisitionStatus.CONVERTED_TO_PO);
            requisition.setLinkedPoNumber(savedPo.getPoNumber());
            requisition.setUpdatedAt(Instant.now());
            recordAudit(actor, "PurchaseOrder", savedPo.getPoNumber(), "Converted PR to PO", requisition.getPrNumber(), "₹" + grandTotal);
            return requisitionRepository.save(requisition);
        }

        throw new IllegalArgumentException("Unsupported requisition action: " + action);
    }

    @Transactional
    public PurchaseOrder receiveAndMatch(UserAccount actor, String poId, ReceiveAndMatchRequest req) {
        PurchaseOrder po = purchaseOrderRepository.findById(poId)
            .orElseThrow(() -> new ResourceNotFoundException("Purchase order not found."));
        boolean allReceived = true;
        for (LineItem item : po.getItems()) {
            int received = req.receivedQuantities() != null
                ? req.receivedQuantities().getOrDefault(item.getId(), item.getReceivedQuantity())
                : item.getReceivedQuantity();
            item.setReceivedQuantity(Math.min(item.getQuantity(), Math.max(0, received)));
            if (item.getReceivedQuantity() < item.getQuantity()) {
                allReceived = false;
            }
        }
        po.setInvoicedAmount(req.invoicedAmount() != null ? req.invoicedAmount() : BigDecimal.ZERO);
        po.setInvoiceReference(req.invoiceReference());
        boolean invoiceMatches = po.getInvoicedAmount().subtract(po.getTotalAmount()).abs()
            .compareTo(new BigDecimal("10.00")) <= 0;
        po.setMatchStatus(allReceived && invoiceMatches ? MatchStatus.THREE_WAY_MATCHED
            : (!invoiceMatches ? MatchStatus.DISCREPANCY : MatchStatus.PARTIAL_MATCH));
        po.setStatus(allReceived && invoiceMatches ? PurchaseOrderStatus.INVOICED
            : (allReceived ? PurchaseOrderStatus.RECEIVED : PurchaseOrderStatus.PARTIALLY_RECEIVED));
        recordAudit(actor, "PurchaseOrder", po.getPoNumber(), "Updated GRN & 3-Way Match", null, po.getMatchStatus().name());
        return purchaseOrderRepository.save(po);
    }

    private void recordAudit(UserAccount actor, String entityType, String entityId, String action, String prev, String next) {
        AuditLog log = new AuditLog();
        log.setActorId(actor.getId());
        log.setActorName(actor.getFullName());
        log.setActorRole(actor.getRole());
        log.setEntityType(entityType);
        log.setEntityId(entityId);
        log.setAction(action);
        log.setPreviousValue(prev);
        log.setNewValue(next);
        auditLogRepository.save(log);
    }

    private void pushNotification(String title, String message, List<UserRole> roles, String code) {
        AppNotification n = new AppNotification();
        n.setTitle(title);
        n.setMessage(message);
        n.setCategory("approval");
        n.setTargetRoles(roles);
        n.setRelatedCode(code);
        notificationRepository.save(n);
    }
}
