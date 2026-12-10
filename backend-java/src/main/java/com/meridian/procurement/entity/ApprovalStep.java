package com.meridian.procurement.entity;

import com.meridian.procurement.enums.ApprovalStatus;
import com.meridian.procurement.enums.UserRole;
import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "approval_steps")
public class ApprovalStep {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "requisition_id", nullable = false)
    private Requisition requisition;

    @Column(nullable = false)
    private int level;

    @Column(nullable = false)
    private String label;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private UserRole requiredRole;

    private String delegatedToEmail;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private ApprovalStatus status = ApprovalStatus.PENDING;

    private String decidedBy;
    private Instant decidedAt;
    private String comment;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public Requisition getRequisition() { return requisition; }
    public void setRequisition(Requisition requisition) { this.requisition = requisition; }
    public int getLevel() { return level; }
    public void setLevel(int level) { this.level = level; }
    public String getLabel() { return label; }
    public void setLabel(String label) { this.label = label; }
    public UserRole getRequiredRole() { return requiredRole; }
    public void setRequiredRole(UserRole requiredRole) { this.requiredRole = requiredRole; }
    public String getDelegatedToEmail() { return delegatedToEmail; }
    public void setDelegatedToEmail(String delegatedToEmail) { this.delegatedToEmail = delegatedToEmail; }
    public ApprovalStatus getStatus() { return status; }
    public void setStatus(ApprovalStatus status) { this.status = status; }
    public String getDecidedBy() { return decidedBy; }
    public void setDecidedBy(String decidedBy) { this.decidedBy = decidedBy; }
    public Instant getDecidedAt() { return decidedAt; }
    public void setDecidedAt(Instant decidedAt) { this.decidedAt = decidedAt; }
    public String getComment() { return comment; }
    public void setComment(String comment) { this.comment = comment; }
}
