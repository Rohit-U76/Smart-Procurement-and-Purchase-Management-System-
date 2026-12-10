package com.meridian.procurement.entity;

import com.meridian.procurement.enums.ContractStatus;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDate;

@Entity
@Table(name = "vendor_contracts")
public class VendorContract {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;

    @Column(nullable = false, unique = true)
    private String contractNumber;

    @Column(nullable = false)
    private String title;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vendor_id", nullable = false)
    private Vendor vendor;

    @Column(precision = 15, scale = 2)
    private BigDecimal annualValue = BigDecimal.ZERO;

    private LocalDate startDate;
    private LocalDate endDate;
    private boolean autoRenew;
    private String slaUptimeOrDelivery;
    private String deliveryConditions;

    @Enumerated(EnumType.STRING)
    private ContractStatus status = ContractStatus.ACTIVE;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getContractNumber() { return contractNumber; }
    public void setContractNumber(String contractNumber) { this.contractNumber = contractNumber; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public Vendor getVendor() { return vendor; }
    public void setVendor(Vendor vendor) { this.vendor = vendor; }
    public BigDecimal getAnnualValue() { return annualValue; }
    public void setAnnualValue(BigDecimal annualValue) { this.annualValue = annualValue; }
    public LocalDate getStartDate() { return startDate; }
    public void setStartDate(LocalDate startDate) { this.startDate = startDate; }
    public LocalDate getEndDate() { return endDate; }
    public void setEndDate(LocalDate endDate) { this.endDate = endDate; }
    public boolean isAutoRenew() { return autoRenew; }
    public void setAutoRenew(boolean autoRenew) { this.autoRenew = autoRenew; }
    public String getSlaUptimeOrDelivery() { return slaUptimeOrDelivery; }
    public void setSlaUptimeOrDelivery(String slaUptimeOrDelivery) { this.slaUptimeOrDelivery = slaUptimeOrDelivery; }
    public String getDeliveryConditions() { return deliveryConditions; }
    public void setDeliveryConditions(String deliveryConditions) { this.deliveryConditions = deliveryConditions; }
    public ContractStatus getStatus() { return status; }
    public void setStatus(ContractStatus status) { this.status = status; }
}
