;; Trademark Co-Branding Splitter Smart Contract
;; A platform for managing collaborative brand partnerships with automated revenue sharing

;; Constants
(define-constant contract-owner tx-sender)
(define-constant err-owner-only (err u100))
(define-constant err-not-authorized (err u101))
(define-constant err-partnership-exists (err u102))
(define-constant err-partnership-not-found (err u103))
(define-constant err-invalid-percentage (err u104))
(define-constant err-invalid-partner (err u105))
(define-constant err-insufficient-funds (err u106))
(define-constant err-transfer-failed (err u107))
(define-constant err-partnership-inactive (err u108))
(define-constant err-already-claimed (err u109))
(define-constant err-no-balance (err u110))

;; Data Variables
(define-data-var partnership-nonce uint u0)
(define-data-var global-timestamp uint u0)

;; Data Maps
(define-map partnerships
    { partnership-id: uint }
    {
        partner-1: principal,
        partner-2: principal,
        partner-1-percentage: uint, ;; Percentage * 100 (e.g., 6000 = 60%)
        partner-2-percentage: uint,
        product-name: (string-ascii 100),
        total-revenue: uint,
        partner-1-withdrawn: uint,
        partner-2-withdrawn: uint,
        is-active: bool,
        created-at: uint
    }
)

(define-map partnership-balances
    { partnership-id: uint, partner: principal }
    { balance: uint }
)

(define-map user-partnerships
    { user: principal, index: uint }
    { partnership-id: uint }
)

(define-map user-partnership-count
    { user: principal }
    { count: uint }
)

(define-map revenue-transactions
    { partnership-id: uint, transaction-id: uint }
    {
        amount: uint,
        timestamp: uint,
        payer: principal
    }
)

(define-map partnership-transaction-count
    { partnership-id: uint }
    { count: uint }
)

;; Private Functions
(define-private (get-partnership-count (user principal))
    (default-to 
        { count: u0 }
        (map-get? user-partnership-count { user: user })
    )
)

(define-private (increment-partnership-count (user principal))
    (let
        (
            (current-count (get count (get-partnership-count user)))
        )
        (map-set user-partnership-count
            { user: user }
            { count: (+ current-count u1) }
        )
        current-count
    )
)

(define-private (get-transaction-count (partnership-id uint))
    (default-to
        { count: u0 }
        (map-get? partnership-transaction-count { partnership-id: partnership-id })
    )
)

(define-private (increment-transaction-count (partnership-id uint))
    (let
        (
            (current-count (get count (get-transaction-count partnership-id)))
        )
        (map-set partnership-transaction-count
            { partnership-id: partnership-id }
            { count: (+ current-count u1) }
        )
        current-count
    )
)

(define-private (increment-timestamp)
    (let
        (
            (current-time (var-get global-timestamp))
        )
        (var-set global-timestamp (+ current-time u1))
        current-time
    )
)

;; Read-Only Functions
(define-read-only (get-partnership (partnership-id uint))
    (map-get? partnerships { partnership-id: partnership-id })
)

(define-read-only (get-partner-balance (partnership-id uint) (partner principal))
    (default-to
        { balance: u0 }
        (map-get? partnership-balances 
            { partnership-id: partnership-id, partner: partner }
        )
    )
)

(define-read-only (get-user-partnership-at-index (user principal) (index uint))
    (map-get? user-partnerships { user: user, index: index })
)

(define-read-only (get-user-partnership-total-count (user principal))
    (get count (get-partnership-count user))
)

(define-read-only (get-revenue-transaction (partnership-id uint) (transaction-id uint))
    (map-get? revenue-transactions 
        { partnership-id: partnership-id, transaction-id: transaction-id }
    )
)

(define-read-only (get-partnership-total-transactions (partnership-id uint))
    (get count (get-transaction-count partnership-id))
)

(define-read-only (calculate-pending-balance (partnership-id uint) (partner principal))
    (match (get-partnership partnership-id)
        partnership
        (let
            (
                (total-revenue (get total-revenue partnership))
                (withdrawn (if (is-eq partner (get partner-1 partnership))
                    (get partner-1-withdrawn partnership)
                    (get partner-2-withdrawn partnership)
                ))
                (percentage (if (is-eq partner (get partner-1 partnership))
                    (get partner-1-percentage partnership)
                    (get partner-2-percentage partnership)
                ))
                (entitled-amount (/ (* total-revenue percentage) u10000))
            )
            (ok (if (> entitled-amount withdrawn)
                (- entitled-amount withdrawn)
                u0
            ))
        )
        (err err-partnership-not-found)
    )
)

(define-read-only (get-current-timestamp)
    (var-get global-timestamp)
)

;; Public Functions
(define-public (create-partnership 
    (partner-2 principal)
    (partner-1-percentage uint)
    (partner-2-percentage uint)
    (product-name (string-ascii 100))
)
    (let
        (
            (partnership-id (var-get partnership-nonce))
            (partner-1 tx-sender)
            (current-time (increment-timestamp))
        )
        ;; Validate percentages sum to 100%
        (asserts! (is-eq (+ partner-1-percentage partner-2-percentage) u10000) err-invalid-percentage)
        
        ;; Validate partners are different
        (asserts! (not (is-eq partner-1 partner-2)) err-invalid-partner)
        
        ;; Create partnership
        (map-set partnerships
            { partnership-id: partnership-id }
            {
                partner-1: partner-1,
                partner-2: partner-2,
                partner-1-percentage: partner-1-percentage,
                partner-2-percentage: partner-2-percentage,
                product-name: product-name,
                total-revenue: u0,
                partner-1-withdrawn: u0,
                partner-2-withdrawn: u0,
                is-active: true,
                created-at: current-time
            }
        )
        
        ;; Initialize balances
        (map-set partnership-balances
            { partnership-id: partnership-id, partner: partner-1 }
            { balance: u0 }
        )
        (map-set partnership-balances
            { partnership-id: partnership-id, partner: partner-2 }
            { balance: u0 }
        )
        
        ;; Track partnerships for both users
        (let
            (
                (partner-1-index (increment-partnership-count partner-1))
                (partner-2-index (increment-partnership-count partner-2))
            )
            (map-set user-partnerships
                { user: partner-1, index: partner-1-index }
                { partnership-id: partnership-id }
            )
            (map-set user-partnerships
                { user: partner-2, index: partner-2-index }
                { partnership-id: partnership-id }
            )
        )
        
        ;; Increment nonce
        (var-set partnership-nonce (+ partnership-id u1))
        
        (ok partnership-id)
    )
)

(define-public (add-revenue (partnership-id uint) (amount uint))
    (let
        (
            (partnership (unwrap! (get-partnership partnership-id) err-partnership-not-found))
            (partner-1 (get partner-1 partnership))
            (partner-2 (get partner-2 partnership))
            (partner-1-percentage (get partner-1-percentage partnership))
            (partner-2-percentage (get partner-2-percentage partnership))
            (partner-1-share (/ (* amount partner-1-percentage) u10000))
            (partner-2-share (/ (* amount partner-2-percentage) u10000))
            (transaction-id (increment-transaction-count partnership-id))
            (current-time (increment-timestamp))
        )
        ;; Check if partnership is active
        (asserts! (get is-active partnership) err-partnership-inactive)
        
        ;; Transfer funds to contract
        (try! (stx-transfer? amount tx-sender (as-contract tx-sender)))
        
        ;; Update total revenue
        (map-set partnerships
            { partnership-id: partnership-id }
            (merge partnership { 
                total-revenue: (+ (get total-revenue partnership) amount)
            })
        )
        
        ;; Update partner balances
        (map-set partnership-balances
            { partnership-id: partnership-id, partner: partner-1 }
            { balance: (+ (get balance (get-partner-balance partnership-id partner-1)) partner-1-share) }
        )
        (map-set partnership-balances
            { partnership-id: partnership-id, partner: partner-2 }
            { balance: (+ (get balance (get-partner-balance partnership-id partner-2)) partner-2-share) }
        )
        
        ;; Record transaction
        (map-set revenue-transactions
            { partnership-id: partnership-id, transaction-id: transaction-id }
            {
                amount: amount,
                timestamp: current-time,
                payer: tx-sender
            }
        )
        
        (ok true)
    )
)

(define-public (withdraw-earnings (partnership-id uint))
    (let
        (
            (partnership (unwrap! (get-partnership partnership-id) err-partnership-not-found))
            (partner tx-sender)
            (partner-balance (get balance (get-partner-balance partnership-id partner)))
        )
        ;; Verify caller is a partner
        (asserts! (or 
            (is-eq partner (get partner-1 partnership))
            (is-eq partner (get partner-2 partnership))
        ) err-not-authorized)
        
        ;; Check balance
        (asserts! (> partner-balance u0) err-no-balance)
        
        ;; Transfer funds
        (try! (as-contract (stx-transfer? partner-balance tx-sender partner)))
        
        ;; Update withdrawn amount
        (map-set partnerships
            { partnership-id: partnership-id }
            (if (is-eq partner (get partner-1 partnership))
                (merge partnership { 
                    partner-1-withdrawn: (+ (get partner-1-withdrawn partnership) partner-balance)
                })
                (merge partnership { 
                    partner-2-withdrawn: (+ (get partner-2-withdrawn partnership) partner-balance)
                })
            )
        )
        
        ;; Reset partner balance
        (map-set partnership-balances
            { partnership-id: partnership-id, partner: partner }
            { balance: u0 }
        )
        
        (ok partner-balance)
    )
)

(define-public (deactivate-partnership (partnership-id uint))
    (let
        (
            (partnership (unwrap! (get-partnership partnership-id) err-partnership-not-found))
        )
        ;; Only partners can deactivate
        (asserts! (or 
            (is-eq tx-sender (get partner-1 partnership))
            (is-eq tx-sender (get partner-2 partnership))
        ) err-not-authorized)
        
        ;; Deactivate partnership
        (map-set partnerships
            { partnership-id: partnership-id }
            (merge partnership { is-active: false })
        )
        
        (ok true)
    )
)

(define-public (reactivate-partnership (partnership-id uint))
    (let
        (
            (partnership (unwrap! (get-partnership partnership-id) err-partnership-not-found))
        )
        ;; Only partners can reactivate
        (asserts! (or 
            (is-eq tx-sender (get partner-1 partnership))
            (is-eq tx-sender (get partner-2 partnership))
        ) err-not-authorized)
        
        ;; Reactivate partnership
        (map-set partnerships
            { partnership-id: partnership-id }
            (merge partnership { is-active: true })
        )
        
        (ok true)
    )
)