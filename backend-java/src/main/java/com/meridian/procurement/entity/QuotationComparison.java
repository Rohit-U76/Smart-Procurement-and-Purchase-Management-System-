package com.meridian.procurement.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "quotation_comparisons")
public class QuotationComparison {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;

    @Column(nullable = false, unique = true)
    private String rfqNumber;

    @Column(nullable = false)
    private String title;

    private String department;
    private String requisitionId;
    private String status = "Open";
    private String selectedVendorName;
    private String selectionReason;
    private Instant createdAt = Instant.now();

    @OneToMany(mappedBy = "comparison", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<VendorQuoteBid> bids = new ArrayList<>();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getRfqNumber() { return rfqNumber; }
    public void setRfqNumber(String rfqNumber) { this.rfqNumber = rfqNumber; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getDepartment() { return department; }
    public void setDepartment(String department) { this.department = department; }
    public String getRequisitionId() { return requisitionId; }
    public void setRequisitionId(String requisitionId) { this.requisitionId = requisitionId; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getSelectedVendorName() { return selectedVendorName; }
    public void setSelectedVendorName(String selectedVendorName) { this.selectedVendorName = selectedVendorName; }
    public String getSelectionReason() { return selectionReason; }
    public void setSelectionReason(String selectionReason) { this.selectionReason = selectionReason; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public List<VendorQuoteBid> getBids() { return bids; }
    public void setBids(List<VendorQuoteBid> bids) { this.bids = bids; }
}
