package com.meridian.procurement.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.math.RoundingMode;

@Entity
@Table(name = "department_budgets")
public class DepartmentBudget {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;

    @Column(nullable = false, unique = true)
    private String department;

    @Column(nullable = false, unique = true)
    private String costCenter;

    private String owner;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal allocatedAnnual = BigDecimal.ZERO;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal monthlyBudget = BigDecimal.ZERO;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal committedSpend = BigDecimal.ZERO;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal invoicedSpend = BigDecimal.ZERO;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getDepartment() { return department; }
    public void setDepartment(String department) { this.department = department; }
    public String getCostCenter() { return costCenter; }
    public void setCostCenter(String costCenter) { this.costCenter = costCenter; }
    public String getOwner() { return owner; }
    public void setOwner(String owner) { this.owner = owner; }
    public BigDecimal getAllocatedAnnual() { return allocatedAnnual; }
    public void setAllocatedAnnual(BigDecimal allocatedAnnual) {
        this.allocatedAnnual = allocatedAnnual;
        if (allocatedAnnual != null) {
            this.monthlyBudget = allocatedAnnual.divide(new BigDecimal("12"), 2, RoundingMode.HALF_UP);
        }
    }
    public BigDecimal getMonthlyBudget() { return monthlyBudget; }
    public void setMonthlyBudget(BigDecimal monthlyBudget) { this.monthlyBudget = monthlyBudget; }
    public BigDecimal getCommittedSpend() { return committedSpend; }
    public void setCommittedSpend(BigDecimal committedSpend) { this.committedSpend = committedSpend; }
    public BigDecimal getInvoicedSpend() { return invoicedSpend; }
    public void setInvoicedSpend(BigDecimal invoicedSpend) { this.invoicedSpend = invoicedSpend; }
}
