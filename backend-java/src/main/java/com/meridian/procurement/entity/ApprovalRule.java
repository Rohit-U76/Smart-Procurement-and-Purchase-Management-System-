package com.meridian.procurement.entity;

import com.meridian.procurement.enums.UserRole;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "approval_rules")
public class ApprovalRule {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal minAmount = BigDecimal.ZERO;

    @Column(precision = 15, scale = 2)
    private BigDecimal maxAmount;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "approval_rule_roles", joinColumns = @JoinColumn(name = "rule_id"))
    @OrderColumn(name = "step_order")
    @Enumerated(EnumType.STRING)
    @Column(name = "required_role")
    private List<UserRole> requiredRoles = new ArrayList<>();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public BigDecimal getMinAmount() { return minAmount; }
    public void setMinAmount(BigDecimal minAmount) { this.minAmount = minAmount; }
    public BigDecimal getMaxAmount() { return maxAmount; }
    public void setMaxAmount(BigDecimal maxAmount) { this.maxAmount = maxAmount; }
    public List<UserRole> getRequiredRoles() { return requiredRoles; }
    public void setRequiredRoles(List<UserRole> requiredRoles) { this.requiredRoles = requiredRoles; }
}
