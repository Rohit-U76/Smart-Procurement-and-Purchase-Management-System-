package com.meridian.procurement.entity;

import com.meridian.procurement.enums.UserRole;
import jakarta.persistence.*;
import java.time.LocalDate;

@Entity
@Table(name = "approval_delegations")
public class ApprovalDelegation {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private String id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "from_user_id", nullable = false)
    private UserAccount fromUser;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private UserRole fromRole;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "to_user_id", nullable = false)
    private UserAccount toUser;

    @Column(nullable = false)
    private LocalDate validUntil;

    @Column(nullable = false)
    private boolean active = true;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public UserAccount getFromUser() { return fromUser; }
    public void setFromUser(UserAccount fromUser) { this.fromUser = fromUser; }
    public UserRole getFromRole() { return fromRole; }
    public void setFromRole(UserRole fromRole) { this.fromRole = fromRole; }
    public UserAccount getToUser() { return toUser; }
    public void setToUser(UserAccount toUser) { this.toUser = toUser; }
    public LocalDate getValidUntil() { return validUntil; }
    public void setValidUntil(LocalDate validUntil) { this.validUntil = validUntil; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
}
