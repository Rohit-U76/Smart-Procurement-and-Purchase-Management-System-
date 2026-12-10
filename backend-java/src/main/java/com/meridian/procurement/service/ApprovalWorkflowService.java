package com.meridian.procurement.service;

import com.meridian.procurement.dto.ApprovalDtos.ApprovalRuleRequest;
import com.meridian.procurement.dto.ApprovalDtos.CreateDelegationRequest;
import com.meridian.procurement.entity.ApprovalDelegation;
import com.meridian.procurement.entity.ApprovalRule;
import com.meridian.procurement.entity.ApprovalStep;
import com.meridian.procurement.entity.Requisition;
import com.meridian.procurement.entity.UserAccount;
import com.meridian.procurement.enums.ApprovalStatus;
import com.meridian.procurement.enums.UserRole;
import com.meridian.procurement.exception.ResourceNotFoundException;
import com.meridian.procurement.exception.UnauthorizedActionException;
import com.meridian.procurement.repository.ApprovalDelegationRepository;
import com.meridian.procurement.repository.ApprovalRuleRepository;
import com.meridian.procurement.repository.UserAccountRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ApprovalWorkflowService {

    private final ApprovalRuleRepository ruleRepository;
    private final ApprovalDelegationRepository delegationRepository;
    private final UserAccountRepository userRepository;

    public ApprovalWorkflowService(
        ApprovalRuleRepository ruleRepository,
        ApprovalDelegationRepository delegationRepository,
        UserAccountRepository userRepository
    ) {
        this.ruleRepository = ruleRepository;
        this.delegationRepository = delegationRepository;
        this.userRepository = userRepository;
    }

    public List<ApprovalRule> listRules() {
        return ruleRepository.findAllByOrderByMinAmountAsc();
    }

    @Transactional
    public List<ApprovalRule> replaceRules(List<ApprovalRuleRequest> requests) {
        ruleRepository.deleteAll();
        List<ApprovalRule> saved = new ArrayList<>();
        for (ApprovalRuleRequest req : requests) {
            ApprovalRule rule = new ApprovalRule();
            rule.setName(req.name().trim());
            rule.setMinAmount(req.minAmount());
            rule.setMaxAmount(req.maxAmount());
            rule.setRequiredRoles(new ArrayList<>(req.requiredRoles()));
            saved.add(ruleRepository.save(rule));
        }
        return saved;
    }

    public List<ApprovalStep> buildApprovalSteps(Requisition requisition, BigDecimal amount) {
        List<ApprovalRule> rules = ruleRepository.findAllByOrderByMinAmountAsc();
        ApprovalRule matched = rules.stream()
            .filter(r -> amount.compareTo(r.getMinAmount()) >= 0
                && (r.getMaxAmount() == null || amount.compareTo(r.getMaxAmount()) <= 0))
            .findFirst()
            .orElse(null);

        List<UserRole> roles = matched != null && !matched.getRequiredRoles().isEmpty()
            ? matched.getRequiredRoles()
            : List.of(UserRole.APPROVER);

        List<ApprovalStep> steps = new ArrayList<>();
        LocalDate today = LocalDate.now();
        for (int i = 0; i < roles.size(); i++) {
            UserRole requiredRole = roles.get(i);
            ApprovalStep step = new ApprovalStep();
            step.setRequisition(requisition);
            step.setLevel(i + 1);
            step.setLabel("Level " + (i + 1) + " · " + requiredRole.name());
            step.setRequiredRole(requiredRole);
            step.setStatus(ApprovalStatus.PENDING);

            List<ApprovalDelegation> activeDelegations =
                delegationRepository.findByFromRoleAndActiveTrueAndValidUntilGreaterThanEqual(
                    requiredRole, today
                );
            if (!activeDelegations.isEmpty()) {
                step.setDelegatedToEmail(activeDelegations.get(0).getToUser().getEmail());
            }
            steps.add(step);
        }
        return steps;
    }

    public boolean canActOnStep(UserAccount actor, ApprovalStep step) {
        if (actor.getRole() == UserRole.ADMIN || actor.getRole() == step.getRequiredRole()) {
            return true;
        }
        return delegationRepository
            .findByFromRoleAndActiveTrueAndValidUntilGreaterThanEqual(
                step.getRequiredRole(), LocalDate.now()
            )
            .stream()
            .anyMatch(d -> d.getToUser().getId().equals(actor.getId()));
    }

    @Transactional
    public ApprovalDelegation createDelegation(UserAccount actor, CreateDelegationRequest req) {
        UserAccount target = userRepository.findById(req.toUserId())
            .orElseThrow(() -> new ResourceNotFoundException("Target user not found."));
        if (!target.isActive()) {
            throw new IllegalArgumentException("Delegation target user must be active.");
        }
        ApprovalDelegation delegation = new ApprovalDelegation();
        delegation.setFromUser(actor);
        delegation.setFromRole(actor.getRole());
        delegation.setToUser(target);
        delegation.setValidUntil(req.validUntil());
        delegation.setActive(true);
        return delegationRepository.save(delegation);
    }

    @Transactional
    public void revokeDelegation(UserAccount actor, String id) {
        ApprovalDelegation delegation = delegationRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Delegation not found."));
        if (actor.getRole() != UserRole.ADMIN
            && !delegation.getFromUser().getId().equals(actor.getId())) {
            throw new UnauthorizedActionException("Not authorized to revoke this delegation.");
        }
        delegation.setActive(false);
        delegationRepository.save(delegation);
    }
}
